'use strict';

const {channel} = require('node:diagnostics_channel');
const path = require('node:path');
const fs = require('node:fs/promises');
const seen = new Set();
let writes = Promise.resolve();

// Keep only the current launch. Never record arguments, environment or paths.
module.exports = function traceStartup(stage, folder) {
  if (process.platform !== 'win32' || seen.has(stage)) return;
  const file = path.join(folder, 'startup-processes.log');
  const first = !seen.size;
  seen.add(stage);
  const log = line => {
    writes = writes.then(() => fs.appendFile(file, new Date().toISOString() + ' ' + line + '\n')).catch(() => {});
  };
  if (first) writes = fs.writeFile(file, '').catch(() => {});
  log(stage);
  if (active) { active.refresh(); return; }
  const events = channel('child_process');
  let count = 0;
  const observe = ({process:child}) => {
    if (++count > 80) return;
    child.once('spawn', () => {
      const name = path.basename(child.spawnfile || '').toLowerCase();
      const label = /^(?:cmd|powershell|pwsh|where|reg|tasklist|ollama|codex|claude|node|conhost|llama-server|python|nvidia-smi)(?:\.exe)?$/.test(name) ? name : 'other';
      log(label + ' pid=' + child.pid);
    });
  };
  events.subscribe(observe);
  active = setTimeout(() => {
    events.unsubscribe(observe);
    active = null;
  }, 45000);
  active.unref();
};
let active;
