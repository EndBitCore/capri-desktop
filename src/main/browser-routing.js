'use strict';

const config = require('./config');
const { app, shell } = require('electron');

const enabled = () => config.load().browserOnlySearch === true;

// Opening the browser preserves its current session. Explicit links still use open().
async function launch() {
  if (enabled()) {
    require('./browser-window').open();
    return;
  }
  await shell.openExternal('https://duckduckgo.com/');
}

async function open(value, options = {}) {
  options.signal?.throwIfAborted();
  const url = new URL(String(value));
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error('Поддерживаются только веб-ссылки HTTP и HTTPS.');
  if (enabled()) return require('./browser-window').navigate(url.href, options);
  await shell.openExternal(url.href);
  return url.href;
}

function register() {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) open(url).catch(() => {});
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (/^(?:capri:|file:)/i.test(contents.getURL()) && /^https?:\/\//i.test(url)) {
        event.preventDefault();
        open(url).catch(() => {});
      }
    });
  });
}

module.exports = { enabled, launch, open, register };
