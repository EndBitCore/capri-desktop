import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CEL, celUrl, bodyCel, DEFAULT_SCALE, faceCel } from '../src/renderer/js/cels.js';
import { dancePose, strikeCycleMs } from '../src/renderer/js/dance-preview.js';
import { MusicDance } from '../src/renderer/js/music-dance.js';

globalThis.matchMedia = () => ({ matches: false });
const { Panel, FACES } = await import('../src/renderer/js/panel.js');
const { Capri } = await import('../src/renderer/js/capri.js');
const { SPRITE } = await import('../src/renderer/js/sprite.js');
const { ACTS, Player, SHEET_FPS } = await import('../src/renderer/js/acting.js');

test('packed hit masks preserve the original alpha cutoff, including row and byte boundaries', t => {
  const { width, height } = SPRITE;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba[i * 4 + 3] = [40, 0, 41, 255, 1, 39, 40][i % 7];
  const ctx = { drawImage() {}, getImageData: () => ({ data: rgba }) };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
  const pet = Object.assign(Object.create(Capri.prototype), {
    p: { alpha: 1 }, spritePoint: (x, y) => ({ x, y }), lyingOn: () => null,
  });
  pet.alphaMap = pet.buildAlphaMap({}, CEL.stand);
  assert.equal(pet.alphaMap.byteLength, Math.ceil(width * height / 8));
  const offsets = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const expected = offsets.some(([dx, dy]) => {
      const px = x + dx, py = y + dy;
      return px >= 0 && py >= 0 && px < width && py < height && rgba[(py * width + px) * 4 + 3] > 40;
    });
    assert.equal(pet.hit(x, y), expected);
  }
});

test('second dance plays intermediate drawings in both directions and loops after both sides', () => {
  for (const fps of [24, 30, 60]) {
    const poses = Array.from({ length: 200 }, (_, i) => dancePose(i / 100, fps, 2));
    const names = [...new Set(poses.map(pose => pose.cel))];
    assert.deepEqual(names, [9, 5, 4, 8, 19, 6, 2, 7, 18].map(i => 'strike-' + i));
    const sample = [0, 16, 23, 45, 50, 60, 70, 85, 95];
    for (const [offset, sequence] of [
      [0, [9, 5, 4, 4, 5, 8, 19, 8, 9]],
      [100, [9, 6, 2, 2, 6, 7, 18, 7, 9]],
    ]) {
      assert.deepEqual(sample.map(i => poses[offset + i].cel), sequence.map(i => 'strike-' + i));
    }
    assert.ok(poses.every(p => p.danceHop === 0));
    assert.deepEqual(poses[0], dancePose(2, fps, 2));
    for (const name of names) {
      const { width, height, rect, fixed } = CEL[name];
      assert.equal(rect[0], CEL['strike-1'].rect[0]);
      assert.equal(rect[2], CEL['strike-1'].rect[2]);
      if (Number(name.slice('strike-'.length)) >= 5) {
        assert.deepEqual([width, height], [864, 1179]);
        assert.ok(Math.abs(rect[2] / width - rect[3] / height) < 1e-10);
      }
      assert.equal(fixed, true);
      assert.ok(existsSync(celUrl(name)));
    }
  }
});

test('second dance shows each arm and knee phase at the fastest supported setting', () => {
  const sideMs = strikeCycleMs / 2 * 72 / 96;
  const frameMs = 1000 / 24;
  for (const offset of [0, frameMs / 3, frameMs * 2 / 3]) {
    const poses = [];
    for (let ms = offset; ms < 2 * sideMs; ms += frameMs) poses.push(dancePose(ms / sideMs, 24, 2).cel);
    for (const cel of ['strike-5', 'strike-4', 'strike-9', 'strike-8', 'strike-19',
      'strike-2', 'strike-6', 'strike-7', 'strike-18']) {
      assert.ok(poses.includes(cel), `Missing ${cel} at offset ${offset}`);
    }
  }
});

test('dance styles hold the centre and use distinct drawings on both sides', () => {
  for (const [fps, count] of [[24, 5], [30, 6], [60, 6]]) {
    const poses = Array.from({length: 200}, (_, i) => dancePose(i / 100, fps));
    const cels = new Set(poses.map(pose => pose.cel));
    assert.equal(cels.size, count * 2 - 1);
    assert.deepEqual(poses[0], dancePose(2, fps));
    assert.equal(poses[70].cel, 'dance-05');
    assert.equal(poses[170].cel, 'dance-10');
    assert.ok(poses[32].danceHop > poses[25].danceHop);
    assert.equal(poses[100].danceHop, 0);
    for (const cel of cels) {
      assert.equal(CEL[cel].fixed, true);
      assert.ok(existsSync(celUrl(cel)));
    }
  }
});

