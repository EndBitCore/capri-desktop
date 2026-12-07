'use strict';

// Chromium may abort the original navigation when a page redirects itself.
module.exports = async function loadPage(wc, url) {
  let resolveFinished, rejectFinished;
  const finished = new Promise((resolve, reject) => { resolveFinished = resolve; rejectFinished = reject; });
  finished.catch(() => {});
  const loaded = () => resolveFinished();
  const failed = (_event, code, description, _url, mainFrame) => {
    if (mainFrame && code !== -3) rejectFinished(new Error(`Не удалось загрузить страницу: ${description}`));
  };
  wc.on('did-finish-load', loaded);
  wc.on('did-fail-load', failed);
  let timer;
  try {
    try { await wc.loadURL(url); }
    catch (error) {
      if (error.errno !== -3 && error.code !== 'ERR_ABORTED') throw error;
      await Promise.race([finished, new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Загрузка страницы прервалась. Повторите поиск.')), 15000);
      })]);
      const actual = new URL(wc.getURL()), expected = new URL(url);
      if (actual.protocol !== expected.protocol || actual.hostname !== expected.hostname) throw error;
    }
  } finally {
    clearTimeout(timer);
    wc.removeListener('did-finish-load', loaded);
    wc.removeListener('did-fail-load', failed);
  }
};
