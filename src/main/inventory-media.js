'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

module.exports = function inventoryMedia(file, request) {
  if (!file) return new Response(null, {status:404});
  let size;
  try { size = fs.statSync(file).size; } catch { return new Response(null, {status:404}); }
  const range = request.headers.get('range');
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  const invalid = () => new Response(null, {status:416,headers:{'Content-Range':`bytes */${size}`}});
  if (!size || (range && (!match || (!match[1] && !match[2])))) return invalid();
  const start = match?.[1] ? Number(match[1]) : match?.[2] ? Math.max(0,size-Number(match[2])) : 0;
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]),size-1) : size-1;
  if (start>=size || end<start) return invalid();
  const type = {mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime',mkv:'video/x-matroska',avi:'video/x-msvideo',wmv:'video/x-ms-wmv'}[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream';
  const headers = {'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':String(end-start+1)};
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  return new Response(Readable.toWeb(fs.createReadStream(file,{start,end})),{status:range?206:200,headers});
};
