'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const sample = require('./voice-sample');

const root = () => path.join(require('./sibling').root(), 'voice', 'local-clone');
const python = () => path.join(root(), 'env', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const marker = () => path.join(root(), 'ready.json');
let child = null, installer = null, nextId = 1, idleTimer = null, setupPromise = null, progress = '', busy = false;
const calls = new Map();
function status() { return { installed: fs.existsSync(marker()) && fs.existsSync(python()), installing: Boolean(setupPromise), progress, busy }; }
function lowerPriority(pid) { try { os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {} }
function stop() {
  clearTimeout(idleTimer);
  const current = child; child = null;
  current?.kill();
  for (const cb of [...calls.values()]) cb({ ok: false, error: 'cancelled' });
  calls.clear();
}
function start() {
  clearTimeout(idleTimer);
  if (child) return child;
  if (!fs.existsSync(python())) throw Error('Сначала нажмите «Установить локальный голос».');
  fs.mkdirSync(root(), { recursive: true });
  const worker = path.join(root(), 'worker.py');
  fs.writeFileSync(worker, fs.readFileSync(path.join(__dirname, 'local-voice-worker.py')));
  const env = { ...process.env, HF_HOME: path.join(root(), 'cache'), PYTHONUNBUFFERED: '1', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', TOKENIZERS_PARALLELISM: 'false', OMP_NUM_THREADS: '2' };
  const current = child = spawn(python(), ['-u', worker], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  lowerPriority(current.pid);
  current.stdin.on('error', () => {});
  readline.createInterface({ input: current.stdout }).on('line', line => {
    if (!line.startsWith('CAPRI_VOICE_RESULT:')) return;
    try { const result = JSON.parse(line.slice(19)); const done = calls.get(result.id); calls.delete(result.id); done?.(result); } catch {}
  });
  current.stderr.on('data', bytes => { progress = String(bytes).trim().slice(-300); });
  const ended = error => {
    if (child !== current) return;
    child = null;
    for (const done of [...calls.values()]) done({ ok: false, error: error?.message || progress || 'Локальный голос завершился.' });
    calls.clear();
  };
  current.on('error', ended); current.on('exit', () => ended());
  return current;
}
function request(body, signal, timeout = 240000) {
  signal?.throwIfAborted();
  const current = start(), id = nextId++;
  return new Promise((resolve, reject) => {
    const finish = result => {
      clearTimeout(timer); signal?.removeEventListener('abort', aborted);
      idleTimer = setTimeout(stop, 60000); idleTimer.unref?.();
      result.ok ? resolve(result) : reject(Error(result.error || 'Локальный голос не ответил.'));
    };
    const aborted = () => stop();
    const timer = setTimeout(() => { stop(); }, timeout); timer.unref?.();
    calls.set(id, finish); signal?.addEventListener('abort', aborted, { once: true });
    current.stdin.write(`${JSON.stringify({ ...body, id })}\n`);
  });
}
function command(exe, args) {
  return new Promise((resolve, reject) => {
    const proc = installer = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PIP_DISABLE_PIP_VERSION_CHECK: '1' } });
    lowerPriority(proc.pid);
    const timer = setTimeout(() => { proc.kill(); reject(Error('Установка заняла слишком много времени. Повторите позже.')); }, 20 * 60000);
    const read = b => { progress = String(b).trim().slice(-300); };
    proc.stdout.on('data', read); proc.stderr.on('data', read);
    proc.on('error', e => { if (installer === proc) installer = null; clearTimeout(timer); reject(e); });
    proc.on('exit', code => { if (installer === proc) installer = null; clearTimeout(timer); code === 0 ? resolve() : reject(Error(progress || `Установка: код ${code}`)); });
  });
}
function install() {
  if (setupPromise) return setupPromise;
  setupPromise = (async () => {
    fs.mkdirSync(root(), { recursive: true });
    progress = 'Создаю отдельное окружение Python…';
    if (!fs.existsSync(python())) await command(process.env.CAPRI_PYTHON || 'python', ['-m', 'venv', path.join(root(), 'env')]);
    progress = 'Устанавливаю движок Qwen3-TTS…';
    await command(python(), ['-m', 'pip', 'install', 'torch', 'torchaudio', '--index-url', 'https://download.pytorch.org/whl/cpu']);
    await command(python(), ['-m', 'pip', 'install', 'qwen-tts==0.1.1', 'soundfile']);
    progress = 'Скачиваю локальную модель голоса…';
    await request({ op: 'prepare' }, undefined, 20 * 60000);
    fs.writeFileSync(marker(), JSON.stringify({ model: 'Qwen/Qwen3-TTS-12Hz-0.6B-Base' }));
    progress = 'Готово. Голос работает локально.';
    stop();
  })().finally(() => { setupPromise = null; });
  return setupPromise;
}
async function synth({ text, lang, reference, signal, speed = 1 }, format) {
  if (busy) throw Error('Локальный голос ещё заканчивает предыдущую фразу.');
  if (!status().installed) throw Error('Сначала установите локальный голос в настройках.');
  const file = sample.checkedPath(reference);
  busy = true;
  const output = path.join(root(), `${randomUUID()}.wav`);
  try {
    await request({ text: String(text || '').trim().slice(0, 1000), lang, reference: file, reference_text: reference.text || '', output }, signal);
    signal?.throwIfAborted();
    const tempo = String(Math.max(.5, Math.min(2, Number(speed) || 1)));
    return format === 'mp3'
      ? await sample.convert(['-i', output, '-filter:a', `atempo=${tempo}`, '-f', 'mp3', '-b:a', '128k', 'pipe:1'])
      : await sample.convert(['-i', output, '-filter:a', `atempo=${tempo}`, '-f', 's16le', '-ac', '1', '-ar', '24000', 'pipe:1']);
  } finally { busy = false; try { fs.rmSync(output); } catch {} }
}
async function speak(options) { return synth(options, 'mp3'); }
async function stream(options, onChunk) {
  const pcm = await synth(options, 'pcm');
  for (let at = 0; at < pcm.length; at += 8192) { options.signal?.throwIfAborted(); onChunk(pcm.subarray(at, at + 8192)); }
}
function cancelInstall() { if (setupPromise) { installer?.kill(); stop(); } }
module.exports = { status, install, speak, stream, stop, cancelInstall };
