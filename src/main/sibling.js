'use strict';

// Her brain, ears and voice: downloaded into %LOCALAPPDATA%\Capri, same as her native sibling, not into her own
// folder — on many PCs that folder is the Desktop (run straight from the unzipped download), and nobody wants
// several gigabytes of models landing there. On a USB stick it's always CapriData next to her .exe instead.
// A short-lived version of this build kept things in a `models` folder next to her; that spot is picked up once,
// automatically (main.js migrateStorageOnce), so nothing already downloaded there is fetched again.

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

let electronApp = null;
try { ({ app: electronApp } = require('electron')); } catch { /* not every caller has Electron (tests) */ }

/** Her own folder: where she's installed (packaged) or the project's root (run from source). */
function appHome() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) return process.env.PORTABLE_EXECUTABLE_DIR;
  if (electronApp?.isPackaged) return path.dirname(process.execPath);
  return path.resolve(__dirname, '..', '..');
}

const exists = (p) => {
  try { return fs.existsSync(p); } catch { return false; }
};
const dirs = (p) => {
  try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
};
const files = (p) => {
  try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name); } catch { return []; }
};

/** Where her sibling keeps her things (config `capriData` can point elsewhere). */
function root() {
  const set = config.load().capriData;
  if (set) return set;
  if (process.env.CAPRI_PORTABLE) return process.env.CAPRI_PORTABLE; // portable: her brain and ears on the stick too
  const local = process.env.LOCALAPPDATA || (process.env.USERPROFILE && path.join(process.env.USERPROFILE, 'AppData', 'Local')) || '';
  return local ? path.join(local, 'Capri') : path.join(appHome(), 'models'); // no AppData (rare): fall back to beside her
}

/** Where a short-lived version of this build used to keep this (null on a stick: there's nothing to migrate from). */
function legacyRoot() {
  if (process.env.CAPRI_PORTABLE || process.env.PORTABLE_EXECUTABLE_DIR) return null;
  return path.join(appHome(), 'models');
}

// the newest folder named like `prefix…` that holds `needed`
function newest(base, prefix, needed) {
  const found = dirs(base).filter((d) => d.startsWith(prefix) && exists(path.join(base, d, needed)));
  found.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  return found[0] ? path.join(base, found[0]) : null;
}

/** llama.cpp's server and the models beside it: { engine, server, models: [{ name, file, eyes, size }] } or null. */
function brain(at = root()) {
  const base = path.join(at, 'brain');
  const engine = newest(base, 'engine-', 'llama-server.exe');
  if (!engine) {
    const shared=path.join(process.env.LOCALAPPDATA || path.join(require('node:os').homedir(),'AppData','Local'),'Capri');
    return path.resolve(at)!==path.resolve(shared)?brain(shared):null;
  }
  const folder = path.join(base, 'models');
  const all = files(folder).filter((f) => /\.gguf$/i.test(f));
  const firstShard = name => !/-\d{5}-of-\d{5}\.gguf$/i.test(name) || /-00001-of-\d{5}\.gguf$/i.test(name);
  const isProjector = (name) => /^mmproj-/i.test(name) || /[.-]mmproj(?:[-_.]|$)/i.test(name);
  const eyesOf = (name) => {
    // gemma-4-E4B-it-Q4_0.gguf -> mmproj-gemma-4-E4B-it-*.gguf
    const stem = name.replace(/-(?:Q\d\w*|F16|BF16|IQ\w+)\.gguf$/i, '').toLowerCase();
    return all.find((f) => isProjector(f) && (f.toLowerCase().startsWith(`mmproj-${stem}`) || f.toLowerCase().startsWith(`${stem}.mmproj-`) || f.toLowerCase().startsWith(`${stem}-mmproj-`))) || null;
  };
  const models = all.filter((f) => !isProjector(f) && firstShard(f)).map((name) => {
    const eyes = eyesOf(name);
    let size = 0;
    try { size = fs.statSync(path.join(folder, name)).size; } catch { /* gone meanwhile */ }
    return { name: name.replace(/\.gguf$/i, ''), file: path.join(folder, name), eyes: eyes && path.join(folder, eyes), size };
  });
  if (!models.length) return null;
  return { engine, server: path.join(engine, 'llama-server.exe'), models };
}

/** The brains (gguf files) that are downloaded, even when llama.cpp itself isn't yet: their names. */
function ggufs() {
  return files(path.join(root(), 'brain', 'models')).filter((f) => /\.gguf$/i.test(f) && !/^mmproj-/i.test(f) && !/[.-]mmproj(?:[-_.]|$)/i.test(f) && (!/-\d{5}-of-\d{5}\.gguf$/i.test(f) || /-00001-of-\d{5}\.gguf$/i.test(f))).map((f) => f.replace(/\.gguf$/i, ''));
}

/** llama.cpp's folder alone (a model may not be there yet). */
function engine() {
  return newest(path.join(root(), 'brain'), 'engine-', 'llama-server.exe');
}

/** (v47) llama.cpp built for the processor alone (no graphics card needed at all), or null. */
function cpuEngine() {
  return newest(path.join(root(), 'brain'), 'cpu-engine-', 'llama-server.exe');
}

module.exports = { root, legacyRoot, appHome, brain, engine, cpuEngine, ggufs };
