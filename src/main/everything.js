'use strict';

// Every file on the PC by name, like the Everything program: all the drives, programs (.exe) and Windows too.
// Windows lists them (dir /s /b, quick, at low priority) in a worker thread that keeps the list and searches it,
// so she stays quick. It loads a saved list, or builds one, on the first actual search. Names only: fileindex.js.

const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { app } = require('electron');

const WIN = process.platform === 'win32';
const BUILD_WAIT_MS = 15000;
const LOAD_WAIT_MS = 20000;
const IDLE_MS = 5 * 60_000;

let worker = null;
let seq = 0;
const waiting = new Map();
let state = { count: 0, builtAt: 0, building: false };
let rootsNow = [];
const given = new Set(); // paths it gave out: the only ones the magnifier may open
let loaded = false;
let loadPromise = null;
let resolveLoad = null;
let loadTimer = null;
let buildPromise = null;
let resolveBuild = null;
let generation = 0;
let idleTimer = null;

// portable (on a stick that goes from PC to PC): a list for each PC, or another PC's files would be found here
const store = () => path.join(app.getPath('userData'), process.env.CAPRI_PORTABLE
  ? `allfiles-${String(require('node:os').hostname() || 'pc').replace(/[^\w-]+/g, '_')}.txt` : 'allfiles.txt');

function start() {
  if (worker) return;
  // (unpacked from the app's archive: a worker thread is started from a real file)
  const file = path.join(__dirname, 'everything-worker.js').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  const instance = new Worker(file);
  worker = instance;
  let saved = false;
  instance.unref();
  instance.on('message', (msg) => {
    if (worker !== instance) return;
    if (msg.type === 'built' || msg.type === 'loaded') saved = msg.saved;
    // Drop the worker heap and native buffers together. Keep the results already
    // shown (including permission to open them) and any RAM-only index.
    clearTimeout(idleTimer);
    if (saved) {
      idleTimer = setTimeout(() => {
        if (worker !== instance || state.building || waiting.size || !loaded) return;
        worker = null;
        loaded = false;
        loadPromise = null;
        instance.terminate();
      }, IDLE_MS);
      idleTimer.unref();
    }
    if (msg.type === 'built' || msg.type === 'loaded') {
      state = { ...state, count: msg.count, builtAt: msg.builtAt, building: msg.type === 'built' ? false : state.building };
      loaded = true;
      clearTimeout(loadTimer); loadTimer = null;
      resolveLoad?.(); resolveLoad = null;
      if (msg.type === 'built') { resolveBuild?.(); resolveBuild = null; buildPromise = null; }
      return;
    }
    const done = waiting.get(msg.id);
    if (done) { waiting.delete(msg.id); done(msg); }
  });
  instance.on('error', (err) => {
    console.error('[capri] everything:', err.message);
    if (worker !== instance) return;
    worker = null; state.building = false; loaded = false; loadPromise = null; buildPromise = null;
    clearTimeout(loadTimer); loadTimer = null;
    resolveLoad?.(); resolveLoad = null; resolveBuild?.(); resolveBuild = null;
  });
}

function ask(msg, timeout = 5000) {
  if (!worker) return Promise.resolve(null);
  clearTimeout(idleTimer);
  const id = ++seq;
  return new Promise((resolve) => {
    const t = setTimeout(() => { waiting.delete(id); resolve(null); }, timeout);
    waiting.set(id, (res) => { clearTimeout(t); resolve(res); });
    worker.postMessage({ ...msg, id });
  });
}

// the drives there are (C:, D:…), whole
let driveCache=null,driveCacheAt=0;
function drives() {
  if(driveCache && Date.now()-driveCacheAt<30000)return [...driveCache];
  if (!WIN) return rootsNow.length ? rootsNow : [require('node:os').homedir()];
  const list = [];
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    try { if (fs.statSync(`${letter}:\\`).isDirectory()) list.push(`${letter}:\\`); } catch { /* none */ }
  }
  driveCache=list;driveCacheAt=Date.now();return [...list];
}

/** Lists them all again (in the background); used explicitly or by an empty first search. */
function rebuild(roots = rootsNow.length ? rootsNow : drives()) {
  start();
  if (!worker || state.building) return;
  clearTimeout(idleTimer);
  state.building = true;
  buildPromise = new Promise((resolve) => { resolveBuild = resolve; });
  worker.postMessage({ type: 'build', roots, save: store() });
}

/** Remembers explicit roots without starting a worker or walking them. */
function begin({ roots } = {}) {
  if (roots) rootsNow = roots;
}

async function loadIndex() {
  start();
  if (loaded) return;
  if (!loadPromise) {
    loadPromise = new Promise((resolve) => { resolveLoad = resolve; });
    worker?.postMessage({ type: 'load', file: store() });
    loadTimer = setTimeout(() => { loadTimer = null; resolveLoad?.(); resolveLoad = null; }, LOAD_WAIT_MS);
    loadTimer.unref?.();
  }
  await loadPromise;
}

async function waitForBuild() {
  if (!state.building || !buildPromise) return;
  const building = buildPromise;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, BUILD_WAIT_MS);
    timer.unref?.();
    building.then(() => { clearTimeout(timer); resolve(); });
  });
}

/** Every file whose name has the words of `query` (a "\" in it: the path): [{ path, name, folder }] */
async function search(query, { limit = 30, exts = [], under = '', dirs = false } = {}) {
  if (!String(query || '').trim()) return [];
  const currentGeneration = generation;
  await loadIndex();
  if (currentGeneration !== generation) return [];
  if (!state.count && !state.building) rebuild();
  await waitForBuild();
  if (currentGeneration !== generation) return [];
  const res = await ask({ type: 'search', query: String(query || ''), limit, exts, under, dirs }, 20000); // (v82) the list may be read back in first
  if (currentGeneration !== generation) return [];
  const paths = res?.paths || [];
  for (const p of paths) given.add(p);
  if (given.size > 5000) given.clear();
  return paths.map((p) => ({ path: p, name: path.basename(p), folder: path.dirname(p), where: 'name', ...(dirs && { dir: true }) }));
}

const status = () => ({ ...state });
const gave = (file) => given.has(file);

function stop() {
  generation++;
  clearTimeout(idleTimer);
  const old = worker;
  worker = null;
  old?.terminate();
  clearTimeout(loadTimer); loadTimer = null;
  resolveLoad?.(); resolveLoad = null;
  resolveBuild?.(); resolveBuild = null;
  for (const done of waiting.values()) done(null);
  waiting.clear();
  loaded = false; loadPromise = null; buildPromise = null;
  state = { count: 0, builtAt: 0, building: false };
  given.clear();
}

module.exports = { drives, begin, rebuild, search, status, gave, stop };
