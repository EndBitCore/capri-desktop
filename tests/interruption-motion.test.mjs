import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { documentElement: { dataset: { theme: 'default' } } };
globalThis.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 8);
const { Hear, stopRequest } = await import('../src/renderer/js/hear.js');
const { Listen } = await import('../src/renderer/js/listen.js');
const { Speaker } = await import('../src/renderer/js/tts.js');
const { Capri } = await import('../src/renderer/js/capri.js');
const { Player } = await import('../src/renderer/js/acting.js');
test('stop phrases in Russian and English bypass the model; ordinary requests do not', () => {
  for (const text of ['стоп', 'стой!', 'Капри, стоп.', 'Эй Капри, стой', 'stop please', 'пожалуйста, стоп']) assert.ok(stopRequest(text), text);
  for (const text of ['где остановка', 'стоп кадр сделай', 'не стой здесь', 'nonstop music']) assert.ok(!stopRequest(text), text);
});
test('candidate microphone speech ducks playback without discarding the answer', () => {
  // (v83) "Cut in: any sound of speech": the start of your voice cuts hers at once, while she talks
  let stops = 0;
  const host = { onEarsProgress() {}, onVoiceChunk() {}, onVoiceEnd() {}, voiceCancel() {} };
  const panel = { setMic() {}, setPlaceholder() {}, setMicLevel() {} };
  const chat = { turn: 1, stop() { stops++; this.turn = 0; } };
  const listen = new Listen({ host, panel, chat, brain: { lang: 'ru' } });
  let ducked = false;
  listen.speaker.duck = on => { ducked = on; };
  listen.speaker.busy = true;
  listen.hear.gate.calibrating = 0;
  listen.hear.tune({ barge: 'any' });
  listen.hear.talking(true);
  const input = new Float32Array(2048).fill(0.1);
  listen.hear.frame(input, 16000); listen.hear.frame(input, 16000);
  assert.equal(stops, 0); assert.equal(listen.speaker.playing, true); assert.equal(ducked, true);
  assert.equal(listen.hear.chunks.length, 2);
  assert.equal(listen.hear.holds, 0);
  assert.notEqual(listen.interrupted, true);
});
test('(v83) "a clear phrase" cuts her off only after half a second of a voice well over the line; "never" hears nothing while she talks', () => {
  let cuts = 0;
  const hear = new Hear({ host: {}, onSpeechStart: () => cuts++ });
  hear.gate.calibrating = 0;
  hear.tune({ barge: 'clear' });
  hear.talking(true);
  const loud = new Float32Array(2048).fill(0.1);
  hear.frame(loud, 16000); hear.frame(loud, 16000); // a bang: speech starts, she goes on
  assert.equal(cuts, 0);
  for (let i = 0; i < 5; i++) hear.frame(loud, 16000); // ~0.64 s of it: a phrase
  assert.equal(cuts, 1);
  for (let i = 0; i < 3; i++) hear.frame(loud, 16000);
  assert.equal(cuts, 1, 'once');
  hear.talking(false);
  assert.equal(hear.gate.raise, 1);
  // her thinking is never cut by a sound: with her voice silent, a voice is only heard
  hear.talking(false);
  hear.frame(loud, 16000); hear.frame(loud, 16000);
  assert.equal(cuts, 1);
  // 'off': her ears are closed while she talks
  const deaf = new Hear({ host: {}, onSpeechStart: () => cuts++ });
  deaf.gate.calibrating = 0;
  deaf.tune({ barge: 'off' });
  deaf.talking(true);
  for (let i = 0; i < 8; i++) deaf.frame(loud, 16000);
  assert.equal(deaf.chunks.length, 0);
  assert.equal(deaf.gate.talking, false);
});
test('spoken stop does not send a new model request', async () => {
  const events = [];
  const listen = Object.create(Listen.prototype);
  listen.host = { media: async action => events.push(action) };
  listen.chat = { stop: () => events.push('stop'), send: () => events.push('model') };
  listen.speaker = { fadeStop: () => events.push('voice') };
  await listen.heard('Капри, стой!');
  assert.deepEqual(events, ['voice', 'stop', 'pause']);
});
test('stopped speech cannot resume from late audio chunks or queued sentences; echo is muted', () => {
  const speaker = new Speaker({ host: { voiceCancel() {} } });
  let stopped = 0;
  speaker.sources.add({ stop: () => stopped++ }); speaker.queue.push({ text: 'queued' }); speaker.busy = true;
  speaker.master = { gain: { value: 1 } };
  speaker.stop(); speaker.chunk('old', new Uint8Array([0, 0]));
  assert.equal(stopped, 1); assert.equal(speaker.queue.length, 0); assert.equal(speaker.sources.size, 0);
  assert.equal(speaker.master.gain.value, 0); assert.equal(speaker.busy, false);
});
test('PC playback never triggers the microphone barge-in callback', () => {
  let count = 0;
  const hear = new Hear({ source: 'pc', onSpeechStart: () => count++ });
  hear.gate.calibrating = 0;
  const input = new Float32Array(2048).fill(.1);
  hear.frame(input, 16000); hear.frame(input, 16000);
  assert.equal(count, 0);
});