test('automatic dance ends on a phrase and waits before preparing again', () => {
  const sprite = {
    textureLimit: 12, textures: { has: () => true },
    trimTextures() { this.trimmed = true; },
  };
  const dance = new MusicDance(sprite, 0);
  dance.active = { start: 10000, period: 750, limit: 6 };
  dance.request = new AbortController();
  assert.ok(dance.pose(15999, true));
  assert.equal(dance.pose(16000, true), null);
  assert.equal(dance.active, null);
  assert.equal(dance.request, null);
  assert.equal(sprite.textureLimit, 6);
  assert.equal(sprite.trimmed, true);
  assert.ok(dance.due >= 46000 && dance.due <= 61000);
  assert.equal(dance.pose(dance.prepareAt - 1, true), null);
  assert.equal(dance.request, null);
});

test('Capri sleeps only after system inactivity and wakes on user input', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    mode: 'idle', stance: 'stand', lastActivity: 0,
    nextTwitch: Infinity, nextShed: Infinity,
    restWhenFree: () => true,
    setMode(mode) { this.mode = mode; },
  });
  c.updateSystemIdle(3);
  c.behave(700_000);
  assert.equal(c.mode, 'idle');
  c.updateSystemIdle(700);
  c.thinking = true;
  c.behave(700_001);
  assert.equal(c.mode, 'idle');
  c.thinking = false;
  c.behave(700_002);
  assert.equal(c.mode, 'idle');
  c.behave(1_310_000);
  assert.equal(c.mode, 'sleep');
  c.updateSystemIdle(0);
  assert.equal(c.mode, 'idle');
});

test('cursor strike uses the travelling discharge from the current hand', () => {
  const at = { x: 83, y: 30 };
  let hand = { x: 15, y: 38 };
  let path;
  const capri = Object.assign(Object.create(Capri.prototype), {
    scale: 1, zapAt: { ...at, side: 1 },
    head: () => at, limb: () => ({ hand }),
    fx: { travel: (...args) => { path = args; }, ring() {}, burst() {} },
    voice: { play() {} },
  });
  capri.onCue('zap');
  hand = { x: 19, y: 33 };
  assert.deepEqual(path[0](), hand);
  assert.deepEqual(path[1], at);
  assert.equal(path[2].sharp, true);
});

test('all motion keys resolve in both directions and finish or loop without dropping a drawing', () => {
  for (const [name, act] of Object.entries(ACTS)) {
    const player = new Player(name, { at: 0, dir: 1 });
    const frame = 1000 / (act.fps || SHEET_FPS);
    let start = 0;
    for (const [index, [hold]] of act.keys.entries()) {
      assert.ok(hold > 0, name);
      for (let i = 0; i < hold; i++) {
        const sample = player.sample((start + i + .5) * frame);
        assert.equal(sample.index, index, name);
        for (const side of [-1, 1]) {
          const pose = player.resolve(sample.pose, side);
          for (const value of Object.values(pose).flat()) {
            if (typeof value === 'number') assert.ok(Number.isFinite(value), name);
          }
        }
      }
      start += hold;
    }
    assert.equal(player.sample((start + .5) * frame)?.index, act.loop ? 0 : undefined, name);
  }
});

const standing = () => ({ stance: 'stand', mode: 'idle', p: {}, nextBlink: 2000 });

