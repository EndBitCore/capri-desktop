'use strict';

// Her own brain, on this PC: llama.cpp's llama-server with the model her sibling downloaded (Gemma 4 E4B by
// default), on the graphics card through Vulkan. Started once and kept warm, so an answer starts in a
// moment; it lets go of the card's memory by itself after 15 idle minutes (--sleep-idle-seconds) and wakes on
// the next message. A crash while loading on the graphics card gets one more try on the processor.

const net = require('node:net');
const { spawn, execFile } = require('node:child_process');
const config = require('./config');
const sibling = require('./sibling');

let server = null; // { child, port, model, eyes, cpu }
let starting = null;
// how far down she had to go for each model: 0 the graphics card, 1 its experts on the processor (a mixture of
// experts like Gemma 4 26B A4B on a smaller card), 2 the processor alone
const fallback = new Map();
const isMoe = (model) => /-A\d+B\b|moe/i.test(model.name);

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

const threads = () => Math.max(1, Math.min(4, Math.floor(require('node:os').cpus().length / 2)));

/** The model to run: the one picked in her menu, else the biggest one there (the smartest it has). */
function pick(found = sibling.brain(), want = '') {
  if (!found) return null;
  const { brainModel, chatModel } = config.load();
  const wanted = (want && found.models.some((m) => m.name === want) ? want : '') || brainModel || chatModel;
  // a coder model (the DEV window's) is never her own brain by default: only when asked for by name
  const own = found.models.filter((m) => !/coder/i.test(m.name));
  return found.models.find((m) => m.name === wanted) || [...(own.length ? own : found.models)].sort((a, b) => b.size - a.size)[0];
}

/** Its command line: B's own, with a bigger window for her tools and a cache that keeps her prompt between turns. */
function args(model, port, level) {
  const cpu = level === true || level >= 2;
  const cfg = config.load();
  const window = Number(cfg.brainContext) || 8192;
  const n = threads();
  // (v83) her Settings › Brain › Speed. 'fast' (the default): her prompt is read in big batches (on the graphics card
  // that's several times quicker: her first word comes sooner), at normal priority, and she stays loaded half an hour
  // between talks (waking up from disk was the long pause after a break). 'saver': the old, gentle way — small
  // batches, low priority, let go after five quiet minutes — for a weak PC or a heavy game alongside.
  const fast = speed(cfg) === 'fast';
  return [
    '-m', model.file,
    ...(model.eyes ? ['--mmproj', model.eyes] : []),
    '--host', '127.0.0.1', '--port', String(port),
    '-c', String(window), '-np', '1', '-a', 'capri',
    '--jinja', '--reasoning', 'off', '--no-webui', '--sleep-idle-seconds', fast ? '1800' : '300', '--log-disable',
    '-t', String(n), '-tb', String(n), '--prio', fast ? '0' : '-1',
    // (v88) no polling only in 'saver' (gentler on the processor); 'fast' keeps llama.cpp's own polling: no wake-up
    // delay between her words
    ...(fast ? [] : ['--poll', '0', '--poll-batch', '0']),
    ...(fast && !cpu ? ['-b', '2048', '-ub', '512'] : ['-b', '512', '-ub', '128']),
    '--cache-reuse', '256',
    // (no 8-bit K cache and no --no-mmap any more: with them, on Vulkan, she thought much longer and saw the screen worse,
    // and every wake-up read the whole model from disk again; the stable build's settings are back)
    // hybrid: a mixture of experts keeps its experts on the processor; any other model splits its layers
    ...(cpu ? ['--device', 'none', '-ngl', '0', '--no-mmproj-offload'] : level === 1 ? (isMoe(model) ? ['--cpu-moe'] : ['-ngl', String(HYBRID_LAYERS)]) : ['-ngl', '999']),
  ];
}

/** Her brain's speed setting: 'fast' unless 'saver' was picked. */
const speed = (cfg = config.load()) => (cfg.brainSpeed === 'saver' ? 'saver' : 'fast');

// how many layers of a model that isn't a mixture of experts go on the graphics card in "hybrid" (about half of a Gemma 4 E4B/E2B)
const HYBRID_LAYERS = 18;

