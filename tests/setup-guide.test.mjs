import assert from 'node:assert/strict';
import test from 'node:test';
import { Guide } from '../src/renderer/js/guide.js';

globalThis.matchMedia ??= () => ({ matches: false });
const { Setup } = await import('../src/renderer/js/setup.js');

function fixture() {
  const focus = [];
  const panel = {
    say(message) {
      if (this.current) {
        this.onDismiss?.(this.current);
        this.current.onLeave?.();
      }
      this.current = message;
      return true;
    },
    hide() {
      const current = this.current;
      this.current = null;
      if (current) this.onDismiss?.(current);
    },
    setProgress(value) { this.progress = value; },
    setQuote() {},
  };
  const host = { focusOverlay: (value) => focus.push(value), onSetupProgress() {} };
  const brain = {
    lang: 'en',
    t: { setup: {
      save: 'Save', later: 'Later', paste: 'Key for {name}', keyBad: 'Invalid key',
      ready: 'Connected', progress: '{percent}%', pulling: 'Downloading {model}',
    } },
  };
  const capri = { stopPointing() {}, wake() {}, pulse() {}, perform() {} };
  const guide = new Guide({ capri, panel, host, brain });
  const setup = new Setup({ guide, panel, host, brain, capri, voice: { play() {} } });
  return { guide, setup, panel, host, focus };
}

test('a replaced text prompt releases focus and ignores stale actions', async () => {
  const { guide, panel, focus } = fixture();
  const first = guide.askText({ line: 'Key' });
  const stale = panel.current;
  const second = guide.ask({ line: 'Setup' });
  stale.onSend('old key');
  panel.current.onAction('continue');
  assert.equal(await first, null);
  assert.equal(await second, 'continue');
  assert.deepEqual(focus, [true, false]);
});

test('provider setup retries invalid credentials and opens chat after confirmation', async () => {
  const { setup, panel, host } = fixture();
  const requests = [];
  host.useProvider = async (request) => {
    requests.push(request);
    return requests.length === 1 ? { ok: false, error: 'Rejected' } : { ok: true };
  };
  let opened = 0;
  setup.onReady = () => opened++;
  const ready = setup.chat({ ok: false, code: 'nokey', provider: 'openai' });
  assert.equal(panel.current.chat.secret, true);
  panel.current.onSend('first');
  await new Promise(setImmediate);
  assert.match(panel.current.quote, /Rejected/);
  panel.current.onSend('valid');
  await new Promise(setImmediate);
  panel.current.onAction('talk');
  await ready;
  assert.deepEqual(requests, [{ provider: 'openai', key: 'first' }, { provider: 'openai', key: 'valid' }]);
  assert.equal(opened, 1);
});

test('a previous provider response cannot replace a newer scene', async () => {
  const { guide, setup, panel, host } = fixture();
  let complete;
  host.useProvider = () => new Promise((resolve) => { complete = resolve; });
  const ready = setup.chat({ ok: false, code: 'nokey', provider: 'openai' });
  panel.current.onSend('a key');
  await new Promise(setImmediate);
  const next = guide.scene(() => guide.ask({ line: 'New scene' }));
  complete({ ok: true });
  await ready;
  assert.equal(panel.current.line, 'New scene');
  panel.current.onAction('continue');
  assert.equal(await next, 'continue');
});

test('download progress stays bounded and cancellation is sent once', async () => {
  const { setup, panel, host } = fixture();
  let complete;
  let cancelled = 0;
  host.pullModel = () => new Promise((resolve) => { complete = resolve; });
  host.cancelSetup = () => cancelled++;
  const download = setup.pull('model');
  setup.progress({ kind: 'pull', completed: 15, total: 10 });
  assert.equal(panel.progress, 1);
  panel.current.onAction('cancel');
  panel.current.onAction('cancel');
  setup.progress({ kind: 'pull', completed: 5, total: 10 });
  assert.equal(panel.progress, 1);
  assert.equal(cancelled, 1);
  complete({ ok: false, error: 'stopped' });
  await download;
});
