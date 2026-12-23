import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia=()=>({matches:false});
const {Hear}=await import('../src/renderer/js/hear.js');
const {Listen}=await import('../src/renderer/js/listen.js');

test('square flushes the last speech fragment before closing capture',async()=>{
  const events=[];
  const hear=new Hear({host:{earsHear:async()=>({ok:true,text:'Последняя фраза'})},onText:text=>events.push(text)});
  hear.stream={getTracks:()=>[{stop:()=>events.push('capture stopped')}]};
  hear.proc={onaudioprocess:()=>{}};hear.captureRate=16000;
  hear.chunks=[new Float32Array(3200).fill(.08)];
  await hear.finish();
  assert.deepEqual(events,['Последняя фраза','capture stopped']);
  assert.equal(hear.on,false);
});
test('manual recording writes to the draft and never submits a model request',async()=>{
  const listener=Object.create(Listen.prototype),draft=[];
  Object.assign(listener,{dictating:'chat',panel:{addDictated:text=>draft.push(text)},chat:{open:true,send:()=>{throw Error('Recording must not submit');}}});
  await listener.heard('Это останется черновиком');
  assert.deepEqual(draft,['Это останется черновиком']);
});
test('the mic button can switch a running wake listener into dictation without reopening it', async () => {
  const listener = Object.create(Listen.prototype);
  const events = [];
  Object.assign(listener, {
    brain: { lang: 'ru' }, chat: { open: true }, mode: 'wake', dictating: null, host: {},
    hear: { state: 'listening', finish: async () => events.push('finish') },
    begin: async () => true,
    panel: {
      setMic: state => events.push(state),
      setDictate: active => events.push(active),
      setPlaceholder() {},
    },
  });
  assert.equal(await listener.dictate('chat'), true);
  assert.equal(listener.dictating, 'chat');
  assert.deepEqual(events, [true, 'listening']);
  await listener.dictate(null);
  assert.deepEqual(events, [true, 'listening', 'finish', false]);
});
test('translated reply passes its language to speech', () => {
  const spoken = [];
  const listener = Object.create(Listen.prototype);
  Object.assign(listener, { speaker: { on: true, say: (...args) => spoken.push(args) }, interrupted: false, spokenAt: 0, lastFeel: '', readAhead() {} });
  listener.said('Привет.', true, { language: 'ru' });
  assert.equal(spoken[0][2].language, 'ru');
});
