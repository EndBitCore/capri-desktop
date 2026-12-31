'use strict';
const fetch = require('./network-fetch');
const { responseLines } = require('./response-lines');

// Talking to her: a local model through Ollama (https://ollama.com). Done from here, not from
// the overlay's page, which can't reach other local ports. Everything stays on this machine
// unless OLLAMA_HOST points somewhere else, or you pick one of Ollama's cloud models ("beam:cloud"):
// those run on its servers, with the account you're signed in with in Ollama.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

function base() {
  let host = process.env.OLLAMA_HOST || '127.0.0.1:11434';
  if (!/^https?:\/\//.test(host)) host = `http://${host}`;
  return host.replace('://0.0.0.0', '://127.0.0.1').replace(/\/+$/, '');
}

// Ollama's errors come as {"error": "..."}. A cloud model can also say you're signed out (401) or
// out of free use for now (429): her chat moves on to another model then (main.js).
async function failure(res) {
  const body = await res.text().catch(() => '');
  let message = body || `Ollama answered ${res.status}`;
  try {
    message = JSON.parse(body).error || message;
  } catch {
    // not JSON: the body says it
  }
  const code = res.status === 429 || res.status === 503 ? 'busy'
    : res.status === 401 ? 'signin'
      : [402, 403, 404].includes(res.status) ? 'gone' : null;
  return Object.assign(new Error(message), { status: res.status, code });
}

// What Ollama said about each model it lists: { cloud, thinking }
const known = new Map();

// The models installed, by name ("llama3.2:latest", "beam:cloud"...).
async function models() {
  const res = await fetch(`${base()}/api/tags`, { signal: AbortSignal.timeout(2500) });
  if (!res.ok) throw await failure(res);
  const { models: list = [] } = await res.json();
  for (const m of list) known.set(m.name, { ...known.get(m.name), cloud: Boolean(m.remote_host), thinking: Boolean(m.capabilities?.includes('thinking')) });
  return list.map((m) => m.name);
}

// Run on Ollama's servers rather than this PC
const isCloud = (model) => known.get(model)?.cloud ?? /[:-]cloud$/.test(model || '');

// Your Ollama account, when you're signed in to it on this PC: { name, plan }. Signed out: { signin },
// the page that links this PC to an account. null when Ollama can't tell (asleep, cloud turned off).
async function account() {
  const res = await fetch(`${base()}/api/me`, { method: 'POST', signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!res) return null;
  const body = await res.json().catch(() => ({}));
  if (res.ok && body.name) return { name: body.name, plan: body.plan || '' };
  const url = String(body.signin_url || '');
  return url.startsWith('https://ollama.com/') ? { signin: url } : null;
}

// The cloud models you can use for free ("beam:cloud"). There's no API for prices: this reads the
// "free" badges on Ollama's list of cloud models, a few times a day at most.
let free = { at: 0, names: [] };
async function freeModels() {
  if (Date.now() - free.at < 6 * 3600e3) return free.names;
  const res = await fetch('https://ollama.com/search?c=cloud', { signal: AbortSignal.timeout(8000) }).catch(() => null);
  const page = res?.ok ? await res.text().catch(() => '') : '';
  if (!page) return free.names;
  const names = [];
  for (const [card] of page.matchAll(/<li\b[\s\S]*?<\/li>/g)) {
    const slug = /href="\/library\/([\w.-]+)/.exec(card)?.[1];
    if (slug && />\s*free\s*</i.test(card)) names.push(`${slug}:cloud`);
  }
  free = { at: Date.now(), names: [...new Set(names)] };
  return free.names;
}

// Loads the model into memory ahead of the first message (the first answer after a fresh start
// otherwise waits for it to load, which can take a while). Nothing to load for a cloud model.
function warm(model) {
  if (isCloud(model)) return;
  fetch(`${base()}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, keep_alive: '15m' }),
  }).catch(() => {});
}

// Her answer, streamed: onDelta(piece) as it comes, resolves with all of it.
async function thinkingOption(model, mode) {
  let info = known.get(model);
  if (!info?.thinkingValues) {
    try {
      const res = await fetch(`${base()}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model }), signal: AbortSignal.timeout(2500) });
      if (!res.ok) return undefined;
      const body = await res.json();
      const values = body.thinking?.values || (body.capabilities?.includes('thinking') ? (/gpt-oss/i.test(model) ? ['low', 'medium', 'high'] : [false, true]) : []);
      info = { ...info, thinkingValues: values };
      known.set(model, info);
    } catch { return undefined; }
  }
  const values = info.thinkingValues;
  const desired = ({ fast: 'low', basic: 'medium', heavy: 'high', extra: 'xhigh', max: 'max' })[mode] || 'medium';
  if (values.includes(desired)) return desired;
  const levels = ['low', 'medium', 'high', 'xhigh', 'max'];
  const supported = levels.filter(level => values.includes(level));
  if (supported.length) return supported.filter(level => levels.indexOf(level) <= levels.indexOf(desired)).at(-1) || supported[0];
  if (values.includes(true)) return mode !== 'fast' || !values.includes(false);
  return undefined;
}