test('all body and portrait references resolve to the packaged artwork', () => {
  for (const name of Object.keys(CEL)) {
    const url = celUrl(name);
    assert.ok(existsSync(url), name);
    if (/^(dance|strike)-/.test(name)) assert.match(url.pathname, /\/capri\/dances\//);
  }
  for (const file of Object.values(FACES)) {
    assert.ok(existsSync(new URL('../assets/capri/poses/' + file, import.meta.url)), file);
  }
});

test('thinking, dialogue and reactions respect the physical stance', () => {
  const c = standing();
  const pose = action => bodyCel(c, action, 1000, false);
  assert.equal(pose(), 'stand');
  c.thinking = true;
  assert.equal(pose('curious'), 'think');
  c.speaking = true;
  assert.equal(pose('talk'), 'fold');
  c.mood = 'smug';
  assert.equal(pose('talk'), 'hands');
  c.mood = 'laugh';
  assert.equal(pose('talk'), 'nice');
  for (const action of ['point', 'zap', 'victory', 'hop']) assert.equal(pose(action), 'stand');
  c.stance = 'sit';
  assert.equal(pose('talk'), 'seat');
  c.stance = 'peek';
  assert.equal(pose('talk'), 'edge');
  c.peekSide = 'top';
  assert.equal(pose('talk'), 'top');
  c.stance = 'held';
  assert.equal(pose(), 'stand');
});

test('streamed answers and typing do not stop each other', () => {
  const changes = [];
  const panel = Object.assign(Object.create(Panel.prototype), {
    el: { classList: { toggle() {} } }, onTalk: on => changes.push(on),
  });
  panel.setSpeaking('type', true);
  panel.setSpeaking('stream', true);
  panel.setSpeaking('type', false);
  assert.deepEqual(changes, [true]);
  panel.setSpeaking('stream', false);
  assert.deepEqual(changes, [true, false]);
});

test('a blink preserves the three-step speech cycle, then restores the selected expression', () => {
  const c = { ...standing(), speaking: true, mood: 'smug', nextBlink: 2400 };
  const face = now => faceCel(c, null, now, false);
  assert.equal(face(2304), 4.5);
  assert.equal(face(2400), 3);
  assert.equal(face(2496), 2.5);
  assert.equal(face(2592), 4);
  c.mode = 'sleep';
  assert.equal(face(2688), 2);
  c.mode = 'idle';
  c.waveUntil = 5000;
  assert.equal(bodyCel(c, null, 4100, false), 'wave1');
  assert.equal(bodyCel(c, null, 4400, false), 'wave2');
  assert.equal(bodyCel(c, null, 4280, true), 'hands');
});

test('ending speech and changing a smile use the bite for one drawing without delaying the eyes', () => {
  const c = { ...standing(), speaking: true };
  const face = now => faceCel(c, null, now, false);
  assert.equal(face(0), .5);
  assert.equal(face(90), 1);
  c.speaking = false;
  c.mood = 'smug';
  assert.equal(face(115), 4.5);
  assert.equal(face(205), 4);
  c.mood = 'laugh';
  assert.equal(face(220), 4.5);
  assert.equal(face(310), 5);
});

test('the drawn palms stay on the ledge and the edge grips stay on screen at all scales', () => {
  const [x, y, w, h] = CEL.seat.rect;
  assert.ok(Math.abs(y + h * 795 / CEL.seat.height - SPRITE.hip) < .001);
  assert.ok(Math.abs(x + w * 427 / CEL.seat.width - SPRITE.head.x) < .001);
  const win = {id: 1, x: 530, y: 430, w: 500, h: 500};
  const c = Object.assign(Object.create(Capri.prototype), { view: { w:1600, floor:1100 }, windows:{wins:[win]}, bob:0, tilt:0, stance:'peek' });
  for (const scale of [.4,.6,1,1.5]) {
    c.scale = scale;
    for (const side of ['left','right','top']) {
      c.peekSide = side;
      c.facing = side === 'right' ? -1 : 1;
      const {at,from,box} = c.peekTarget(side);
      c.pos = at;
      const face = c.head();
      assert.equal(c.turn,0);
      assert.ok(side === 'top' ? face.y < win.y : side === 'left' ? face.x < win.x : face.x > win.x + win.w);
      c.pos = from;
      const hidden = c.head();
      assert.ok(side === 'top' ? hidden.y > win.y : side === 'left' ? hidden.x > win.x : hidden.x < win.x+win.w);
      c.windows.wins.unshift({...box,id:2});
      assert.equal(c.peekTarget(side,1),null);
      c.windows.wins.shift();
    }
  }
  win.max = true;
  assert.equal(c.peekTarget('top'),null);
});

test('the three desktop presets retain their original height and use the HD drawing', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    stance: 'stand', sprite: { resize(scale) { assert.equal(scale, c.scale); } }, place() {},
  });
  const heights = [.45, .6, .8].map(size => {
    c.setScale(size);
    return Math.round(c.scale * CEL.stand.rect[3]);
  });
  assert.deepEqual(heights, [188, 251, 334]);
  c.setScale();
  assert.equal(c.scale, .8);
  assert.equal(CEL.stand.height, 1438);
});

test('stroking keeps the arm down even during a laugh or greeting', () => {
  const c = { ...standing(), speaking: true, mood: 'laugh', waveUntil: 5000 };
  assert.equal(bodyCel(c, 'petted', 1000, false), 'relaxed');
  c.pet = { since: 500 };
  assert.equal(bodyCel(c, 'talk', 1000, false), 'relaxed');
  c.stance = 'sit';
  assert.equal(bodyCel(c, 'petted', 1000, false), 'seat');
});