test('window movement and held poses share the 24 Hz art clock', () => {
  const c = Object.create(Capri.prototype);
  Object.assign(c, { stance: 'sit', riding: performance.now(), busy: true });
  assert.equal(c.interval(), 1000 / 24);
  c.stance = 'held'; c.dragging = true;
  assert.equal(c.interval(), 1000 / 24);
  c.busy = false; c.stance = 'sit'; c.riding = -Infinity;
  assert.equal(c.interval(), 1000 / 24);
});

test('exposure sheets hold complete original cels without pose interpolation', () => {
  const player = new Player('stand', { at: 0 });
  const [hold, pose] = player.act.keys[0];
  for (const fraction of [.1, .5, .9]) assert.deepEqual(player.sample(hold * 1000 / 24 * fraction).pose, pose);
});

test('after a screen resize the standing character is confined to the current monitor', () => {
  const c = Object.create(Capri.prototype);
  Object.assign(c, { stance: 'stand', scale: .6, pos: { x: 3800, y: 1800 }, place() {} });
  c.setView(1920, 1080, 1040);
  assert.ok(c.pos.x <= 1860); assert.ok(c.pos.y <= 1036);
  assert.equal(c.view.w, 1920);
});

test('screen changes use disappearance, effect cleanup and arrival again', async () => {
  const c = Object.create(Capri.prototype), calls = [];
  Object.assign(c, {
    root: {}, hidden: false, view:{w:1920,floor:806}, scale:1, wake() {}, head:()=>({x:73,y:490}),
    onTeleport: phase => calls.push(phase), vanish: async () => { calls.push('vanish'); return {x:73,y:490}; },
    fx: { travel(a,b){assert.equal(a.x,73); assert.equal(b.x,0); calls.push('bolt');}, clear: () => calls.push('clear') }, setStance() {},
    arrive: async (to, opts) => { calls.push('arrive'); assert.deepEqual(to, { x: 210, y: 800 }); assert.equal(opts.fromHead.x,0); },
    settle: async () => calls.push('settle'),
  });
  await c.jumpScreen(async () => { calls.push('switch'); return {inside:true,x:1450,y:400}; });
  assert.deepEqual(calls, ['start', 'vanish', 'bolt', 'clear', 'switch', 'arrive', 'settle']);
  assert.equal(c.root.hidden, false);
  c.arrive = async (to, opts) => {
    assert.equal(to.x,1710);
    assert.equal(opts.fromHead.x,1920);
    assert.equal(opts.face,1);
  };
  await c.jumpScreen(async()=>({inside:true,x:100}));
});

