'use strict';
const fetch = require('./network-fetch');

// Everything she needs that isn't in the app itself, downloaded by a button in her setup window (setupwin.js):
// the same files, from the same places, with the same checksums as her native sibling, into her own `models`
// folder (sibling.js: next to her by default, moved or picked elsewhere in her settings).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { execFile } = require('node:child_process');
const sibling = require('./sibling');

const SHERPA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download';
const HF = (repo, rev, file) => `https://huggingface.co/${repo}/resolve/${rev}/${file}`;

const root = () => sibling.root();

// group: what the window shows it under; check(): true when it's there; files: what to fetch and where it goes
//   unpack: 'zip' | 'tarbz2' (into `into`, its top folder `inside` renamed to the item's folder)
const SYS32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const ITEMS = [
  {
    // (v47) Microsoft's Visual C++ runtime: llama.cpp and sherpa-onnx can't start without it, and a clean Windows may
    // not have it. Microsoft's own installer (signed by it, checked), run with Windows' permission prompt.
    id: 'vcredist', group: 'system', required: true, windows: true,
    files: [{ url: 'https://aka.ms/vs/17/release/vc_redist.x64.exe', sha: null, size: 25e6, approx: true, to: 'system/vc_redist.x64.exe', run: ['/install', '/passive', '/norestart'], signer: 'Microsoft' }],
    check: () => process.platform === 'win32' && ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll'].every((f) => fs.existsSync(path.join(SYS32, f))),
  },
  {
    id: 'engine', group: 'brain', required: true,
    files: [{ url: 'https://github.com/ggml-org/llama.cpp/releases/download/b11669/llama-b11669-bin-win-vulkan-x64.zip', sha: '2c07574e7bde71321cb785282b20cc821e951132149eeceeea32ddebdbf0598e', size: 32182350, unpack: 'zip', to: 'brain/engine-b11669' }],
    check: () => Boolean(sibling.engine()),
  },
  {
    // (v47) llama.cpp for the processor alone: her brain on a PC whose graphics card (or its Vulkan driver) can't run it
    id: 'engine-cpu', group: 'brain', windows: true,
    files: [{ url: 'https://github.com/ggml-org/llama.cpp/releases/download/b11669/llama-b11669-bin-win-cpu-x64.zip', sha: '37b3efcf962847ca869745fd4ccf7f5e7e8dacfeff9fa3523b4ca8cdc66d632b', size: 19537886, unpack: 'zip', to: 'brain/cpu-engine-b11669' }],
    check: () => Boolean(sibling.cpuEngine?.()),
  },
  {
    id: 'gemma-e4b', group: 'brain', model: true, recommended: true,
    files: [
      { url: HF('ggml-org/gemma-4-E4B-it-GGUF', 'a69f018d7678a2b9f5e705f8903d6fb29b9b25dc', 'gemma-4-E4B-it-Q4_0.gguf'), sha: 'a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2', size: 4590807392, to: 'brain/models/gemma-4-E4B-it-Q4_0.gguf' },
      { url: HF('ggml-org/gemma-4-E4B-it-GGUF', 'a69f018d7678a2b9f5e705f8903d6fb29b9b25dc', 'mmproj-gemma-4-E4B-it-Q8_0.gguf'), sha: '197f49a93027f9843772bd24a6a9e0be2a32a788de5a3def330e9c585d86edd1', size: 559874816, to: 'brain/models/mmproj-gemma-4-E4B-it-Q8_0.gguf' },
    ],
  },
  // her ears (speech to text on this PC, sherpa-onnx): the same folders as her native sibling's
  {
    // GigaAM v3 Russian transducer, with punctuation and text normalization (MIT).
    id: 'ears-v3', group: 'ears', recommended: true, ears: 'gigaam3',
    files: [
      { url: 'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/resolve/a6039be7cee829a9044a69ac0ebaf1c191217c97/encoder.int8.onnx', sha: '369f35a71bf288d3b8e0391fabd8dba5f2314088d440bca474056b7b4b6e66bf', size: 224570820, to: 'ears/giga-am-v3-ru/encoder.int8.onnx' },
      { url: 'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/resolve/a6039be7cee829a9044a69ac0ebaf1c191217c97/decoder.onnx', sha: '38fc7475443ea2a26f63211ca350f73ac50fff824ab7a3876ee2bd610c53bbc4', size: 4600132, to: 'ears/giga-am-v3-ru/decoder.onnx' },
      { url: 'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/resolve/a6039be7cee829a9044a69ac0ebaf1c191217c97/joiner.onnx', sha: '602ff7017a93311aad34df1437c8d7f49911353c13d6eae7a6ee7b041339465c', size: 2712896, to: 'ears/giga-am-v3-ru/joiner.onnx' },
      { url: 'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/resolve/a6039be7cee829a9044a69ac0ebaf1c191217c97/tokens.txt', sha: null, size: 13354, to: 'ears/giga-am-v3-ru/tokens.txt' },
    ],
    check: () => ['encoder.int8.onnx', 'decoder.onnx', 'joiner.onnx', 'tokens.txt'].every((f) => fs.existsSync(path.join(root(), 'ears/giga-am-v3-ru', f))),
  },
];

