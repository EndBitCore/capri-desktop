'use strict';

const http = require('node:http');
const { randomUUID } = require('node:crypto');

async function open(jpeg, { signal } = {}) {
  signal?.throwIfAborted();
  const token = '/' + randomUUID();
  const base64 = Buffer.from(jpeg).toString('base64');
  const server = http.createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== token) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    response.end(`<!doctype html><meta charset="utf-8"><title>Поиск по изображению</title><p>Открываю поиск по изображению…</p><script>
      const bytes=Uint8Array.from(atob('${base64}'), c=>c.charCodeAt(0));
      const data=new DataTransfer(), form=document.createElement('form'), input=document.createElement('input');
      data.items.add(new File([bytes],'selection.jpg',{type:'image/jpeg'}));
      input.type='file';input.name='encoded_image';input.files=data.files;
      form.method='POST';form.enctype='multipart/form-data';form.action='https://lens.google.com/v3/upload?ep=cntpubb&hl=ru';
      form.append(input);document.body.append(form);form.submit();
    </script>`);
    response.once('finish', cleanup);
  });
  let timer;
  const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', cleanup); server.close(); };
  signal?.addEventListener('abort', cleanup, { once: true });
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    signal?.throwIfAborted();
    timer = setTimeout(cleanup, 30000); timer.unref?.();
    await require('./browser-routing').open(`http://127.0.0.1:${server.address().port}${token}`, { signal });
    signal?.removeEventListener('abort', cleanup);
    return { external: true, sources: [], images: [], text: 'Поиск по снимку открыт в браузере Windows по умолчанию.' };
  } catch (error) { cleanup(); throw error; }
}

module.exports = { open };
