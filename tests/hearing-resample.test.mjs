import test from 'node:test';
import assert from 'node:assert/strict';
import {Hear, resamplePcm} from '../src/renderer/js/hear.js';
test('microphone audio is converted from 48 kHz to 16 kHz without changing duration',()=>{
 const input=Int16Array.from({length:48000},(_,i)=>Math.round(10000*Math.sin(2*Math.PI*440*i/48000)));
 const out=resamplePcm(input,48000); assert.equal(out.length,16000); assert.equal(out[0],0); assert.ok(Math.abs(out[100]-input[300])<2);
});

test('48 kHz capture keeps the quiet audio before a voiced phrase', () => {
  const hear = new Hear({ host: {} });
  const quiet = new Float32Array(2048).fill(0.002);
  const loud = new Float32Array(2048).fill(0.03);
  for (let frame = 0; frame < 20; frame++) hear.frame(quiet, 48000);
  hear.frame(loud, 48000);
  hear.frame(loud, 48000);
  assert.ok(hear.gate.talking);
  assert.ok(hear.chunks.length * 2048 / 48000 >= 0.6);
  assert.equal(hear.chunks[0][0], quiet[0]);
});