// a file or an unpacked folder that's there already (a model file: the right size too)
function fileThere(f) {
  const dest = path.join(root(), f.to);
  if (f.unpack) return fs.existsSync(dest) && fs.readdirSync(dest).length > 0;
  try { return f.approx ? fs.statSync(dest).size > 0 : fs.statSync(dest).size === f.size; } catch { return false; }
}

const has = (item) => (item.check ? item.check() : item.files.every(fileThere));
const size = (item) => item.files.reduce((a, f) => a + (fileThere(f) ? 0 : f.size), 0);

let running = null; // { id, abort }
// every download, whoever started it (her setup at launch, her Settings, her ears' button, the old window), told to
// everyone who listens: her Settings show the same bar as the ticker over her head (v46: they used to show nothing)
let live = null; // { id, phase, done, total, pct, at }
const listeners = new Set();
/** fn({ id, phase: 'download'|'unpack'|'done'|'error'|'end', done, total, pct, error? }) for every download; returns its undo. */
function onProgress(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function tellAll(p) {
  live = p.phase === 'end' ? null : { ...p, at: Date.now() };
  for (const fn of listeners) { try { fn(p); } catch { /* a listener's own trouble */ } }
}
/** The download going on right now ({ id, phase, done, total, pct }), or null. */
const current = () => live;

function list() {
  return ITEMS.map((item) => ({
    id: item.id, group: item.group, required: Boolean(item.required), recommended: Boolean(item.recommended), model: Boolean(item.model), smart: Boolean(item.smart), ears: item.ears || null,
    installed: has(item), size: size(item), bytes: item.files.reduce((a, f) => a + f.size, 0), busy: running?.id === item.id,
    // a download cut off before (power, a stop) goes on from there: how much of it is already on the disk
    partial: item.files.reduce((a, f) => { try { return a + fs.statSync(`${path.join(root(), f.to)}${f.unpack ? `.${f.unpack === 'zip' ? 'zip' : 'tar.bz2'}` : ''}.part`).size; } catch { return a; } }, 0),
  }));
}

/** Is she missing something she can't work without (an engine and a brain model)? */
function missingEssentials() {
  const l = list();
  return !l.find((i) => i.id === 'engine').installed || !l.some((i) => i.model && i.installed);
}

function unzip(zip, into) {
  return new Promise((resolve, reject) => {
    execFile('tar', ['-xf', zip, '-C', into], { windowsHide: true, timeout: 600000 }, (err) => {
      if (!err) return resolve();
      execFile('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${into.replace(/'/g, "''")}' -Force`],
        { windowsHide: true, timeout: 600000 }, (err2) => (err2 ? reject(new Error('couldn’t unpack the download')) : resolve()));
    });
  });
}

function untarBz2(tarball, into) {
  return new Promise((resolve) => {
    execFile('tar', ['-xjf', tarball, '-C', into], { windowsHide: true, timeout: 900000 }, (err) => resolve(!err));
  }).then(async (ok) => {
    if (ok) return;
    // Windows 10's tar can't read bzip2: unpacked here instead
    const tar = require('tar');
    const bz2 = require('unbzip2-stream');
    fs.rmSync(into, { recursive: true, force: true });
    fs.mkdirSync(into, { recursive: true });
    await pipeline(fs.createReadStream(tarball), bz2(), tar.x({ cwd: into }));
  });
}

