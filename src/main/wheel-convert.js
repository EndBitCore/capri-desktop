'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { ffmpegPath } = require('./inspect');
const runFile = promisify(execFile);

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'tif', 'tiff', 'heic', 'heif', 'avif', 'jfif'];
const FORMATS = ['png', 'webp', 'jpg', 'avif', 'pdf', 'zip'];

async function reserveOutput(directory, stem, extension) {
  for (let index = 0; ; index++) {
    const name = `${stem}${index ? ` (${index})` : ''}.${extension}`;
    const output = path.join(directory, name);
    try { const handle = await fs.open(output, 'wx'); await handle.close(); return output; }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
}

function jpegSize(data) {
  if (data[0] !== 0xff || data[1] !== 0xd8) throw Error('ffmpeg did not produce a JPEG image');
  for (let i = 2; i + 9 < data.length;) {
    if (data[i++] !== 0xff) continue;
    let marker = data[i++]; while (marker === 0xff) marker = data[i++];
    if ([0xd8, 0xd9, 0x01].includes(marker) || marker >= 0xd0 && marker <= 0xd7) continue;
    const length = data.readUInt16BE(i);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) return { height: data.readUInt16BE(i + 3), width: data.readUInt16BE(i + 5) };
    i += length;
  }
  throw Error('Could not read JPEG dimensions');
}

function pdfFromJpeg(jpeg) {
  const { width, height } = jpegSize(jpeg), objects = [];
  objects.push(Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'));
  objects.push(Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  objects.push(Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  objects.push(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, Buffer.from('\nendstream')]));
  const content = Buffer.from(`q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ`);
  objects.push(Buffer.concat([Buffer.from(`<< /Length ${content.length} >>\nstream\n`), content, Buffer.from('\nendstream')]));
  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')], offsets = [0]; let length = chunks[0].length;
  for (let i = 0; i < objects.length; i++) { offsets.push(length); const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), objects[i], Buffer.from('\nendobj\n')]); chunks.push(chunk); length += chunk.length; }
  const xref = length; let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) table += `${String(offset).padStart(10, '0')} 00000 n \n`;
  chunks.push(Buffer.from(`${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return Buffer.concat(chunks);
}

async function convertOne(file, format, destination) {
  const stem = path.basename(file, path.extname(file)) || 'image';
  if (format === 'pdf') {
    const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'capri-convert-'));
    const tmp = path.join(scratch, 'page.jpg');
    let output;
    try {
      await runFile(ffmpegPath(), ['-nostdin', '-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-q:v', '2', '-y', tmp], { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
      output = await reserveOutput(destination, stem, 'pdf');
      await fs.writeFile(output, pdfFromJpeg(await fs.readFile(tmp)));
      return output;
    } catch (error) { if (output) await fs.rm(output, { force: true }); throw error; }
    finally { await fs.rm(scratch, { recursive: true, force: true }); }
  }
  const output = await reserveOutput(destination, stem, format);
  try {
    const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-i', file, '-frames:v', '1'];
    if (format === 'jpg') args.push('-q:v', '2');
    args.push('-y', output);
    await runFile(ffmpegPath(), args, { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
    return output;
  } catch (error) { await fs.rm(output, { force: true }); throw error; }
}

async function convert(files, format, destination) {
  if (!Array.isArray(files) || !files.length) throw Error('Choose at least one image.');
  format = String(format || '').toLowerCase();
  if (!FORMATS.includes(format)) throw Error('Unsupported output format.');
  destination = path.resolve(destination);
  if (format === 'zip') {
    const archive = require('./archive-tools');
    const scratch = await fs.mkdtemp(path.join(path.dirname(destination), '.capri-archive-'));
    try {
      const { path: packed } = await archive.create(files, path.join(scratch, 'archive.zip'), 'zip');
      await fs.copyFile(packed, destination, constants.COPYFILE_EXCL);
      return { written: [destination], failed: [] };
    } finally {
      await fs.rm(scratch, { recursive: true, force: true });
    }
  }
  if (!(await fs.stat(destination)).isDirectory()) throw Error('Destination must be a directory.');
  const written = [], failed = [];
  for (const file of files) {
    try { written.push(await convertOne(path.resolve(file), format, destination)); }
    catch (error) { failed.push({ file, error: String(error.message || error) }); }
  }
  return { written, failed };
}

module.exports = { convert, IMAGE_EXTENSIONS, FORMATS };