test('held swing moves the existing cel between animation frames without another WebGL draw', t => {
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => {};
  t.after(() => { globalThis.requestAnimationFrame = raf; });
  let draws = 0;
  const c = Object.assign(Object.create(Capri.prototype), {
    ...standing(), stance:'held', heldCanvas:true, root:{style:{}}, scale:DEFAULT_SCALE,
    spin:8, drawSpin:0, facing:1, pos:{x:400,y:680}, bob:0, held:{at:{x:135,y:380}},
    sprite:{draw(){draws++;}}, nextCelAt:1200, behave(){}, squashNow:()=>null,
  });
  c.celStep=c.interval();
  c.loop(1100);
  assert.equal(draws,0);
  assert.match(c.root.style.transform,/rotate\(8deg\)/);
});

test('the spring follows velocity, stays upright and settles without losing the grip', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    ...standing(), stance: 'held', scale: DEFAULT_SCALE, pos: { x: 400, y: 680 },
    spin: 0, facing: -1, dragging: true, heldAt: 500, bob: 0, tilt: 0,
    held: { at: { x: 135, y: 380 }, velocity: 0, last: 500 },
    track: [{ x: 20, y: 5, t: 500 }, { x: 400, y: 30, t: 540 }],
  });
  c.base = c.restBase();
  const grip = c.screenPoint(135, 380);
  for (let now = 540; now < 2200; now += 20) {
    c.swing(now);
    c.animate(now);
    if (now === 540) assert.ok(c.tilt > 0);
    assert.ok(Math.abs(c.tilt) < 20);
    assert.equal(c.p.cel, 'carry');
    assert.deepEqual(c.screenPoint(135, 380), grip);
  }
  assert.equal(c.tilt, 0);
});

test('screen anchors and hit testing agree for leaning and mirrored poses', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    ...standing(), pos: { x: 450, y: 690 }, bob: -4, tilt: 8, sx: .96, sy: 1.08,
  });
  for (const scale of [.45, .6, .8]) for (const facing of [-1, 1]) {
    Object.assign(c, { facing, scale });
    const h = c.head(), local = c.spritePoint(h.x, h.y);
    assert.ok(Math.hypot(local.x - SPRITE.head.x, local.y - SPRITE.head.y) < .001);
  }
});

test('upward toss keeps articulated limbs even with pointer drift, sideways flick spins', () => {
  for (const [vx,vy,spin] of [[420,-320,false],[0,1700,false],[0,-2000,false],[310,-1600,false],[-160,-620,false],[1350,-850,true],[-1500,0,true]]) {
    const pet = Object.assign(Object.create(Capri.prototype), {
      ...standing(), scale: 1, spin: 0, throwId: 0, pos: { y: 200 }, view: {floor: 650},
      screenPoint: () => ({x:200,y:200}), setMid(){}, place(){}, setStance(s){this.stance=s;},
      voice: {play(){}}, fx: {speedMarks(){}},
    });
    pet.throwHer(vx,vy);
    assert.equal(pet.flight.tumble,spin);
    pet.flight.v.y=800;
    assert.equal(bodyCel(pet,null,4200,false),spin?'spin':'stand');
  }
});

test('throws use spin while falling and landing keep the standing rig', () => {
  for (const stance of ['fall', 'fly', 'stand']) {
    const c = { ...standing(), stance, flight: { kind: 'throw', tumble: true } };
    assert.equal(bodyCel(c, null, 4200, false), stance === 'fly' ? 'spin' : 'stand');
  }
});

test('pose changes keep the original four-pixel breathing cycle without sweeping arms', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    ...standing(), facing: 1, sprite: { prepare() {} },
  });
  c.base = c.restBase();
  const draw = t => c.animate(c.base.start + t);
  draw(0);
  assert.equal(c.bob, 0);
  draw(1000 * 5 / 6);
  assert.equal(c.bob, -4);
  draw(1100);
  const height = c.bob;
  c.waveUntil = c.base.start + 2200;
  draw(1100);
  assert.equal(c.bob, height);
  draw(1450);
  assert.match(c.p.cel, /^wave[12]$/);
  c.thinking = true;
  draw(2200);
  assert.equal(c.p.cel, 'think');
  c.thinking = false;
  draw(3000);
  draw(7301);
  assert.equal(c.p.cel, 'stand');
  assert.ok(c.p.armL < -.05 && c.p.longR === 1);
  draw(7660);
  assert.equal(c.p.cel, 'relaxed');
  assert.ok(Math.abs(c.p.armL) < .06);
  assert.deepEqual(c.p.echo, [0, 0]);
  draw(11601);
  assert.equal(c.p.cel, 'stand');
  assert.ok(c.p.armL >= -.34 && c.p.armL < 0 && c.p.longL === 1);
  assert.ok(c.p.armR > 0 && c.p.longR === 1);
  assert.deepEqual([c.sx,c.sy],[1,1]);
  draw(11960);
  assert.equal(c.p.cel, 'hands');
  draw(15901);
  draw(16260);
  assert.equal(c.p.cel, 'stand');
});

