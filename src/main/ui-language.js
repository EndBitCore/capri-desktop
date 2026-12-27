'use strict';
const { app } = require('electron');
const { LANGS } = require('./labels');

// 'auto' -> the first system language Capri speaks, English otherwise.
function resolveLang(setting) {
  if (LANGS.includes(setting)) return setting;
  const preferred = [...app.getPreferredSystemLanguages(), app.getSystemLocale(), app.getLocale()];
  for (const tag of preferred) {
    const base = String(tag || '').toLowerCase().split(/[-_]/)[0];
    if (LANGS.includes(base)) return base;
  }
  return 'en';
}

function uiLanguage() {
  return resolveLang(require('./config').load().lang);
}

module.exports = { resolveLang, uiLanguage };
