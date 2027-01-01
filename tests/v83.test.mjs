// (v83) her ears: the mic threshold set by hand, cutting her off only with a clear phrase, and a sentence made ready
// for the model (steady level, no offset, a little silence around it)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Gate, gateLevel, METER } from '../src/renderer/js/hear.js';

const require = createRequire(import.meta.url);
const { level } = require('../src/main/ears-worker.cjs');

test('a threshold set by hand is the line: the room is not learned, nothing under it starts a sentence', () => {
  const g = new Gate({ gate: 20 });
  assert.equal(gateLevel(20) * METER * 100, 20); // 20 % on the meter's scale
  assert.equal(g.threshold, gateLevel(20));
  const sec = 0.128;
  for (let i = 0; i < 30; i++) assert.equal(g.feed(0.02, sec), null); // a steady noise under the line (16 % on the meter)
  assert.equal(g.threshold, gateLevel(20), 'the noise did not move the line');
  assert.equal(g.feed(0.04, sec), null);
  assert.equal(g.feed(0.04, sec), 'start'); // a voice over it (32 %)
  for (let i = 0; i < 6; i++) g.feed(0.04, sec);
  let ev = null;
  for (let i = 0; i < 8 && ev !== 'end'; i++) ev = g.feed(0.01, sec);
  assert.equal(ev, 'end');
  assert.ok(g.long);
  // 0: back to learning the room by herself
  g.tune({ gate: 0 });
  assert.ok(g.threshold > 0 && g.threshold !== gateLevel(20));
});

test('while she talks the line goes up (her echo stays under it) and comes back down after', () => {
  const g = new Gate({ gate: 20 });
  const base = g.threshold;
  g.raise = 1.6;
  assert.ok(g.threshold > base * 1.5);
  g.raise = 1;
  assert.equal(g.threshold, base);
});

test('a sentence for her ears: offset gone, voice at one level, never clipped, silence around it', () => {
  const n = 16000;
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) pcm[i] = 2000 + (i > 4000 && i < 12000 ? Math.round(300 * Math.sin(i / 7)) : 0); // a quiet voice on a DC offset
  const out = level(pcm);
  assert.ok(out.length > n + 16000 * 0.5, 'silence before and after');
  const lead = out.subarray(0, 2400);
  assert.ok(lead.every((v) => v === 0));
  let peak = 0, sum = 0, count = 0;
  for (let i = 2400 + 4000; i < 2400 + 12000; i++) { peak = Math.max(peak, Math.abs(out[i])); sum += out[i] * out[i]; count++; }
  const rms = Math.sqrt(sum / count);
  assert.ok(rms > 0.05 && rms < 0.2, `the voice brought up to a normal level, not ${rms}`);
  assert.ok(peak <= 0.95);
  const quiet = out.subarray(2400, 2400 + 4000);
  assert.ok(quiet.every((v) => Math.abs(v) < 0.01), 'the offset is gone from the quiet part');
  // a shouting mic is brought down, never over 0.95
  const loud = new Int16Array(n);
  for (let i = 0; i < n; i++) loud[i] = Math.round(32000 * Math.sin(i / 5));
  const l = level(loud);
  assert.ok(Math.max(...l) <= 0.95);
});

test('(v83) her hands take her native sibling’s hints: a cookie banner, a search box, an error on screen, "click 4"', () => {
  const c = require('../src/main/computer.js');
  const seen = { items: [{ id: 1, kind: 'Button', name: 'Accept all cookies' }, { id: 2, kind: 'Button', name: 'Reject all' }, { id: 3, kind: 'Edit', name: 'Search' }], words: ['We use cookies', 'Error: not found'] };
  const hints = c.wayOut(seen, 'найди котиков');
  assert.match(hints[0], /cookie banner.*\[2\] "Reject all"/);
  assert.match(hints[1], /type into \[3\] "Search"/);
  assert.equal(c.trouble(seen, []), 'Error: not found');
  assert.equal(c.trouble(seen, ['Error: not found']), null);
  assert.deepEqual(c.parseReply('click 4').actions, [{ do: 'click', id: 4 }]);
  assert.equal(c.parseReply('{"done":true,"say":"ok"}').done, true);
});

test('the ledge loads only the current KO and three resting drawings with their face assets', async () => {
  const fs = await import('node:fs');
  const { STRETCH_REST, REST_CYCLE, stretchFrame } = await import('../src/renderer/js/rest-poses.js');
  assert.deepEqual(REST_CYCLE, ['stretch', 'long', 'knees']);
  const files = fs.readdirSync(new URL('../assets/capri/ledge/', import.meta.url));
  assert.deepEqual(files.sort(), [...STRETCH_REST.files].sort());
  assert.equal(Array.from({ length: 52 }, (_, i) => stretchFrame(i / 2)).filter(lift => lift === 3).length, 24);
  assert.deepEqual([-1, 0, 5, 10, 20.5, 25, 26].map(stretchFrame), [0, 1, 2, 3, 2, 1, 0]);
});

