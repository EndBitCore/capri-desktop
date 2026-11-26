import test from 'node:test';
import assert from 'node:assert/strict';
import {resamplePcm} from '../src/renderer/js/hear.js';
test('microphone audio is converted from 48 kHz to 16 kHz without changing duration',()=>{
 const input=Int16Array.from({length:48000},(_,i)=>Math.round(10000*Math.sin(2*Math.PI*440*i/48000)));
 const out=resamplePcm(input,48000); assert.equal(out.length,16000); assert.equal(out[0],0); assert.ok(Math.abs(out[100]-input[300])<2);
});
