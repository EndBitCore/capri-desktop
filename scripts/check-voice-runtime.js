'use strict';
// One short synthesis using existing voice settings; never prints credentials or changes config.
const { app, safeStorage, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setName('capri-desktop');
app.setPath('userData', path.dirname(path.resolve(process.argv[2])));
app.whenReady().then(async () => {
  try {
    const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    let key = cfg.voiceKeys?.fish || '';
    if (key.startsWith('enc:')) key = safeStorage.decryptString(Buffer.from(key.slice(4), 'base64'));
    let bytes = 0;
    await require('../src/main/voice-engine').stream({ cfg, key, text: 'Проверка голоса.', lang: 'ru', feel: 'calm', signal: AbortSignal.timeout(45000) }, pcm => { bytes += pcm.length; });
    console.log(JSON.stringify({voiceService:'ok',pcmBytes:bytes,seconds:bytes/2/24000}));
    app.quit();
  } catch (err) {
    console.error(JSON.stringify({voiceService:'failed',error:String(err.message).slice(0,400)}));
    app.exit(1);
  }
});
