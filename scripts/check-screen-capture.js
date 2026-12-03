'use strict';
const { app, desktopCapturer, screen } = require('electron');
const assert = require('node:assert/strict');
app.whenReady().then(async () => {
  const display = screen.getPrimaryDisplay();
  for (let attempt = 0; attempt < 2; attempt++) {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1024, height: 768 } });
    const source = sources.find(item => item.display_id === String(display.id)) || sources[0];
    assert.ok(source && !source.thumbnail.isEmpty(), 'Screen capture returned no image');
  }
  console.log('Screen capture passed: two fresh nonempty frames.');
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
