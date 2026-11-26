'use strict';

// Her ears: what she hears (your microphone, or your PC's own sound) turned into text on this PC, offline, by
// sherpa-onnx. One model hears everything: NVIDIA Parakeet TDT 0.6B v3 (CC-BY-4.0), the ears of the native
// Capri. It hears Russian and English (and 23 more European languages), works out by itself which one each
// sentence is in, and writes it properly: capitals, commas, full stops, question marks. "Открой Discord" stays
// "Открой Discord", and an English sentence comes out in English. Downloaded in her setup, into the same folder
// as her native sibling's (%LOCALAPPDATA%\Capri\ears). The sound never leaves the PC.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const sibling = require('./sibling');

const MODELS = {
  parakeet3: {
    item: 'ears-v3', kind: 'transducer', dir: 'parakeet-tdt-0.6b-v3-int8', files: ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'],
    langs: ['bg', 'hr', 'cs', 'da', 'nl', 'en', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'ru', 'uk'],
  },
};
const IDLE_MS = 10 * 60 * 1000; // the model takes ~650 MB of memory: let go of it when nobody talks

// The Russian-only ears earlier builds downloaded (GigaAM: no capitals, no commas, English words as Russian
// nonsense). Nothing hears with them now, so their folder is cleared away (forgetOld).
const OLD = ['giga-am-v2-ru-ctc'];

const folder = (id) => path.join(sibling.root(), 'ears', MODELS[id].dir);
const installed = (id) => Boolean(MODELS[id]) && MODELS[id].files.every((f) => fs.existsSync(path.join(folder(id), f)));

/** The model that hears this language, when it's on this PC. (`wanted` is kept for old settings: any value means Parakeet v3.) */
// eslint-disable-next-line no-unused-vars
function choose(lang, wanted = 'auto') {
  return MODELS.parakeet3.langs.includes(lang) && installed('parakeet3') ? 'parakeet3' : null;
}

/** The model to download for this language when none is there. */
const suggest = (lang) => (MODELS.parakeet3.langs.includes(lang) ? 'parakeet3' : null);

let keep = () => false; // (v83) she's listening all the time ("Hey Capri", live talk): her ears stay loaded
let worker = null;
let calls = new Map();
let nextCall = 1;
let idleTimer = null;

const workerFile = () => path.join(__dirname, 'ears-worker.js').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(workerFile());
  worker.on('message', ({ id, text, error }) => {
    const call = calls.get(id);
    if (!call) return;
    calls.delete(id);
    if (error) call.reject(new Error(error));
    else call.resolve(text);
  });
  const me = worker;
  const gone = (err) => {
    if (worker !== me) return;
    for (const call of calls.values()) call.reject(err || new Error('her ears stopped'));
    calls = new Map();
    worker = null;
  };
  worker.on('error', gone);
  worker.on('exit', () => gone());
  return worker;
}

function unload() {
  clearTimeout(idleTimer);
  idleTimer = null;
  const old = worker;
  worker = null;
  old?.terminate().catch(() => {});
}

/** What her ears are like: the model for this language, whether it's on this PC, the one to get. */
// eslint-disable-next-line no-unused-vars
function status(lang, wanted = 'auto') {
  const model = choose(lang);
  const want = suggest(lang);
  return {
    supported: Boolean(want), installed: Boolean(model), model, lang,
    models: Object.fromEntries(Object.keys(MODELS).map((id) => [id, installed(id)])),
    suggest: want && !installed(want) ? MODELS[want].item : null,
  };
}

/** Whatever Parakeet writes, tidied: no spaces before punctuation, one space between words, a capital to start. */
function tidy(text) {
  let s = String(text || '').replace(/\s+/g, ' ').replace(/\s+([.,!?;:…])/g, '$1').trim();
  if (!s) return '';
  s = s.charAt(0).toLocaleUpperCase() + s.slice(1);
  return s;
}

/** A sentence (16 kHz mono Int16 PCM) as text, with its punctuation. */
// eslint-disable-next-line no-unused-vars
async function hear(lang, pcm, wanted = 'auto') {
  // any language Parakeet knows: it works out the language itself, so a Russian setting still hears English
  const model = installed('parakeet3') ? 'parakeet3' : null;
  if (!model) throw new Error('her ears aren’t downloaded');
  return tidy(await hearWith(model, pcm));
}

function idle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => (keep() ? idle() : unload()), IDLE_MS);
}

function hearWith(model, pcm) {
  idle();
  // (v83) up to 6 threads (was 4): a sentence is decoded sooner on a PC with the cores for it
  const threads = Math.max(1, Math.min(6, Math.floor(os.cpus().length / 2)));
  return new Promise((resolve, reject) => {
    const id = nextCall++;
    calls.set(id, { resolve, reject });
    ensureWorker().postMessage({ id, op: 'hear', kind: MODELS[model].kind, dir: folder(model), threads, pcm });
  });
}

/** (v83) Her ears loaded now (a moment of silence decoded), so the first thing you say isn't waiting for them. */
async function warm() {
  if (!installed('parakeet3') || worker) return false;
  await hearWith('parakeet3', new Int16Array(3200)).catch(() => '');
  return true;
}

/** (v83) While this says yes, her ears are never let go of for being idle. */
function keepWhile(fn) {
  keep = typeof fn === 'function' ? fn : () => false;
}

/** The old ears' folders, gone from the disk (~240 MB). Quietly: a folder in use or locked just stays. */
function forgetOld() {
  for (const dir of OLD) {
    try { fs.rmSync(path.join(sibling.root(), 'ears', dir), { recursive: true, force: true }); } catch { /* stays */ }
  }
}

module.exports = { MODELS, choose, suggest, status, hear, unload, installed, tidy, forgetOld, warm, keepWhile };