test('braking follows throw direction and stops at the desktop edge without locking a grab', () => {
  for (const dir of [-1, 1]) {
    const marks = [];
    const c = Object.assign(Object.create(Capri.prototype), {
      ...standing(), facing: 1, scale: .6, view: { w: 800, floor: 750 },
      pos: { x: dir > 0 ? 710 : 90, y: 744 }, place() {},
      fx: { speedMarks(...args) { marks.push(args); }, sparks() {} },
    });
    c.beginBrake(dir * 1450, 600, 0);
    c.advanceBrake(100);
    assert.ok(c.pos.x >= 54 && c.pos.x <= 746);
    assert.equal(Math.sign(c.pos.x - 400), dir);
    assert.equal(marks.length, 0);
    c.setStance('held');
    assert.equal(c.braking, null);
  }
});

test('petting holds each arm drawing for a resting frame and releases in reverse', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    ...standing(), facing: 1, sprite: { prepare() {} },
  });
  c.base = c.restBase();
  const draw = t => c.animate(c.base.start + t);
  draw(0);
  c.pet = { since: 1 };
  draw(1);
  const first = c.p.armL;
  draw(35);
  assert.equal(c.p.armL, first);
  draw(70);
  const middle = c.p.armL;
  assert.ok(middle < first);
  draw(100);
  assert.equal(c.p.cel, 'relaxed');
  draw(300);
  assert.equal(c.p.cel, 'relaxed');
  draw(350);
  assert.equal(c.p.cel, 'relaxed');
  c.pet = null;
  draw(500);
  assert.equal(c.p.longL, 1);
  draw(850);
  assert.equal(c.p.cel, 'stand');
  assert.equal(c.p.longL, 1);
});

test('dance preparation and drawing honour interaction priority', async () => {
  const {canPrepareDance, canShowDance} = await import('../src/renderer/js/activity-policy.mjs');
  const idle = {musicDance:{manual:true}, stance:'stand', mode:'idle'};
  assert.ok(canShowDance(idle, 0, true));
  assert.ok(canShowDance({...idle, pet:{since:0}}, 500, false));
  assert.ok(canShowDance({...idle, pet:{since:0}, musicDance:{manual:false}}, 500, false));
  assert.equal(canShowDance({...idle, pet:{since:100}}, 500, false), false);
  for (const blocker of ['dragging','gameActive','braking','memeEyes','speaking','crossing','hidden']) {
    const busy = {...idle, [blocker]:true};
    assert.equal(canPrepareDance(busy, false), false, blocker);
    assert.equal(canShowDance(busy, 0, false), false, blocker);
  }
  assert.equal(canShowDance({...idle, musicDance:{manual:false}}, 0, true), false);
  assert.equal(canShowDance({...idle, mode:'work'}, 0, false), true);
  assert.equal(canShowDance({...idle, mode:'work', busy:true}, 0, false), false);
  assert.equal(canShowDance({...idle, mode:'work', musicDance:{manual:false}}, 0, false), false);
});

test('missing dance textures trigger a reload instead of a phrase break', () => {
  const sprite = {textureLimit:15,textures:new Map(),trimTextures(){}};
  const dance = new MusicDance(sprite, 0, {manual:true});
  dance.active = {start:0, period:750, limit:4};
  dance.request = new AbortController();
  assert.equal(dance.pose(200, true), null);
  assert.equal(dance.due, 200);
  assert.equal(dance.request, null);
  assert.equal(sprite.textureLimit, 4);
});

test('stopping a dance mid-preparation releases its texture reservation', async () => {
  const sprite = {textureLimit:4, textures:{has:()=>true}, gl:{isContextLost:()=>false},
    trimTextures(){ this.trimmed = true; }};
  const dance = new MusicDance(sprite, 0, {manual:true});
  const pending = dance.prepare();
  assert.ok(sprite.textureLimit > 4);
  dance.stop(1);
  await pending;
  assert.equal(sprite.textureLimit, 4);
  assert.equal(sprite.trimmed, true);
  assert.equal(dance.active, null);
  assert.equal(dance.request, null);
});
