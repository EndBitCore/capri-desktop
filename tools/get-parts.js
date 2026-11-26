'use strict';
// Fetches what npm skipped (--ignore-scripts): Electron and ffmpeg. Several sources in turn, a download that stalls
// is dropped after 20 s of silence, progress is printed, both run at once, and it ALWAYS exits 0 (her start must not
// hang on a download). Usage: node tools/get-parts.js <app folder>
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const http = require('node:http');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const HERE = path.resolve(process.argv[2] || '.');
const NM = path.join(HERE, 'node_modules');
const STALL = 20000;
const arch = process.arch === 'ia32' ? 'ia32' : process.arch === 'arm64' ? 'arm64' : 'x64';
const log = (s) => console.log(s);

function get(url, file, label, hops = 0) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { headers: { 'User-Agent': 'capri-installer' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 6) {
        res.resume();
        return resolve(get(new URL(res.headers.location, url).href, file, label, hops + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      const total = Number(res.headers['content-length']) || 0;
      let got = 0, shown = 0;
      const out = fs.createWriteStream(file);
      res.on('data', (c) => {
        got += c.length;
        if (got - shown > 8 * 1024 * 1024 || (total && got === total)) {
          shown = got;
          log(`  ${label}: ${(got / 1048576).toFixed(0)}${total ? ` из ${(total / 1048576).toFixed(0)}` : ''} МБ`);
        }
      });
      res.pipe(out);
      out.on('finish', () => (total && got < total ? reject(new Error('cut off')) : resolve()));
      res.on('error', reject);
      out.on('error', reject);
    });
    req.setTimeout(STALL, () => req.destroy(new Error('no data for 20 s')));
    req.on('error', reject);
  });
}

async function firstOf(urls, file, label) {
  for (const url of urls) {
    try {
      log(`${label}: ${new URL(url).host}`);
      await get(url, file, label);
      return true;
    } catch (err) {
      log(`  не вышло (${err.message}), следующий источник`);
      try { fs.rmSync(file, { force: true }); } catch { /* gone */ }
    }
  }
  return false;
}

async function electron() {
  const dir = path.join(NM, 'electron');
  const exe = process.platform === 'win32' ? 'electron.exe' : 'electron';
  if (!fs.existsSync(path.join(dir, 'package.json'))) return;
  if (fs.existsSync(path.join(dir, 'dist', exe))) return;
  const ver = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;
  const plat = process.platform;
  const name = `electron-v${ver}-${plat}-${arch}.zip`;
  const zip = path.join(HERE, name);
  const ok = await firstOf([
    `https://npmmirror.com/mirrors/electron/${ver}/${name}`,
    `https://registry.npmmirror.com/-/binary/electron/${ver}/${name}`,
    `https://github.com/electron/electron/releases/download/v${ver}/${name}`,
  ], zip, 'Electron');
  if (!ok) return log('Electron не скачался ни из одного источника.');
  log('Распаковываю Electron...');
  fs.rmSync(path.join(dir, 'dist'), { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
  let r = spawnSync('tar', ['-xf', zip, '-C', path.join(dir, 'dist')], { stdio: 'ignore', windowsHide: true });
  if (r.status !== 0 && process.platform === 'win32') {
    r = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${path.join(dir, 'dist')}' -Force`], { stdio: 'ignore', windowsHide: true });
  }
  if (r.status !== 0 && process.platform !== 'win32') r = spawnSync('unzip', ['-oq', zip, '-d', path.join(dir, 'dist')], { stdio: 'ignore' });
  fs.rmSync(zip, { force: true });
  if (fs.existsSync(path.join(dir, 'dist', exe))) fs.writeFileSync(path.join(dir, 'path.txt'), exe);
  else log('Electron скачан, но не распаковался.');
}

async function ffmpeg() {
  const dir = path.join(NM, 'ffmpeg-static');
  const exe = path.join(dir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  if (!fs.existsSync(path.join(dir, 'package.json')) || fs.existsSync(exe)) return;
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const tag = meta['ffmpeg-static']?.['binary-release-tag'] || 'b6.0';
  const gz = `ffmpeg-${process.platform}-${arch}.gz`;
  const tmp = path.join(HERE, gz);
  const ok = await firstOf([
    `https://npmmirror.com/mirrors/ffmpeg-static/${tag}/${gz}`,
    `https://registry.npmmirror.com/-/binary/ffmpeg-static/${tag}/${gz}`,
    `https://github.com/eugeneware/ffmpeg-static/releases/download/${tag}/${gz}`,
  ], tmp, 'ffmpeg');
  if (!ok) return log('ffmpeg не скачался: она запустится и без него (он нужен для картинок и звука).');
  fs.writeFileSync(exe, zlib.gunzipSync(fs.readFileSync(tmp)));
  fs.chmodSync(exe, 0o755);
  fs.rmSync(tmp, { force: true });
}

(async () => {
  await Promise.allSettled([electron(), ffmpeg()].map((p) => p.catch((e) => log(`  ошибка: ${e.message}`))));
  process.exit(0);
})();
