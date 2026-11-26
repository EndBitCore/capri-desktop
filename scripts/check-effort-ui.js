'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '../src/renderer');
  const fixture = path.join(root, '.effort-ui-check.html');
  let win;
  try {
    fs.writeFileSync(fixture, fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''));
    win = new BrowserWindow({ width: 480, height: 550, show: false, webPreferences: { offscreen: true } });
    await win.loadFile(fixture);
    const results = await win.webContents.executeJavaScript(`
      document.getElementById('panel').hidden = false;
      document.getElementById('panel').classList.add('is-chat');
      document.querySelector('.panel__chat').hidden = false;
      [340, 230].map(width => {
        const panel = document.getElementById('panel');
        panel.classList.toggle('is-mini', width === 230);
        panel.style.width = width + 'px';
        const form = document.querySelector('.panel__chat');
        const effort = document.querySelector('.panel__effort');
        return { width, overflow: form.scrollWidth - form.clientWidth, effort: getComputedStyle(effort).display, label: effort.querySelector('.panel__effort-value').textContent };
      });
    `);
    if (results.some(r => r.overflow > 2 || r.effort === 'none' || r.label !== 'Базовый')) throw Error(JSON.stringify(results));
    console.log('EFFORT UI PASS', JSON.stringify(results));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
  finally { if (fs.existsSync(fixture)) fs.unlinkSync(fixture); win?.destroy(); }
});
