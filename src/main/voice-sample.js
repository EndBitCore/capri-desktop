'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const sibling = require('./sibling');
const root = () => path.join(sibling.root(), 'voice', 'custom');
function ffmpeg() {
  try {
    const file = require('ffmpeg-static')?.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    if (file && fs.existsSync(file)) return file;
  } catch {}
  return 'ffmpeg';
}
function convert(args) {
  return new Promise((resolve, reject) => execFile(ffmpeg(), ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args],
    { windowsHide: true, timeout: 90000, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer' },
    (err, out, stderr) => err ? reject(Error(`Не удалось прочитать аудио: ${String(stderr?.length ? stderr : err.message).slice(0, 250)}`)) : resolve(out)));
}
function validate(source) {
  if (typeof source !== 'string' || !path.isAbsolute(source) || !/\.(mp3|wav|m4a|flac|ogg)$/i.test(source)) throw Error('Выберите MP3, WAV, M4A, FLAC или OGG.');
  const stat = fs.statSync(source);
  if (!stat.isFile() || stat.size < 32 || stat.size > 50 * 1024 * 1024) throw Error('Нужен аудиофайл размером до 50 МБ.');
}
async function importSample(source, transcribe) {
  validate(source);
  fs.mkdirSync(root(), { recursive: true });
  const dest = path.join(root(), `${randomUUID()}.wav`);
  try {
    await convert(['-y', '-i', source, '-t', '30', '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', dest]);
    const pcm = await convert(['-i', dest, '-f', 's16le', '-ac', '1', '-ar', '16000', 'pipe:1']);
    const seconds = pcm.length / 32000;
    if (seconds < 3) throw Error('В образце должно быть хотя бы 3 секунды речи.');
    let text = '';
    if (transcribe) {
      try { text = String(await transcribe(new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length))) || '').trim(); } catch {}
    }
    return { path: dest, name: path.basename(source), seconds: Math.round(seconds * 10) / 10, text: text.slice(0, 3000) };
  } catch (error) { try { fs.rmSync(dest); } catch {} throw error; }
}
function checkedPath(sample) {
  if (!sample?.path) throw Error('Сначала загрузите образец голоса.');
  const file = fs.realpathSync(sample.path);
  const base = fs.realpathSync(root());
  if (!file.toLowerCase().startsWith((base + path.sep).toLowerCase()) || path.extname(file).toLowerCase() !== '.wav') throw Error('Недопустимый образец голоса.');
  return file;
}
function reference(sample) {
  if (!sample) return null;
  if (!sample.text?.trim()) throw Error('Укажите текст, произнесённый в образце голоса.');
  return { audio: fs.readFileSync(checkedPath(sample)), text: sample.text.trim() };
}
module.exports = { root, validate, convert, importSample, checkedPath, reference };