test('a held crossing masks the old pose and keeps the grip under the destination cursor', async t => {
  const c = Object.create(Capri.prototype), effects = [];
  const frames = [];
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = callback => frames.push(callback);
  t.after(() => { globalThis.requestAnimationFrame = raf; });
  const down = { at: { x: 120, y: 180 } };
  let transfer;
  Object.assign(c, {
    scale: .6, facing: 1, view: { w: 1920, floor: 1040 }, hidden: false, root: { hidden: false },
    held: { at: down.at, fromRest: true },
    fx: { clear: () => effects.push('clear'), infect: () => effects.push('portal'), strike: () => effects.push('lightning') },
    voice: { play: name => effects.push(name) },
    positionCarry(x, y) { this.pos = { x, y }; },
    onCross: (_side, _at, options) => {
      assert.equal(options.held, true);
      return new Promise(resolve => { transfer = resolve; });
    },
    place: () => { assert.equal(c.root.hidden, true); effects.push('place'); },
  });
  const crossing = c.dragCross(1, 600, down);
  assert.equal(c.root.hidden, true);
  assert.equal(transfer, undefined);
  frames.shift()();
  frames.shift()();
  await Promise.resolve();
  assert.equal(typeof transfer, 'function');
  transfer({ y: 600, cursor: { x: 24, y: 586 } });
  await crossing;
  assert.deepEqual(down.pos, { x: 24, y: 586 });
  assert.deepEqual(effects, ['clear', 'place', 'portal', 'lightning', 'teleport-in']);
  assert.equal(c.dragCrossing, false);
  assert.equal(c.root.hidden, false);
});

const { Chat } = await import('../src/renderer/js/chat.js');

test('closing chat stops speech even after text generation has finished', () => {
  const events = [];
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { open: true, turn: 0, capri: {},
    panel: { setMini() {} }, host: { focusOverlay() {} },
    vc: { stopTalking: () => events.push('stop'), chatClosed: () => events.push('closed') } });
  chat.close();
  assert.deepEqual(events, ['stop', 'closed']);
  assert.equal(chat.capri.chatPinned, undefined);
  assert.equal(chat.open, false);
});

test('closing an active answer aborts generation and tools and saves partial text', () => {
  const events = [];
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { open: true, turn: 42, answer: 'Привет', brain: { lang: 'ru' }, capri: {},
    panel: { setMini() {}, stream() {}, setFace() {}, setChatBusy() {} },
    remember: row => events.push(row.content), live() {},
    host: { chatStop: id => events.push(id), stopAll: () => events.push('tools'), focusOverlay() {} },
    vc: { stopTalking: () => events.push('voice'), chatClosed() {} } });
  chat.close();
  assert.deepEqual(events, ['voice', 42, 'tools', 'Привет']);
  assert.equal(chat.turn, 0);
});

test('closing while chat status is loading cannot reopen the panel', async () => {
  let resolve, shown = 0;
  const chat = Object.create(Chat.prototype);
  Object.assign(chat, { open: false, brain: { t: { chat: {} } }, capri: { wake() {} },
    panel: { setMini() {}, say() { shown++; } }, host: {
      chatStatus: () => new Promise(r => { resolve = r; }), focusOverlay() {} } });
  const start = chat.start();
  assert.equal(chat.capri.chatPinned, undefined);
  chat.close(); resolve({ ok: true }); await start;
  assert.equal(shown, 0); assert.equal(chat.capri.chatPinned, undefined);
});

test('mischief excludes fullscreen windows on any monitor and cancels their live effect', () => {
  const c = Object.create(Capri.prototype);
  const normal = { id: 1, x: 100, y: 70, w: 800, h: 600 };
  const full = { id: 2, x: 1920, y: 0, w: 1920, h: 1080, fullscreen: true };
  Object.assign(c, { view: { w: 3840, h: 1080 }, windows: { fg: 1, wins: [normal, full] } });
  assert.equal(c.takeoverRect(1), normal);
  assert.equal(c.takeoverRect(2), null);
  c.windows.fg = 2; assert.equal(c.takeoverRect(1), null);
  c.windows.fg = 1; normal.fullscreen = true; assert.equal(c.takeoverRect(1), null);
});

