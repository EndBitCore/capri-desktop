import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { Panel } = await import('../src/renderer/js/panel.js');

test('spontaneous phrases stay readable after decoding', t => {
  const timer = t.mock.method(globalThis, 'setTimeout', () => 0);
  for (const flags of [{ ambient: true }, { spoken: true }]) {
    Panel.prototype.scheduleLineHide.call({ current: { line: 'Привет!', hold: 2000, ...flags } });
    assert.equal(timer.mock.calls.at(-1).arguments[1], 4200);
  }
  Panel.prototype.scheduleLineHide.call({ current: { line: 'Привет!', hold: 8500, ambient: true } });
  assert.equal(timer.mock.calls.at(-1).arguments[1], 8500);
});

function makePanel() {
  const classes = new Set();
  const classList = {
    toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
    contains(name) { return classes.has(name); },
    remove(name) { classes.delete(name); },
  };
  const text = () => ({ textContent: '', hidden: false, scrollTop: 0 });
  const panel = Object.assign(Object.create(Panel.prototype), {
    el: { hidden: true, classList, dataset: {} }, tickerEl: { hidden: false }, labels: { state: {} },
    current: null, leaving: false, hideTimer: null, ambientMode: 'rare',
    setFace() {}, setProgress() {}, renderReport() {}, renderActions() {},
    renderChat(chat) {
      classList.toggle('is-chat', Boolean(chat));
      classList.toggle('is-mini', Boolean(chat?.mini));
    },
    renderLog() {}, setSources() {}, replayEnter() {}, place() {}, decode() {}, inUse() { return false; },
    ambientChecks: 0,
    allowAmbient() { this.ambientChecks++; return true; },
    tag: text(), state: text(), quote: text(), progress: text(), reply: text(), summary: text(), log: text(),
  });
  Object.defineProperty(panel, 'visible', { get() { return !this.el.hidden; } });
  return { panel, classes };
}

test('a mini speech is visible as a compact bubble, then a regular message clears mini styling', () => {
  const { panel, classes } = makePanel();
  assert.equal(panel.say({ kind: 'info', line: 'You can put me down now.', ambient: true, mini: true }), true);
  assert.equal(panel.el.hidden, false);
  assert.equal(panel.current.line, 'You can put me down now.');
  assert.equal(classes.has('is-mini'), true);
  assert.equal(panel.ambientChecks, 1);

  assert.equal(panel.say({ kind: 'info', line: 'A regular message.' }), true);
  assert.equal(classes.has('is-mini'), false);

  assert.equal(panel.say({ kind: 'chat', line: 'A mini chat answer.', chat: { mini: true } }), true);
  assert.equal(panel.el.hidden, false);
  assert.equal(panel.current.line, 'A mini chat answer.');
  assert.equal(classes.has('is-chat'), true);
  assert.equal(classes.has('is-mini'), true);
});