// an installer, checked to be signed by who it should be, then run elevated (Windows asks) and waited for
function runInstaller(file, f) {
  const q = (x) => `'${String(x).replace(/'/g, "''")}'`;
  const script = [
    `$s = Get-AuthenticodeSignature -LiteralPath ${q(file)}`,
    `if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch ${q(f.signer || 'Microsoft')}) { 'unsigned'; exit 3 }`,
    `$p = Start-Process -FilePath ${q(file)} -ArgumentList ${f.run.map(q).join(',')} -Verb RunAs -Wait -PassThru`,
    "'code=' + $p.ExitCode",
  ].join('; ');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout: 15 * 60e3 }, (err, out) => {
      if (/unsigned/.test(String(out))) return reject(new Error('the installer is not signed by Microsoft: not run'));
      if (err && !/code=/.test(String(out))) return reject(new Error('the installer did not run (permission refused?)'));
      resolve();
    });
  });
}

async function fetchAttempt(f, dest, signal, onBytes) {
  const part = `${dest}.part`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  // a download cut off before goes on from where it stopped
  let have = 0;
  try { have = fs.statSync(part).size; } catch { have = 0; }
  if (f.sha === null || (!f.approx && have >= f.size)) have = 0; // without a checksum (or past its size), from the start
  const request = new AbortController();
  const stop = () => request.abort(signal.reason);
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) stop();
  const timer = setTimeout(() => request.abort(new Error('Сервер загрузки не отвечает')), 25000);
  let res;
  try {
    res = await fetch(f.url, { signal: request.signal, redirect: 'follow', headers: { Accept: 'application/octet-stream', ...(have ? { range: `bytes=${have}-` } : {}) } });
  } catch (err) {
    signal.removeEventListener('abort', stop);
    throw err;
  } finally { clearTimeout(timer); }
  try {
  if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
  if (res.status === 206) {
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('content-range') || '');
    if (!range || Number(range[1]) !== have || (!f.approx && Number(range[3]) !== f.size)) {
      await res.body.cancel();
      fs.rmSync(part, { force: true });
      throw new Error('Сервер вернул неверный диапазон файла');
    }
  } else have = 0;
  const hash = crypto.createHash('sha256');
  if (have && f.sha) {
    await pipeline(fs.createReadStream(part, { end: have - 1 }), async function* (src) { for await (const c of src) hash.update(c); });
  }
  onBytes(have);
  const source = Readable.fromWeb(res.body);
  source.on('data', (chunk) => {
    hash.update(chunk);
    onBytes(chunk.length);
  });
  await pipeline(source, fs.createWriteStream(part, { flags: have ? 'a' : 'w' }));
  if (f.sha && hash.digest('hex') !== f.sha) {
    fs.rmSync(part, { force: true });
    throw new Error('Контрольная сумма файла не совпала. Установка остановлена.');
  }
  fs.renameSync(part, dest);
  } finally { signal.removeEventListener('abort', stop); }
}

async function fetchFile(f, dest, signal, onBytes) {
  let error;
  let counted = 0;
  for (const url of [f.url, ...(f.mirrors || [])]) {
    if (counted) onBytes(-counted);
    counted = 0;
    signal.throwIfAborted();
    try {
      await fetchAttempt({ ...f, url }, dest, signal, n => { counted += n; onBytes(n); });
      return;
    } catch (err) {
      signal.throwIfAborted();
      error = err;
    }
  }
  throw new Error(`Не удалось скачать компонент: ${error.message}`);
}