test('(v91) her second voice takes the chatbot phrasing out, whole or piece by piece', async () => {
  const { whole, stream } = await import('../src/main/humanize.js');
  const said = 'Конечно! Отличный вопрос. Как ИИ, я не устаю. Небо синее из-за рассеяния света. Надеюсь, это поможет! Если будут вопросы — обращайся.';
  assert.equal(whole(said), 'Не устаю. Небо синее из-за рассеяния света.');
  // the same text arriving in pieces comes out the same
  const s = stream();
  let out = '';
  for (const piece of said.match(/[\s\S]{1,7}/g)) out += s.push(piece);
  out += s.end();
  assert.equal(out.trim(), whole(said));
  // code, links and a whole answer that is only a short phrase are left alone
  assert.match(whole('Sure! Here:\n```js\nlet a = 1;\n```'), /```js\nlet a = 1;\n```/);
  assert.equal(whole('Чем могу помочь?'), 'Чем могу помочь?');
  assert.equal(whole('Конечно!'), 'Конечно!');
});

test('(v91) she comments on the screen with a game in front, and says in her log why she stays quiet', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/renderer/js/commentary.js', import.meta.url), 'utf8');
  assert.ok(!/if \([^)]*document\.hidden/.test(src), 'a game in front must not count as "she is away"');
  assert.match(src, /busyWhy\(\)/);
  assert.match(src, /комментарии: /);
});

test('(v91) her brain reads the prompt ahead: when you start speaking, after an answer, and on an open chat', async () => {
  const fs = await import('node:fs');
  const listen = fs.readFileSync(new URL('../src/renderer/js/listen.js', import.meta.url), 'utf8');
  const hear = fs.readFileSync(new URL('../src/renderer/js/hear.js', import.meta.url), 'utf8');
  const chat = fs.readFileSync(new URL('../src/renderer/js/chat.js', import.meta.url), 'utf8');
  assert.match(hear, /this\.onVoice\?\.\(\)/);
  assert.match(listen, /this\.hear\.onVoice = \(\) => this\.readAhead\(\)/);
  assert.match(listen, /readAhead\(\) \{/);
  assert.match(chat, /this\.prewarm\(\);/);
});

test('Response effort: five modes stay available for every provider', async () => {
  const fs = await import('node:fs');
  const mf = fs.readFileSync(new URL('../src/renderer/js/mainframe.js', import.meta.url), 'utf8');
  assert.match(mf, /\$\('speed'\)\.hidden = false/);
  assert.match(mf, /const effortModes = \['fast', 'basic', 'heavy', 'extra', 'max'\]/);
  assert.match(mf, /key: 'chatEffort'/);
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(key === 'brainSpeed'\)[\s\S]{0,320}brain\.stop\(\)/); // it takes effect at once: her brain restarts
});

test('(v92) she leaves in her lightning from her biochip too, not only on her feet', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/renderer/js/capri.js', import.meta.url), 'utf8');
  assert.match(src, /if \(this\.stowed \|\| this\.dormant\) return this\.farewellSmall/);
  assert.match(src, /async farewellSmall\(/);
  assert.match(src, /this\.onUnstow\?\.\(\)/);
});

