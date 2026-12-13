'use strict';

// Local llama.cpp server, loaded on request. Saver releases idle model memory after a minute;
// the game budget uses smaller batches and a 30-second idle timeout on the next launch.
// A GPU loading failure can fall back to the CPU.

const net = require('node:net');
const { spawn, execFile } = require('node:child_process');
const config = require('./config');
const sibling = require('./sibling');

let server = null; // { child, port, model, eyes, cpu }
let starting = null;
let gameMode = false;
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
  const requestedWindow = Number(cfg.brainContext) || 8192;
  const window = speed(cfg) === 'saver' ? Math.min(requestedWindow, 8192) : requestedWindow;
  const n = gameMode ? Math.min(2, threads()) : threads();
  // Fast mode favors response latency; saver/game mode leaves more resources for other apps.
  const fast = !gameMode && speed(cfg) === 'fast';
  return [
    '-m', model.file,
    ...(model.eyes ? ['--mmproj', model.eyes] : []),
    '--host', '127.0.0.1', '--port', String(port),
    '-c', String(window), '-np', '1', '-a', 'capri',
    '--jinja', '--reasoning', 'off', '--no-webui', '--sleep-idle-seconds', gameMode ? '30' : fast ? '1800' : '60', '--log-disable',
    '-t', String(n), '-tb', String(n), '--prio', fast ? '0' : '-1',
    // (v88) no polling only in 'saver' (gentler on the processor); 'fast' keeps llama.cpp's own polling: no wake-up
    // delay between her words
    ...(fast ? [] : ['--poll', '0', '--poll-batch', '0']),
    ...(gameMode ? ['-b', '128', '-ub', '64'] : fast && !cpu ? ['-b', '2048', '-ub', '512'] : ['-b', '512', '-ub', '128']),
    '--cache-reuse', '256',
    // (no 8-bit K cache and no --no-mmap any more: with them, on Vulkan, she thought much longer and saw the screen worse,
    // and every wake-up read the whole model from disk again; the stable build's settings are back)
    // hybrid: a mixture of experts keeps its experts on the processor; any other model splits its layers
    ...(cpu ? ['--device', 'none', '-ngl', '0', '--no-mmproj-offload'] : level === 1 ? (isMoe(model) ? ['--cpu-moe'] : ['-ngl', String(HYBRID_LAYERS)]) : ['-ngl', '999']),
  ];
}

/** The saved speed setting; game mode temporarily limits either choice. */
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
  if (process.platform === 'win32') execFile('taskkill', ['/pid', String(s.child.pid), '/t', '/f'], { windowsHide: true }, () => {});
  else s.child.kill();
}

async function launch(model, level = 0) {
  const split = /-00001-of-(\d{5})\.gguf$/i.exec(model.file);
  if (split) {
    for (let part = 1; part <= Number(split[1]); part++) {
      const file = model.file.replace(/-00001-of-/, `-${String(part).padStart(5, '0')}-of-`);
      if (!require('node:fs').existsSync(file)) throw new Error(`Модель ${model.name} скачана не полностью. Отсутствует ${require('node:path').basename(file)}. Докачайте все части GGUF в папку моделей.`);
    }
  }
  const cpu = level >= 2;
  const found = sibling.brain();
  const device = config.load().brainDevice || 'auto';
  const port = await freePort();
  // on the processor: llama.cpp's own build for it when it's there (it starts on a PC with no graphics driver at all)
  const cpuDir = cpu ? sibling.cpuEngine?.() : null;
  const exe = cpuDir ? require('node:path').join(cpuDir, 'llama-server.exe') : found.server;
  const child = spawn(exe, args(model, port, level), { cwd: cpuDir || found.engine, windowsHide: true, stdio: 'ignore' });
  server = { child, port, model: model.name, eyes: Boolean(model.eyes), cpu, level, device, speed: speed(), gameMode };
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
  if (want && !models().includes(want)) throw new Error(`Выбранная модель ${want} отсутствует в папке моделей Capri. Выберите установленную модель в настройках.`);
  const model = pick(undefined, want);
  if (!model) throw Object.assign(new Error('her brain isn’t on this PC (no %LOCALAPPDATA%\\Capri\\brain)'), { code: 'nobrain' });
  const device = config.load().brainDevice || 'auto';
  // the same model, but you picked another place for it to think (Settings): restarted there
  if (server && server.model === model.name && server.child.exitCode === null && (server.device !== device || server.speed !== speed() || server.gameMode !== gameMode)) stop();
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

// Apply at the next requested answer; entering a game never aborts an answer in progress.
const setGameMode = (active) => { gameMode = active === true; };

module.exports = { ensure, stop, models, pick, running, onCpu, where, canSee, args, wantedLevel, speed, setGameMode };
