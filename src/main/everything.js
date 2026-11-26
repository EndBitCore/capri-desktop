'use strict';

// Every file on the PC by name, like the Everything program: all the drives, programs (.exe) and Windows too.
// Windows lists them (dir /s /b, quick, at low priority) in a worker thread that keeps the list and searches it,
// so she stays quick. Read at launch from the last list (found at once), listed again a little after, then every
// half hour. Names only: the text inside your documents is fileindex.js.

const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { app } = require('electron');

const WIN = process.platform === 'win32';
const EVERY_MS = 2 * 60 * 60 * 1000; // every two hours (listing all the drives is disk work)

let worker = null;
let seq = 0;
const waiting = new Map();
let state = { count: 0, builtAt: 0, building: false };
let timer = null;
let rootsNow = [];
const given = new Set(); // paths it gave out: the only ones the magnifier may open

// portable (on a stick that goes from PC to PC): a list for each PC, or another PC's files would be found here
const store = () => path.join(app.getPath('userData'), process.env.CAPRI_PORTABLE
  ? `allfiles-${String(require('node:os').hostname() || 'pc').replace(/[^\w-]+/g, '_')}.txt` : 'allfiles.txt');

function start() {
  if (worker) return;
  // (unpacked from the app's archive: a worker thread is started from a real file)
  const file = path.join(__dirname, 'everything-worker.js').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  worker = new Worker(file);
  worker.unref();
  worker.on('message', (msg) => {
    if (msg.type === 'built' || msg.type === 'loaded') {
      state = { ...state, count: msg.count, builtAt: msg.builtAt, building: msg.type === 'built' ? false : state.building };
      return;
    }
    const done = waiting.get(msg.id);
    if (done) { waiting.delete(msg.id); done(msg); }
  });
  worker.on('error', (err) => { console.error('[capri] everything:', err.message); worker = null; });
}

function ask(msg, timeout = 5000) {
  if (!worker) return Promise.resolve(null);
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

/** Lists them all again (in the background). */
function rebuild(roots = drives()) {
  start();
  if (!worker || state.building) return;
  state.building = true;
  worker.postMessage({ type: 'build', roots, save: store() });
}

/** At launch: the last list at once, a fresh one after `delay`, then every half hour. */
function begin({ delay = 45000, roots } = {}) {
  if (roots) rootsNow = roots;
  start();
  worker?.postMessage({ type: 'load', file: store() });
  clearInterval(timer);
  // the last list still fresh (under two hours old): no listing at launch, the next one comes on time
  setTimeout(() => { if (!state.count || Date.now() - state.builtAt > EVERY_MS) rebuild(roots || drives()); }, delay).unref?.();
  timer = setInterval(() => rebuild(roots || drives()), EVERY_MS);
  timer.unref?.();
}

/** Every file whose name has the words of `query` (a "\" in it: the path): [{ path, name, folder }] */
async function search(query, { limit = 30, exts = [], under = '', dirs = false } = {}) {
  const res = await ask({ type: 'search', query: String(query || ''), limit, exts, under, dirs }, 20000); // (v82) the list may be read back in first
  const paths = res?.paths || [];
  for (const p of paths) given.add(p);
  if (given.size > 5000) given.clear();
  return paths.map((p) => ({ path: p, name: path.basename(p), folder: path.dirname(p), where: 'name', ...(dirs && { dir: true }) }));
}

const status = () => ({ ...state });
const gave = (file) => given.has(file);

module.exports = { drives, begin, rebuild, search, status, gave, stop: () => { worker?.terminate(); worker = null; } };
