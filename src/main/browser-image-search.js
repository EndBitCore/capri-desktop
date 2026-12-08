'use strict';

const { setTimeout: delay } = require('node:timers/promises');
const { multipart } = require('./imagesearch');

function resultPage(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || !/(^|\.)google\.com$/i.test(url.hostname)) return null;
  if (url.pathname.startsWith('/sorry/')) return { blocked: true, url: url.href };
  if (url.pathname === '/search' && (url.searchParams.get('udm') === '26' || url.hostname === 'lens.google.com')) return { url: url.href };
  return null;
}

function readResults() {
  const sources = [], images = [], seen = new Set();
  const visible = element => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0;
  const descriptionNode = [...document.querySelectorAll('[data-attrid="description"], [data-attrid="kc:/description"]')].find(visible);
  const titleNode = [...document.querySelectorAll('[data-attrid="title"], [data-attrid="kc:/title"]')].find(visible);
  const description = descriptionNode ? {
    title: (titleNode?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    text: (descriptionNode.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1600),
  } : null;
  const root = document.querySelector('main, [role="main"], #search') || document.body;
  for (const link of root?.querySelectorAll('a[href]') || []) {
    if (sources.length >= 5) break;
    try {
      let url = new URL(link.href);
      if (/(^|\.)google\.com$/.test(url.hostname)) url = new URL(url.searchParams.get('imgrefurl') || url.searchParams.get('url') || url.searchParams.get('q') || '');
      if (!/^https?:$/.test(url.protocol) || url.username || url.password || /(^|\.)(?:google\.com|googleusercontent\.com|gstatic\.com)$/.test(url.hostname) || seen.has(url.href)) continue;
      const image = link.querySelector('img');
      const title = (link.innerText || image?.alt || '').replace(/\s+/g, ' ').trim().slice(0, 180);
      if (!title || /privacy|terms|sign in|конфиденциальност|условия|войти/i.test(title)) continue;
      seen.add(url.href);
      const card = link.closest('[data-hveid], article, [role="listitem"]') || link.parentElement;
      const snippet = (card?.innerText || '').replace(/\s+/g, ' ').trim().replace(title, '').trim().slice(0, 420);
      sources.push({ title, url: url.href, ...(snippet ? { snippet } : {}) });
      const thumb = image?.currentSrc || image?.src || '';
      if (image?.naturalWidth >= 160 && image?.naturalHeight >= 100 && /^(?:data:image\/(?:png|jpeg|webp);base64,|https:\/\/)/i.test(thumb)) images.push({ title, url: url.href, image: thumb });
    } catch { /* Internal controls are not image matches. */ }
  }
  return { text: (root?.innerText || '').slice(0, 2800), sources, images, description };
}

async function uploadImage(wc, jpeg, signal) {
  signal.throwIfAborted();
  const upload = multipart({}, { name: 'encoded_image', data: jpeg });
  const target = 'https://lens.google.com/v3/upload?ep=cntpubb&hl=ru&re=df&st=' + Date.now();
  const navigated = new Promise((resolve, reject) => {
    const cleanup = () => {
      wc.removeListener('did-navigate', changed);
      wc.removeListener('did-navigate-in-page', inPage);
      wc.removeListener('did-fail-load', failed);
      signal.removeEventListener('abort', abort);
    };
    const finish = (error, value) => { cleanup(); error ? reject(error) : resolve(value); };
    const changed = (event, url) => { const result = resultPage(url || event.url); if (result) finish(null, result); };
    const inPage = (event, url, main) => { if (main ?? event.isMainFrame) changed(event, url); };
    const failed = (_event, code, message, _url, main) => { if (main && code !== -3) finish(new Error(message)); };
    const abort = () => finish(signal.reason);
    wc.on('did-navigate', changed);
    wc.on('did-navigate-in-page', inPage);
    wc.on('did-fail-load', failed);
    signal.addEventListener('abort', abort, { once: true });
    wc.loadURL(target, { postData: [{ type: 'rawData', bytes: upload.body }], extraHeaders: `Content-Type: ${upload.type}` })
      .catch(error => { if (error.errno !== -3 && error.code !== 'ERR_ABORTED') finish(error); });
  });
  return navigated;
}

async function searchImage(wc, jpeg, signal) {
  const navigation = await uploadImage(wc, jpeg, signal);
  if (navigation.blocked) return { ...navigation, text: '', sources: [], images: [] };
  let page = { text: '', sources: [], images: [] };
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt) await delay(150, undefined, { signal });
    signal.throwIfAborted();
    const current = resultPage(wc.getURL());
    if (current?.blocked) return { ...current, ...page };
    if (!current) continue;
    page = await wc.executeJavaScript(`(${readResults.toString()})()`);
    if (/unusual traffic|подозрительн.{0,30}трафик|captcha/i.test(page.text)) return { ...current, ...page, blocked: true };
    if (page.description?.text || attempt >= 5 && page.sources.length) return { ...current, ...page };
  }
  return { ...navigation, ...page };
}

module.exports = { searchImage, uploadImage };