// v94: put away last time, the splash still plays at start-up, then she goes into her biochip
test('saved visibility starts Capri in her biochip without changing the preference', () => {
  const fs = require("node:fs");
  const app = fs.readFileSync(new URL('../src/renderer/js/app.js', import.meta.url), 'utf8');
  const capri = fs.readFileSync(new URL('../src/renderer/js/capri.js', import.meta.url), 'utf8');
  assert.match(app, /if \(config\.visible === false\) \{\s*capri\.stowNow\(\);/);
  assert.doesNotMatch(app, /config\.visible = true; host\.setConfig\(\{ visible: true/);
  assert.match(capri, /async introStowed\([\s\S]{0,400}this\.fx\.splash\(/);
  assert.match(capri, /async introStowed\([\s\S]{0,1600}this\.stowNow\(\);/);
});

// v95: mic boost with a limiter and quiet phrases lifted; dictation; Ctrl+C; delete closes what runs from it; exit
test('v95: a quiet phrase is lifted before her ears read it, a loud one is left alone', async () => {
  const { phraseGain } = await import('../src/renderer/js/hear.js');
  assert.equal(phraseGain(0.7), 1);
  assert.equal(phraseGain(0.9), 1);
  assert.equal(phraseGain(0.0005), 1);
  assert.equal(phraseGain(0.05), 6);
  assert.ok(Math.abs(phraseGain(0.2) - 3.5) < 1e-9);
});

test('v95: dictation, Ctrl+C, closing what runs from a deleted file, and the exit sound', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const listen = src('renderer/js/listen.js');
  assert.match(listen, /async dictate\(where\)/);
  assert.match(listen, /if \(this\.dictating\) return this\.wrote\(text\);/);
  assert.match(src('main/main.js'), /dictate: \['Control\+Alt\+D'/);
  assert.match(src('main/main.js'), /registerShortcuts\(\)/);
  assert.match(src('main/main.js'), /ipcMain\.handle\('dictate:type'/);
  const panel = src('renderer/js/panel.js');
  assert.match(panel, /if \(this\.selected\(\)\) return;/);
  assert.match(panel, /e\.code !== 'KeyC'/);
  assert.match(src('renderer/js/textfix.js'), /tf\.keys\?\.\(\)/);
  const unlock = require('../src/main/unlock.js');
  assert.match(unlock.call('C:\\a', { running: true }), / -Running$/);
  assert.match(unlock.FREE, /\$Running/);
  const capri = src('renderer/js/capri.js');
  // the red's sound plays before the red on every screen takes over (it used to return before it)
  assert.match(capri, /this\.voice\.play\('possess'\);\s*this\.redOn = true;\s*if \(redScreen && await redScreen\(\)\) return;/);
  assert.match(capri, /this\.fx\.stopSplash\?\.\(\);/);
  assert.match(capri, /Promise\.race\(\[this\.perform\('crouch'/);
});

test('v96: compact chat (line on its own row, buttons where the AI note was) and dictation in the Mainframe chat', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const css = src('renderer/styles/nightcity.css');
  assert.match(css, /html \.panel\.is-chat \.panel__note \{ display: none; \}/);
  assert.match(css, /\.panel__input \{ order: 0; flex: 1 1 calc\(100% - 64px\)/);
  assert.match(src('renderer/mainframe.html'), /id="c-dictate"/);
  assert.match(src('mainframe-preload.js'), /dictate: \(on\) => ipcRenderer\.send\('mf:dictate'/);
  assert.match(src('main/main.js'), /ipcMain\.on\('mf:dictate'/);
  assert.match(src('renderer/js/listen.js'), /if \(this\.dictating === 'mf'\) \{ this\.host\.dictateMf\?\.\(\{ text: t \}\); return; \}/);
});

test('v97: her eyes describe the screen plainly first (chat look, comments), "always" gives her a note of the screen', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const main = src('main/main.js');
  assert.match(main, /async function sayAboutSnap\(req\) \{\s*if \(!req\?\.describeFirst\) return sayAboutSnapOnce/);
  assert.match(main, /function screenGlance\(cfg/);
  assert.match(main, /cfg\.seeScreen === 'always' && invites && !screenAsked && !command && !shot \? await screenGlance/);
  assert.match(src('renderer/js/chat.js'), /describeFirst: true/);
  assert.match(src('renderer/js/commentary.js'), /describeFirst: true/);
  assert.match(src('renderer/js/app.js'), /if \(ok !== false\) panel\.mirror/);
});

test('v97: Night City is her only look; her chat has no face icon and lights up while she speaks', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.ok(!fs.existsSync(new URL('../src/renderer/styles/red.css', import.meta.url)));
  assert.doesNotMatch(src('renderer/index.html'), /red\.css/);
  assert.match(src('renderer/js/app.js'), /dataset\.theme = 'nightcity'/);
  const css = src('renderer/styles/nightcity.css');
  assert.match(css, /html \.panel\.is-chat \.panel__face \{ display: none; \}/);
  assert.match(css, /\.panel\.is-speaking:not\(\.is-entering\):not\(\.is-leaving\) \.panel__state \{ animation: nc-speak/);
  assert.match(src('renderer/js/panel.js'), /setSpeaking\(source, on\)/);
});

test('v98: she keeps still while her line or chat is up; your voice in the bars; narrower panels, no face anywhere', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.match(src('renderer/js/capri.js'), /if \(this\.calm\?\.\(\)\) \{/);
  assert.match(src('renderer/js/app.js'), /capri\.calm = \(\) =>/);
  assert.match(src('renderer/js/panel.js'), /panel__meter/);
  const css = src('renderer/styles/nightcity.css');
  assert.match(css, /html \.panel \.panel__face \{ display: none !important; \}/);
  assert.match(css, /html \.panel\.is-chat \{ width: clamp\(270px, 18\.5vw, 340px\); \}/);
});

test('v99: a request too big for her brain is sent again smaller instead of "Signal lost"', () => {
  const fs = require('node:fs');
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /const OVERFLOW = /);
  assert.ok(/request \(16945 tokens\) exceeds the available context size/.test('request (16945 tokens) exceeds the available context size (16384 tokens)'));
  const re = new RegExp(main.match(/const OVERFLOW = \/(.+)\/i;/)[1], 'i');
  assert.ok(re.test('request (16945 tokens) exceeds the available context size (16384 tokens), try increasing it'));
  assert.match(main, /if \(!canRetry\(\)\) throw err;/);
  assert.match(main, /shrunk < 3 && OVERFLOW\.test/);
});

test('v100: her brain\'s memory is budgeted before sending (notes cut first, then the oldest messages)', () => {
  const fs = require('node:fs');
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  assert.match(main, /function fitToWindow\(cfg, messages, hands, reply = 640\)/);
  assert.match(main, /messages = fitToWindow\(cfg, messages, hands, hands\?\.maxTokens \|\| 640\);/);
});

test('v101: her frame rate is a setting (60 by default, 30, or anime 12/24)', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.match(src('main/config.js'), /fps: '60'/);
  assert.match(src('main/main.js'), /fps: \['60', '30', 'anime'\]/);
  assert.match(src('renderer/js/capri.js'), /if \(this\.frameMs\) return/);
  assert.match(src('renderer/js/fx.js'), /this\.frameMs \|\| FRAME_MS/);
  assert.match(src('renderer/js/mainframe.js'), /set\('fps'\)/);
});

test('v102: Mainframe opens and closes without flashing (drawn folded, then shown); rows like the game, notes in one line', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.match(src('main/mainframe.js'), /function showWhenReady\(fallback\)/);
  assert.match(src('main/mainframe.js'), /win\.webContents\.send\('mf:shut'\)/);
  assert.match(src('renderer/mainframe.html'), /class="frame glitch cp-pre"/);
  assert.match(src('renderer/js/cpfx.js'), /frameEl\.classList\.remove\('cp-pre'\)/);
  assert.doesNotMatch(src('renderer/js/mainframe.js'), /function noteRows\(\)/); // (v104) the line of notes is gone again
});

test('v103: her chat no longer replays its opening while she talks; every setting row has a note', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.match(src('renderer/js/panel.js'), /this\.enterTimer = setTimeout\(\(\) => this\.el\.classList\.remove\('is-entering'\), 320\)/);
  assert.match(src('renderer/styles/nightcity.css'), /\.panel\.is-speaking:not\(\.is-entering\):not\(\.is-leaving\) \.panel__state/);
  assert.doesNotMatch(src('renderer/js/mainframe.js'), /const ROW_NOTES = \[/);
});

test('v104: the Mainframe hears "ready" from the start; her chat keys are one size', () => {
  const fs = require('node:fs');
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.match(src('main/mainframe.js'), /showWhenReady\(2500\);[^\n]*\n\s*win\.loadURL/);
  assert.match(src('renderer/styles/nightcity.css'), /width: 32px; min-width: 32px; height: 24px;/);
});

test('v107: a quick check of plain replies (sense, invented touches, chatbot phrases); the screen read with Windows OCR', async () => {
  const fs = require('node:fs');
  const { quickCheck } = require('../src/main/answer-review.js');
  const messages = [{ role: 'system', content: 'S' }, { role: 'user', content: 'это не Сари а CAPRI' }];
  // OK keeps the draft; a fix replaces it; a broken "fix" is ignored
  assert.equal(await quickCheck({ draft: 'Ой, точно, Капри!', messages, ask: async () => 'OK' }), 'Ой, точно, Капри!');
  assert.equal(await quickCheck({ draft: 'Мне приятно, что ты ласкаешь мою грудь.', messages, ask: async () => 'Ой, прости — Капри, конечно. Запомню!' }), 'Ой, прости — Капри, конечно. Запомню!');
  assert.equal(await quickCheck({ draft: 'Ага.', messages, ask: async () => 'x'.repeat(500) }), 'Ага.');
  assert.equal(await quickCheck({ draft: 'Ага.', messages, ask: async () => { throw new Error('down'); } }), 'Ага.');
  const main = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
  const { checkConversation } = require('../src/main/request-budget');
  assert.equal(checkConversation({ provider: 'capri' }), false);
  assert.equal(checkConversation({ provider: 'capri', talkCheck: true }), true);
  assert.match(main, /async function ocrHint\(img\)/);
  assert.match(main, /const invites = /);
});
