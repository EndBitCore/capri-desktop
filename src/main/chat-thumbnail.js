'use strict';

const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');

function chatThumbnail(nativeImage, ffmpegPath) {
  const cache = new Map();
  let queue = Promise.resolve();
  return async function thumbnail(info) {
    if (!info || info.dir || !['image', 'video'].includes(info.kind)) return '';
    const stat = await fs.stat(info.path).catch(() => null);
    if (!stat?.isFile()) return '';
    if (info.kind === 'image' && stat.size > 25 * 1024 * 1024) return '';
    if (info.kind === 'video' && !/^(?:mp4|mov|mkv|avi|webm|m4v|wmv)$/i.test(info.ext)) return '';
    const key = JSON.stringify([info.path, stat.mtimeMs, stat.size]);
    if (cache.has(key)) return cache.get(key);
    const job = queue.then(async () => {
      if (info.kind === 'image') {
        const image = nativeImage.createFromPath(info.path);
        if (image.isEmpty()) return '';
        const {width, height} = image.getSize();
        const ratio = Math.min(1, 192 / width, 144 / height);
        return image.resize({width:Math.max(1, Math.round(width * ratio)), quality:'good'}).toDataURL();
      }
      const thumbnail = await nativeImage.createThumbnailFromPath(info.path, {width:192, height:108})
        .catch(() => null);
      if (thumbnail && !thumbnail.isEmpty()) return thumbnail.toDataURL();
      const frame = await new Promise(resolve => {
        execFile(ffmpegPath(), ['-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe',
          '-i', info.path, '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=192:108:force_original_aspect_ratio=decrease',
          '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'],
        {encoding:'buffer', timeout:6000, windowsHide:true, maxBuffer:256 * 1024},
        (error, stdout) => resolve(error ? null : stdout));
      });
      return frame?.length ? 'data:image/jpeg;base64,' + frame.toString('base64') : '';
    }).catch(() => '');
    queue = job.then(() => {});
    cache.set(key, job);
    if (cache.size > 32) cache.delete(cache.keys().next().value);
    return job;
  };
}

module.exports = { chatThumbnail };