test('falling, flight and release physics continue normally', () => {
  const c = Object.create(Capri.prototype), calls = [];
  Object.assign(c, { pos: { x: 700, y: 600 },
    flourish() { throw Error('must not wander'); },
    updateFall() { calls.push('fall'); }, updateFly() { calls.push('fly'); },
    swing() { calls.push('held'); }, updateSkid() { calls.push('skid'); } });
  for (const stance of ['fall', 'fly', 'held']) { c.stance = stance; c.behave(performance.now()); }
  c.stance = 'stand'; c.busy = true; c.behave(performance.now());
  assert.deepEqual(calls, ['fall', 'fly', 'held']);
});

const { Panel } = await import('../src/renderer/js/panel.js');
test('chat uses the current anchor and recalculates its normal layout', () => {
  const panel = Object.create(Panel.prototype);
  Object.assign(panel, { current: { chat: {} }, anchor: { x: 200, y: 300 },
    view: { w: 1920, h: 1080 }, tickerEl: { hidden: true },
    el: { hidden: false, offsetWidth: 400, offsetHeight: 250, dataset: {},
      style: { setProperty() {}, getPropertyValue() { return '200px'; } } } });
  panel.setAnchor({ x: 400, y: 350 }, { w: 1920, h: 1080 });
  assert.equal(panel.el.style.transform, 'translate3d(354px, 34px, 0)');
  panel.setAnchor({ x: 600, y: 350 }, { w: 1920, h: 1080 });
  assert.equal(panel.el.style.transform, 'translate3d(554px, 34px, 0)');
  assert.equal(panel.anchor.x, 600);
});


test('noise recovery restores voice and recognized speech interrupts completed playback', async () => {
  const events = [];
  const host = { onEarsProgress() {}, onVoiceChunk() {}, onVoiceEnd() {} };
  const panel = { setMic() {}, setPlaceholder() {}, setMicLevel() {} };
  const chat = { open: true, turn: 0, stop: () => events.push('stop'), send: text => events.push(text) };
  const listen = new Listen({ host, panel, chat, brain: { lang: 'ru' } });
  listen.mode = 'chat'; listen.speaker.busy = true;
  listen.speaker.duck = on => events.push(on ? 'duck' : 'restore');
  listen.speaker.fadeStop = () => events.push('fade');
  listen.hear.onSpeechStart(); listen.hear.onState('listening');
  assert.deepEqual(events, ['duck', 'restore']);
  assert.equal(chat.turn, 0);
  await listen.heard('Давай лучше другой вариант');
  assert.deepEqual(events.slice(2), ['fade', 'stop', 'Давай лучше другой вариант']);
});

test('duck gain ramps independently of configured voice volume', () => {
  const speaker = new Speaker({ host: {} }); const ramps = [];
  speaker.ctx = { currentTime: 10 };
  speaker.duckBus = { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime: (value, time) => ramps.push([value, time]) } };
  speaker.duck(true); speaker.duck(false);
  assert.deepEqual(ramps, [[0.18, 10.08], [1, 10.16]]);
});

test('rest pickup keeps its pivot under the pointer on both sides, including near the floor', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    view:{floor:910}, stance:'held', held:{}, bob:0, tilt:16, sx:.98, sy:1.04,
  });
  for (const scale of [.45, .8, 1.2]) for (const facing of [-1,1]) {
    Object.assign(c,{scale,facing});
    for (const y of [318,735,870,890]) {
      c.positionCarry(415,y);
      const {x:gx,y:gy} = c.held.at;
      const pivot = c.screenPoint(gx,gy);
      assert.ok(Math.hypot(pivot.x-415,pivot.y-y)<.01);
      assert.ok(c.pos.y<=c.floor);
    }
  }
});
