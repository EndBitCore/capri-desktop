'use strict';
// Render the real Web Audio graph without playing through the user's speakers.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const profile = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'capri-audio-profile-'));
app.setPath('userData', profile);
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'capri-interface-audio-'));
  const fixture = path.join(dir, 'fixture.html');
  await fs.writeFile(fixture, '<!doctype html><title>Capri audio validation</title>');
  const win = new BrowserWindow({ show: false, webPreferences: { autoplayPolicy: 'no-user-gesture-required' } });
  await win.loadFile(fixture);
  const moduleUrl = pathToFileURL(path.resolve(__dirname, '../src/renderer/js/sound-palette.mjs')).href;
  const result = await win.webContents.executeJavaScript(`(async () => {
    const { InterfaceAudio, PALETTE } = await import(${JSON.stringify(moduleUrl)});
    const report = [], preview = [];
    for (const cue of Object.keys(PALETTE)) {
      const ctx = new OfflineAudioContext(1, cue === 'purr' ? 96000 : 48000, 48000);
      const audio = new InterfaceAudio({ contextFactory: () => ctx });
      audio.configure({ volume: 1 });
      audio.play(cue);
      const data = (await ctx.startRendering()).getChannelData(0);
      let peak = 0, jump = 0, sum = 0, tail = 0;
      for (let i = 0; i < data.length; i++) {
        peak = Math.max(peak, Math.abs(data[i]));
        jump = Math.max(jump, Math.abs(data[i] - (data[i-1] || 0)));
        sum += data[i] * data[i];
        if (i > data.length - 1000) tail = Math.max(tail, Math.abs(data[i]));
      }
      report.push({ cue, peak, jump, rms: Math.sqrt(sum / data.length), tail, active: audio.active.size });
      preview.push(...data.filter((_, i) => i % 2 === 0));
    }
    return { report, preview };
  })()`);
  for (const row of result.report) {
    assert.ok(row.peak > .001 && row.peak < .35, `${row.cue}: unexpected peak ${row.peak}`);
    assert.ok(row.jump < .02, `${row.cue}: abrupt waveform jump ${row.jump}`);
    assert.ok(row.tail < .00001, `${row.cue}: truncated tail ${row.tail}`);
    assert.equal(row.active, 0, `${row.cue}: nodes not released`);
  }
  const peak = cue => result.report.find(row => row.cue === cue).peak;
  assert.ok(peak('click') > .1 && peak('timer-step') < peak('click') / 3);
  const wav = Buffer.alloc(44 + result.preview.length * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  result.preview.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  await fs.writeFile(path.join(dir, 'palette-review.wav'), wav);
  const second = new BrowserWindow({ show: false });
  await win.webContents.executeJavaScript(`(async () => { window.bus = (await import(${JSON.stringify(moduleUrl)})).interfaceAudio; bus.configure({ muted: true, volume: .23 }); })()`);
  await second.loadFile(fixture);
  await second.webContents.executeJavaScript(`(async () => { window.bus = (await import(${JSON.stringify(moduleUrl)})).interfaceAudio; })()`);
  assert.deepEqual(await second.webContents.executeJavaScript('({ muted: bus.muted, volume: bus.volume })'), { muted: true, volume: .23 }, 'new windows inherit global audio settings');
  const waitFor = async expression => {
    for (let i = 0; i < 50; i++) {
      if (await second.webContents.executeJavaScript(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail(`cross-window update timed out: ${expression}`);
  };
  await win.webContents.executeJavaScript('bus.configure({ muted: false, volume: .31 }); bus.setDialogue(true);');
  await waitFor('!bus.muted && bus.volume === .31 && bus.levelFor("done") === .45');
  await win.webContents.executeJavaScript('bus.setSpeaking(true);');
  await waitFor('bus.isSpeaking() && bus.play("blip") === false');
  await win.webContents.executeJavaScript('bus.setSpeaking(false); bus.setDialogue(false);');
  await waitFor('!bus.isSpeaking() && bus.levelFor("done") === 1');
  second.destroy();
  console.log(JSON.stringify({ cues: result.report.length, crossWindowSettings: 'passed', speechDucking: 'passed', maxPeak: Math.max(...result.report.map(r => r.peak)), maxJump: Math.max(...result.report.map(r => r.jump)), preview: path.join(dir, 'palette-review.wav') }));
  win.destroy();
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