/** Downloads (and unpacks) one item. onProgress({ id, phase: 'download'|'unpack', done, total }). */
async function install(id, onProgress) {
  const item = ITEMS.find((i) => i.id === id);
  if (!item) throw new Error('unknown download');
  if (running) throw new Error('another download is running');
  if (process.platform !== 'win32' && (item.windows || /engine|hd/.test(id))) throw new Error('this one is for Windows');
  const abort = new AbortController();
  running = { id, abort };
  const total = size(item);
  let done = 0;
  let last = 0;
  const tell = (phase) => {
    const p = { id, phase, done, total, pct: total ? Math.min(100, Math.floor((done / total) * 100)) : 0 };
    tellAll(p);
    onProgress?.(p);
  };
  tell('download');
  try {
    fs.mkdirSync(root(), { recursive: true });
    const free = fs.statfsSync?.(root());
    if (free && free.bavail * free.bsize < total * 1.6 + (200 << 20)) throw new Error('not enough free disk space');
    for (const f of item.files) {
      if (fileThere(f) && (!item.check || item.check())) continue;
      const dest = path.join(root(), f.to);
      const archive = f.unpack ? `${dest}.${f.unpack === 'zip' ? 'zip' : 'tar.bz2'}` : dest;
      await fetchFile(f, archive, abort.signal, (n) => {
        done += n;
        const now = Date.now();
        if (now - last > 250) { last = now; tell('download'); }
      });
      if (f.run) {
        // an installer (the Visual C++ runtime): run once it's here, with Windows' permission prompt, then removed
        tell('unpack');
        await runInstaller(archive, f);
        fs.rmSync(archive, { force: true });
        if (item.check && !item.check()) throw new Error('the installer did not finish (permission refused?)');
        continue;
      }
      if (!f.unpack) continue;
      tell('unpack');
      const staging = `${dest}.new`;
      fs.rmSync(staging, { recursive: true, force: true });
      fs.mkdirSync(staging, { recursive: true });
      if (f.unpack === 'zip') await unzip(archive, staging);
      else await untarBz2(archive, staging);
      const unpacked = f.inside ? path.join(staging, f.inside) : staging;
      if (!fs.existsSync(unpacked)) throw new Error('the download is missing files');
      fs.rmSync(dest, { recursive: true, force: true });
      fs.renameSync(unpacked, dest);
      fs.rmSync(staging, { recursive: true, force: true });
      fs.rmSync(archive, { force: true });
    }
    if (!has(item)) throw new Error('После установки не найдены необходимые файлы компонента');
    done = total;
    tell('done');
    return list();
  } catch (err) {
    tellAll({ id, phase: 'error', done, total, pct: 0, error: err.name === 'AbortError' || /abort/i.test(err.message) ? 'stopped' : err.message });
    throw err;
  } finally {
    running = null;
    tellAll({ id, phase: 'end', done, total, pct: 0 });
  }
}

function cancel() {
  running?.abort.abort();
}

/** What she needs and doesn't have yet, in order: the engine, one brain (Gemma 4 E4B), her ears (GigaAM v3). */
function essentials(lang) {
  const l = list();
  const need = [];
  if (process.platform === 'win32' && !l.find((i) => i.id === 'vcredist').installed) need.push('vcredist');
  if (!l.find((i) => i.id === 'engine').installed) need.push('engine');
  if (!l.some((i) => i.model && i.installed)) need.push('gemma-e4b');
  // GigaAM v3 is the Russian model, with punctuation and text normalization.
  if (require('./ears').suggest(lang) && !l.find((i) => i.id === 'ears-v3')?.installed) need.push('ears-v3');
  return process.platform === 'win32' ? need : need.filter((id) => id !== 'engine' && id !== 'vcredist');
}

/** An extra she doesn't use, deleted to free the disk (never the engine, never what's in use). */
function remove(id, inUse = []) {
  const item = ITEMS.find((i) => i.id === id);
  if (!item || item.required) throw new Error('this one stays');
  if (inUse.includes(id)) throw new Error('she is using this one: pick another first');
  if (running?.id === id) throw new Error('it is downloading');
  for (const f of item.files) {
    const dest = path.join(root(), f.to);
    if (!dest.startsWith(root())) continue; // never outside her folder
    fs.rmSync(dest, { recursive: true, force: true });
    fs.rmSync(`${dest}.part`, { force: true });
  }
  return list();
}

module.exports = { ITEMS, list, install, cancel, missingEssentials, essentials, remove, onProgress, current, busy: () => running?.id || null };