// Where she thinks, as picked in her Settings (config brainDevice): 'auto' starts on the graphics card and goes down by
// itself when it doesn't fit; 'gpu', 'hybrid' and 'cpu' are kept as asked (a crash on the card still falls back).
const DEVICE_LEVEL = { gpu: 0, hybrid: 1, cpu: 2 };
function wantedLevel(model) {
  const device = config.load().brainDevice || 'auto';
  if (device in DEVICE_LEVEL) return DEVICE_LEVEL[device];
  return fallback.get(model.name) || 0;
}

async function healthy(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

function stop() {
  const s = server;
  if (s) s.stopping = true;
  server = null;
  if (!s?.child || s.child.exitCode !== null) return;
  if (process.platform === 'win32') execFile('taskkill', ['/pid', String(s.child.pid), '/t', '/f'], () => {});
  else s.child.kill();
}

async function launch(model, level = 0) {
  const cpu = level >= 2;
  const found = sibling.brain();
  const device = config.load().brainDevice || 'auto';
  const port = await freePort();
  // on the processor: llama.cpp's own build for it when it's there (it starts on a PC with no graphics driver at all)
  const cpuDir = cpu ? sibling.cpuEngine?.() : null;
  const exe = cpuDir ? require('node:path').join(cpuDir, 'llama-server.exe') : found.server;
  const child = spawn(exe, args(model, port, level), { cwd: cpuDir || found.engine, windowsHide: true, stdio: 'ignore' });
  server = { child, port, model: model.name, eyes: Boolean(model.eyes), cpu, level, device, speed: speed() };
  const mine = server;
  child.on('exit', () => {
    if (server === mine) server = null;
  });
  const until = Date.now() + 180000;
  while (Date.now() < until) {
    if (mine.stopping) throw new Error('her brain was restarted');
    if (child.exitCode !== null) {
      if (!cpu) {
        // the graphics card didn't take it: a mixture of experts tries with its experts on the processor, then the processor
        // (asked for the processor only, or already on it: nothing lower to go to)
        const next = level === 0 && isMoe(model) ? 1 : 2;
        if (next <= level) throw new Error('her brain crashed while loading (close heavy games and try again)');
        fallback.set(model.name, next);
        return launch(model, next);
      }
      throw new Error('her brain crashed while loading (close heavy games and try again)');
    }
    if (server !== mine) throw new Error('her brain was restarted');
    if (await healthy(port)) return server;
    await new Promise((r) => setTimeout(r, 400));
  }
  stop();
  throw new Error('her brain took too long to load');
}

/** The running server's base URL (http://127.0.0.1:port/v1), started if needed — with `want` (a model of hers, by
 *  name: her DEV window asks for Qwen-Coder) instead of her usual one; another model means the server restarts. */
async function ensure(want = '') {
  const model = pick(undefined, want);
  if (!model) throw Object.assign(new Error('her brain isn’t on this PC (no %LOCALAPPDATA%\\Capri\\brain)'), { code: 'nobrain' });
  const device = config.load().brainDevice || 'auto';
  // the same model, but you picked another place for it to think (Settings): restarted there
  if (server && server.model === model.name && server.child.exitCode === null && (server.device !== device || server.speed !== speed())) stop();
  if (starting) {
    const pending = starting;
    const url = await pending.catch(() => null);
    if (url && server?.model === model.name) return url;
    if (starting) return ensure(want);
  }
  if (server && server.model === model.name && server.child.exitCode === null) return `http://127.0.0.1:${server.port}/v1`;
  stop();
  starting = launch(model, wantedLevel(model))
    .then((s) => `http://127.0.0.1:${s.port}/v1`)
    .finally(() => { starting = null; });
  return starting;
}

const models = () => (sibling.brain()?.models || []).map((m) => m.name);
const running = () => Boolean(server);
const onCpu = () => Boolean(server?.cpu);
/** Where the running brain thinks: 'gpu', 'hybrid', 'cpu', or '' when it isn't running. */
const where = () => (!server ? '' : server.cpu ? 'cpu' : server.level === 1 ? 'hybrid' : 'gpu');
const canSee = () => Boolean(pick()?.eyes);

module.exports = { ensure, stop, models, pick, running, onCpu, where, canSee, args, wantedLevel, speed };
