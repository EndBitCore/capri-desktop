import test from 'node:test';
import assert from 'node:assert/strict';
import { PcmBuffer } from '../src/renderer/js/pcm-buffer.js';
import { Speaker } from '../src/renderer/js/tts.js';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Listen } = await import('../src/renderer/js/listen.js');
const { Chat } = await import('../src/renderer/js/chat.js');

test('fragmented PCM keeps every sample and schedules blocks rather than tiny network packets', () => {
  const source = new Int16Array(10001);
  for (let i = 0; i < source.length; i++) source[i] = (i * 71) % 65536 - 32768;
  const bytes = new Uint8Array(source.buffer);
  const buffer = new PcmBuffer();
  const blocks = [];
  for (let i = 0; i < bytes.length; i++) blocks.push(...buffer.push(bytes.subarray(i, i + 1)));
  blocks.push(buffer.flush());
  assert.equal(blocks.length, 6);
  const actual = blocks.flatMap(block => Array.from(block));
  assert.deepEqual(actual, Array.from(source, sample => sample / 32768));
});

test('smooth speech bypasses deliberate stutters and echo while preserving voice settings', () => {
  const speaker = new Speaker({ host: {} });
  speaker.configure({ voiceOn: true, voiceGlitch: 60, voiceLayer: 70, voicePitch: 2, voiceSpeed: 145 });
  assert.equal(speaker.fx.glitch, 0); assert.equal(speaker.fx.layer, 0);
  assert.equal(speaker.fx.pitch, 2); assert.equal(speaker.fx.speed, 1.45);
  speaker.configure({ voiceOn: true, voiceSmooth: false, voiceGlitch: 60, voiceLayer: 70 });
  assert.equal(speaker.fx.glitch, .6); assert.equal(speaker.fx.layer, .7);
});

test('voice playback uses configured pitch, speed, volume and echo on streamed audio', () => {
  const previous = globalThis.AudioContext;
  const scheduled=[]; let stream;
  class FakeAudioContext {
    constructor(){this.currentTime=0;this.state='running';this.destination={};}
    createGain(){return {gain:{value:1,cancelScheduledValues(){},setValueAtTime(value){this.value=value;},linearRampToValueAtTime(value){this.value=value;}},connect(node){return node;}};}
    createDelay(){return {delayTime:{value:0},connect(node){return node;}};}
    createBiquadFilter(){return {frequency:{value:0},connect(node){return node;}};}
    createBuffer(channels,length,sampleRate){const data=Array.from({length:channels},()=>new Float32Array(length));return {length,sampleRate,numberOfChannels:channels,duration:length/sampleRate,copyToChannel(samples,c){data[c].set(samples);},getChannelData(c){return data[c];}};}
    createBufferSource(){const source={playbackRate:{value:1},connect(){},start(){scheduled.push(this);},disconnect(){},stop(){}};return source;}
    suspend(){return Promise.resolve();}
  }
  globalThis.AudioContext=FakeAudioContext;
  try {
    const host={voiceStream:(...args)=>{stream=args},voiceCancel(){}};
    const speaker=new Speaker({host});
    speaker.configure({voiceOn:true,voiceSmooth:false,voiceVol:120,voiceGlitch:0,voiceLayer:70,voicePitch:12,voiceSpeed:150});
    speaker.say('Проверка голоса.','joy');
    assert.equal(stream[4],.75);
    const pcm=new Int16Array(24000);pcm.fill(12000);
    speaker.chunk(stream[0],new Uint8Array(pcm.buffer));
    speaker.ended(stream[0],'');
    assert.ok(scheduled.length >= 2);
    assert.ok(scheduled.every(source=>source.playbackRate.value===2));
    assert.equal(speaker.master.gain.value,1.2);
    assert.ok(speaker.wet.gain.value>0);
    speaker.stop();
  } finally { globalThis.AudioContext=previous; }
});

test('first sentence speaks immediately and later short sentences share a TTS request', () => {
  const spoken = [];
  const listener = Object.create(Listen.prototype);
  Object.assign(listener, { speaker: { on: true, say: text => spoken.push(text) }, readAhead() {} });
  const text = 'Привет, я здесь. Давай обсудим это. У меня есть идея. Начнём с простого.';
  for (let i = 1; i <= text.length; i++) listener.said(text.slice(0, i));
  assert.equal(spoken.length, 1);
  listener.said(text, true);
  assert.equal(spoken.length, 2);
  assert.equal(spoken.join(' '), text);
});

test('a completed first sentence does not wait for a trailing space from the model', () => {
  const spoken = [];
  const listener = Object.assign(Object.create(Listen.prototype), { speaker:{on:true,say:text=>spoken.push(text)},readAhead(){} });
  listener.said('Привет.');
  assert.deepEqual(spoken,['Привет.']);
});

test('memory compression waits until both reply generation and speaking are idle', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { turn: 123, vc: { speaking: false }, keepLongMemory: async () => calls++ });
  chat.scheduleLongMemory(); t.mock.timers.tick(8000);
  assert.equal(calls, 0);
  chat.turn = 0; chat.vc.speaking = true; t.mock.timers.tick(8000);
  assert.equal(calls, 0);
  chat.vc.speaking = false; t.mock.timers.tick(8000);
  assert.equal(calls, 1);
});


test('initial audio starts at 160 ms while underrun recovery keeps a 280 ms buffer', () => {
  const speaker = new Speaker({ host: {} }); let started = 0;
  speaker.ctx = {
    currentTime: 1,
    createBuffer: (_n, length, rate) => ({ copyToChannel() {}, duration: length / rate }),
    createBufferSource: () => ({ playbackRate: {}, connect() {}, start() { started++; } }),
  };
  speaker.fx.glitch = 0; speaker.fx.layer = 0;
  speaker.cur = { chunks: [new Float32Array(3840)], next: 0, offset: 0, ended: false };
  speaker.pump(); assert.equal(started, 1);
  speaker.ctx.currentTime = 5;
  speaker.cur.chunks.push(new Float32Array(3840));
  speaker.pump(); assert.equal(started, 1, 'an underrun waits for the safer recovery buffer');
});