async function chat({ model, messages, maxTokens, sampling = {}, think, onReasoning, onUsage }, onDelta, signal) {
  // cloud models think before they answer, and that counts in num_predict: kept short, with room for it
  const thinks = isCloud(model) && known.get(model)?.thinking;
  const res = await fetch(`${base()}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      keep_alive: '15m', // she stays loaded while you chat
      ...(think !== undefined && { think }),
      options: { ...sampling, num_predict: maxTokens || (thinks ? 1200 : 1024) },
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(165000)]) : AbortSignal.timeout(165000),
  });
  if (!res.ok) throw await failure(res);
  let text = '';
  for await (const line of responseLines(res.body)) {
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.error) throw new Error(msg.error);
    if (typeof msg.message?.thinking === 'string' && msg.message.thinking) onReasoning?.(msg.message.thinking);
    const piece = msg.message?.content;
    if (typeof piece === 'string' && piece) {
      text += piece;
      onDelta(piece);
    }
    if (msg.done) {
      if (Number.isSafeInteger(msg.prompt_eval_count) && Number.isSafeInteger(msg.eval_count))
        onUsage?.(msg.prompt_eval_count + msg.eval_count);
      return text;
    }
  }
  throw new Error('Поток ответа Ollama прервался до завершения.');
}

// Whether a model can look at pictures (gemma3 can, llama3.2 can't). Can't tell: yes, try it.
async function canSee(model) {
  const res = await fetch(`${base()}/api/show`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res?.ok) return true;
  const info = await res.json().catch(() => ({}));
  return !Array.isArray(info.capabilities) || info.capabilities.includes('vision');
}

// --- Ollama in the background (v46) -------------------------------------------------------------------
// Picking Ollama used to work only while its own app happened to be running (and its tray app is often not started,
// or closed). Now she wakes it herself: `ollama serve`, hidden, no window, no tray icon, and it stays up in the
// background after that (an idle Ollama holds no model in memory: it lets go of one after keep_alive).

/** Ollama's command and its tray app, where its installer puts them (Windows), or null for the command on PATH. */
function files() {
  const dir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Ollama');
  return { app: path.join(dir, 'ollama app.exe'), cli: path.join(dir, 'ollama.exe') };
}

let onPath; // undefined: not looked yet; null: not there; else the path
function whichOllama() {
  if (onPath !== undefined) return Promise.resolve(onPath);
  return new Promise((resolve) => {
    execFile(process.platform === 'win32' ? 'where.exe' : 'which', ['ollama'], { windowsHide: true, timeout: 5000 }, (err, out) => {
      onPath = err ? null : String(out).split(/\r?\n/)[0].trim() || null;
      resolve(onPath);
    });
  });
}

/** Where `ollama` is on this PC, or null when it isn't installed. */
async function installed() {
  try { if (fs.existsSync(files().cli)) return files().cli; } catch { /* no access */ }
  return whichOllama();
}

const up = () => models().then(() => true, () => false);
let waking = null;
let lastTry = 0;
let mine = null; // the `ollama serve` she started (left running when she quits: it's in the background on purpose)

/**
 * Ollama answering, started hidden in the background if it's installed and asleep. Resolves true when it answers.
 * `quiet`: a background look (her list of models every few seconds) that doesn't try again before a minute.
 */
async function ensure({ quiet = false } = {}) {
  if (await up()) return true;
  const host = String(process.env.OLLAMA_HOST || '127.0.0.1').replace(/^https?:\/\//, '');
  if (!/^(127\.0\.0\.1|localhost|0\.0\.0\.0|\[?::1\]?)(:|\/|$)/.test(host)) return false; // another PC's Ollama: not hers to start
  if (waking) return waking;
  if (quiet && Date.now() - lastTry < 60e3) return false;
  lastTry = Date.now();
  waking = (async () => {
    const cli = await installed();
    if (!cli) return false;
    if (!mine || mine.exitCode !== null) {
      // keep_alive a little longer than Ollama's own 5 minutes: she talks in bursts
      const env = { ...process.env, OLLAMA_KEEP_ALIVE: process.env.OLLAMA_KEEP_ALIVE || '15m' };
      mine = spawn(cli, ['serve'], { detached: true, stdio: 'ignore', windowsHide: true, env });
      mine.on('error', () => { mine = null; });
      mine.unref();
    }
    for (let i = 0; i < 40; i++) {
      if (await up()) return true;
      await new Promise((r) => setTimeout(r, 500));
    }
    return false;
  })().finally(() => { waking = null; });
  return waking;
}

/** Ollama is running right now (a quick look, nothing started). */
const running = () => up();

module.exports = { base, models, isCloud, account, freeModels, warm, chat, thinkingOption, canSee, ensure, installed, running, files };
