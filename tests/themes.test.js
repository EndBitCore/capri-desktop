'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');
const { pathToFileURL } = require('node:url');

const themes = require('../src/main/themes');
const { settingRules, acceptsSetting } = require('../src/main/settings-contract');

test('main theme registry exposes capri as default and supports nightcity', () => {
  assert.equal(themes.DEFAULT_THEME, 'capri');
  assert.deepEqual(themes.THEME_IDS, ['capri', 'nightcity']);
  assert.equal(themes.resolveTheme(undefined), 'capri');
  assert.equal(themes.resolveTheme('unknown-theme'), 'capri');
  assert.equal(themes.resolveTheme('capri'), 'capri');
  assert.equal(themes.resolveTheme('nightcity'), 'nightcity');
  assert.equal(themes.themeBg('capri'), '#0E0916');
  assert.match(themes.themeBg('nightcity'), /^#[0-9a-fA-F]{6}$/);
});

test('settings contract accepts every registered theme', () => {
  const rules = settingRules();
  assert.deepEqual(rules.theme, themes.THEME_IDS);
  assert.equal(acceptsSetting('theme', 'capri'), true);
  assert.equal(acceptsSetting('theme', 'nightcity'), true);
  assert.equal(acceptsSetting('theme', 'invalid'), false);
});

test('renderer themes.mjs matches main registry and applies data-theme', async () => {
  const modUrl = pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'js', 'themes.mjs')).href;
  const rendererThemes = await import(modUrl);
  assert.equal(rendererThemes.DEFAULT_THEME, themes.DEFAULT_THEME);
  assert.deepEqual(rendererThemes.THEME_IDS, themes.THEME_IDS);
  assert.equal(rendererThemes.themeOptions('ru').length, themes.THEME_IDS.length);
  assert.equal(rendererThemes.themeOptions('en').length, themes.THEME_IDS.length);

  const prevDoc = globalThis.document;
  try {
    const fakeDoc = { documentElement: { dataset: {} } };
    globalThis.document = fakeDoc;
    assert.equal(rendererThemes.applyTheme(undefined), 'capri');
    assert.equal(fakeDoc.documentElement.dataset.theme, 'capri');
    assert.equal(rendererThemes.applyTheme('nightcity'), 'nightcity');
    assert.equal(fakeDoc.documentElement.dataset.theme, 'nightcity');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('config defaults to capri, migrates legacy configs once, and keeps explicit nightcity choice', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-theme-cfg-'));
  const prevLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') {
      return {
        app: {
          getPath: () => temp,
          getVersion: () => '0.0.0-test',
        },
        safeStorage: { isEncryptionAvailable: () => false },
      };
    }
    return prevLoad.call(this, request, parent, isMain);
  };

  try {
    delete require.cache[require.resolve('../src/main/config')];
    const config = require('../src/main/config');

    // Fresh config defaults to capri
    const fresh = config.load(true);
    assert.equal(fresh.theme, 'capri');
    assert.equal(fresh.uiThemeV1, true);

    // Legacy config without uiThemeV1 migrates to capri
    fs.writeFileSync(
      path.join(temp, 'config.json'),
      JSON.stringify({ lang: 'ru', theme: 'nightcity' }),
      'utf8',
    );
    const migrated = config.load(true);
    assert.equal(migrated.theme, 'capri');
    assert.equal(migrated.uiThemeV1, true);

    // Explicit choice of nightcity after migration persists
    config.save({ theme: 'nightcity', uiThemeV1: true });
    const savedNight = config.load(true);
    assert.equal(savedNight.theme, 'nightcity');
    assert.equal(savedNight.uiThemeV1, true);
  } finally {
    Module._load = prevLoad;
    delete require.cache[require.resolve('../src/main/config')];
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
