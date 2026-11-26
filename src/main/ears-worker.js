'use strict';

// Her ears, in their own thread: NVIDIA Parakeet TDT v3 (through sherpa-onnx) takes a moment to decode a sentence,
// and that must never freeze her window or her menu.
// In:  { id, op: 'hear', kind: 'transducer', dir, threads, pcm: Int16 PCM, 16 kHz mono }  |  { id, op: 'close' }
// Out: { id, text } or { id, error }

const { parentPort } = require('node:worker_threads');
const path = require('node:path');

let recognizer = null;
let opened = null;
const kept = new Map(); // key -> recognizer, not reloaded each sentence

function open(kind, dir, threads) {
  const key = `${kind}|${dir}`;
  if (recognizer && opened === key) return;
  if (kept.has(key)) { recognizer = kept.get(key); opened = key; return; }
  if (kept.size >= 2) kept.clear();
  recognizer = null;
  const sherpa = require('sherpa-onnx-node');
  const common = { tokens: path.join(dir, 'tokens.txt'), numThreads: threads || 2, provider: 'cpu', debug: 0 };
  // Parakeet: a NeMo TDT transducer on 80 mel bands, greedy search (as the native Capri runs it)
  recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: path.join(dir, 'encoder.int8.onnx'), decoder: path.join(dir, 'decoder.int8.onnx'), joiner: path.join(dir, 'joiner.int8.onnx') },
      modelType: 'nemo_transducer', ...common,
    },
  });
  opened = key;
  kept.set(key, recognizer);
}

// (v83) A sentence made ready for her ears, so they hear it clearly:
//  - the microphone's offset taken out (some USB mics sit off zero, and the model hears that as a hum);
//  - brought to one steady level by its loud part (its voice, not its pauses): a quiet mic up, a shouting one down,
//    never clipped — the model was trained on speech at a normal level and mishears whispers and distortion;
//  - a little silence before it and after it: the model writes the last word of a sentence only once it has heard
//    the quiet after it (without it a clipped last word, "сделай погро…", came out wrong or not at all).
const LEAD = Math.round(0.15 * 16000);
const TAIL = Math.round(0.45 * 16000);
function level(pcm) {
  const n = pcm.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += pcm[i];
  mean = n ? mean / n : 0;
  // the loudness of its voiced part: rms over 20 ms windows, the loudest quarter of them
  const win = 320;
  const levels = [];
  let peak = 0;
  for (let at = 0; at + win <= n; at += win) {
    let sum = 0;
    for (let i = at; i < at + win; i++) { const v = pcm[i] - mean; sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    levels.push(Math.sqrt(sum / win));
  }
  levels.sort((a, b) => b - a);
  const top = levels.slice(0, Math.max(1, Math.ceil(levels.length / 4)));
  const loud = top.reduce((a, v) => a + v, 0) / top.length / 32768;
  const pk = peak / 32768;
  // its voice to about -20 dBFS rms, at most ×10 louder or ×0.5 quieter, and its peaks under 0.95
  let gain = loud > 0 ? 0.1 / loud : 1;
  gain = Math.min(10, Math.max(0.5, gain));
  if (pk * gain > 0.95) gain = 0.95 / Math.max(pk, 1e-6);
  const samples = new Float32Array(LEAD + n + TAIL);
  for (let i = 0; i < n; i++) samples[LEAD + i] = ((pcm[i] - mean) * gain) / 32768;
  return samples;
}

function hear(pcm) {
  const stream = recognizer.createStream();
  stream.acceptWaveform({ sampleRate: 16000, samples: level(pcm) });
  recognizer.decode(stream);
  return String(recognizer.getResult(stream)?.text || '').trim();
}

parentPort?.on('message', (msg) => {
  const { id, op } = msg;
  try {
    if (op === 'close') {
      recognizer = null;
      opened = null;
      kept.clear();
      parentPort.postMessage({ id, text: '' });
      return;
    }
    open(msg.kind, msg.dir, msg.threads);
    const bytes = msg.pcm instanceof ArrayBuffer ? new Uint8Array(msg.pcm) : new Uint8Array(msg.pcm.buffer, msg.pcm.byteOffset, msg.pcm.byteLength);
    const pcm = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength - (bytes.byteLength % 2)));
    parentPort.postMessage({ id, text: hear(pcm) });
  } catch (err) {
    parentPort.postMessage({ id, error: err.message || String(err) });
  }
});

module.exports = { level };
