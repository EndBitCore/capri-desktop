'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { encode } = require('../src/main/msgpack');
const original = Module._load;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-voice-clone-'));
const previousLocal = process.env.LOCALAPPDATA;
process.env.LOCALAPPDATA = root;
Module._load = function(name, ...args) {
  if (name === 'electron') return { app: { getPath: () => root } };
  return original.call(this, name, ...args);
};
const samples = require('../src/main/voice-sample');
const fish = require('../src/main/fishvoice');
Module._load = original;
test.after(() => { process.env.LOCALAPPDATA = previousLocal; fs.rmSync(root, { recursive: true, force: true }); });

test('MessagePack preserves integer settings, Unicode and binary reference audio', () => {
  assert.equal(encode(128).toString('hex'), 'cc80');
  assert.equal(encode(24000).toString('hex'), 'cd5dc0');
  assert.equal(encode(-1).toString('hex'), 'ff');
  assert.equal(encode({ a: [1, Buffer.from([0, 255, 2])] }).toString('hex'), '81a1619201c60000000300ff02');
  assert.ok(encode('Привет').includes(Buffer.from('Привет')));
  const request = fish.encodeRequest({ text: 'Ответ', sample_rate: 24000 }, 'old-id', { audio: Buffer.from([1, 2, 3, 4]), text: 'Образец' });
  assert.equal(request.contentType, 'application/msgpack');
  assert.ok(request.body.includes(Buffer.from('references')));
  assert.ok(request.body.includes(Buffer.from([1, 2, 3, 4])));
  assert.equal(request.body.includes(Buffer.from('reference_id')), false);
  assert.throws(() => fish.encodeRequest({}, '', { audio: Buffer.from([1]), text: '' }), /Нужны запись/);
});
test('audio sample is normalized locally and the source file is preserved', async () => {
  const file = path.join(root, 'source.wav'), rate = 16000, count = rate * 4;
  const wav = Buffer.alloc(44 + count * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) wav.writeInt16LE(Math.round(Math.sin(i * Math.PI * 440 / rate) * 1200), 44 + i * 2);
  fs.writeFileSync(file, wav);
  const sample = await samples.importSample(file, async pcm => { assert.ok(pcm instanceof Int16Array); return 'Образец речи.'; });
  assert.equal(sample.name, 'source.wav'); assert.equal(sample.seconds, 4); assert.equal(sample.text, 'Образец речи.');
  assert.deepEqual(fs.readFileSync(file), wav);
  const reference = samples.reference(sample);
  assert.equal(reference.audio.subarray(0, 4).toString(), 'RIFF');
  assert.equal(reference.text, 'Образец речи.');
  assert.throws(() => samples.checkedPath({ path: file }), /Недопустимый/);
  assert.throws(() => samples.validate(path.join(root, 'file.exe')), /Выберите/);
});

test('cloud voice routing uses Fish with the selected voice', async () => {
  const engine = require('../src/main/voice-engine');
  const previous = fish.speak;
  let received;
  fish.speak = async args => { received = args; return Buffer.from('fish'); };
  try {
    const result = await engine.speak({ cfg: { voiceBackend: 'cloud', voiceSample: {path:'must-not-be-read.mp3',text:'private sample'}, voiceModel: 's2.1-pro', voiceRu: 'voice-id' }, key: 'fish-key', text: 'Привет', lang: 'ru' });
    assert.equal(result.toString(), 'fish'); assert.equal(received.voice, 'voice-id'); assert.equal(received.key, 'fish-key'); assert.equal(received.reference, undefined);
  } finally { fish.speak = previous; }
});
