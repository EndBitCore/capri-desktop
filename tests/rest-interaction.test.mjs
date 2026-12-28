import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 16);
const { Capri } = await import('../src/renderer/js/capri.js');
const { FxLayer } = await import('../src/renderer/js/fx.js');

test('dizzy stars stay visible near the screen edge and survive a landing on a ledge', () => {
  const c = Object.assign(Object.create(Capri.prototype), { p: {}, rapidStars: { life: 3200 } });
  c.setStance('sit', { perch: { id: 'editor', dx: 200 } });
  assert.equal(c.rapidStars.life, 3200);
  const stars = [];
  const fx = Object.assign(Object.create(FxLayer.prototype), {
    size: { w: 800, h: 600 }, ctx: { save() {}, restore() {} },
    sparkle: (x, y, radius) => stars.push({ x, y, radius }),
  });
  fx.draw({ type: 'dizzy', born: 0, life: 3200, phase: 0, at: () => ({ x: 1, y: 1 }) }, .1, .016, 320);
  assert.equal(stars.length, 3);
  assert.ok(stars.every(({ x, y, radius }) => x >= radius && y >= radius && x + radius <= 800 && y + radius <= 600));
});

test('right press opens the menu once even when contextmenu arrives after a long hold',()=>{
 const previous=globalThis.window,events=new Map();let opened=0;
 globalThis.window={addEventListener:(name,fn)=>{const list=events.get(name)||[];list.push(fn);events.set(name,list);}};
 try{
  const capri=Object.create(Capri.prototype);capri.hit=()=>true;capri.onMenu=()=>opened++;
  capri.bindPointer();
  const event={button:2,clientX:10,clientY:20,target:{closest:()=>false},preventDefault(){}};
  const fire=name=>events.get(name)?.forEach(fn=>fn(event));
  fire('mousedown');assert.equal(opened,1);fire('contextmenu');assert.equal(opened,1);
  fire('mousedown');fire('contextmenu');assert.equal(opened,2);
  capri.hit=()=>false;fire('mousedown');fire('contextmenu');assert.equal(opened,2);
 }finally{globalThis.window=previous;}
});

function resting(side = 1) {
  const capri = Object.create(Capri.prototype);
  Object.assign(capri, {
    scale: 0.6, pos: { x: 500, y: 600 }, facing: side, stance: 'sit',
    restFig: { x: 500, y: 450, k: 0.6 / STRETCH_REST.unit, side, layout: STRETCH_REST },
    p: { alpha: 0, sparkle: 1 }, petRefuseUntil: 0, pet: null,
    voice: { play() {} }, fx: { hearts() {} }, perform() {},
  });
  return capri;
}

test('resting art stays clickable when the standing sprite is invisible, in both directions', () => {
  for (const side of [1, -1]) {
    const c = resting(side), h = c.head();
    assert.ok(c.hit(h.x, h.y));
    assert.ok(!c.hit(500, 510));
    c.perch = { id: 'taskbar' }; c.view = { floor: 450 };
    assert.ok(!c.hit(500, 451));
    assert.ok(!c.hit(500, 300));
  }
});

test('stroking the resting head keeps eyes and face unchanged without emitting hearts', async () => {
  for (const side of [1, -1]) {
    const c = resting(side), h = c.head();
    let hearts = 0;
    c.fx.hearts = () => hearts++;
    for (const dx of [-20, 20, -20, 20, -20]) c.stroke(h.x + dx, h.y - 15);
    assert.ok(!c.restFig.petted);
    assert.equal(hearts, 0);
    // Mouth animation remains independent from petting.
    c.restFig.face = 1;
    assert.ok(!c.restFig.petted);
    c.unpet();
    assert.ok(!c.restFig.petted);
    assert.equal(c.pet, null);
  }
});

test('stroking the legs does not count as head petting', () => {
  const c = resting();
  for (const dx of [-20, 20, -20, 20, -20]) c.stroke(350 + dx, 420);
  assert.equal(c.pet, null);
  assert.ok(!c.restFig.petted);
});

test('click and menu outside the standing canvas reach the resting figure; panel controls do not', () => {
  const events = new Map();
  globalThis.window = { addEventListener: (name, fn) => events.set(name, fn) };
  const c = resting();
  c.spritePoint = () => ({ x: 100, y: 100 });
  let clicks = 0, menus = 0;
  c.onClick = () => clicks++;
  c.onMenu = () => menus++;
  c.bindPointer();
  const h = c.head();
  const event = { button: 0, clientX: h.x, clientY: h.y, target: { closest: () => null }, preventDefault() {} };
  events.get('mousedown')(event);
  events.get('mouseup')();
  assert.equal(clicks, 1);
  events.get('contextmenu')(event);
  assert.equal(menus, 1);
  const control = { ...event, target: { closest: () => ({}) } };
  events.get('mousedown')(control);
  events.get('mouseup')();
  events.get('contextmenu')(control);
  assert.equal(clicks, 1);
  assert.equal(menus, 1);
});

const { LEDGE_POSES, STRETCH_REST } = await import('../src/renderer/js/rest-poses.js');

test('new ledge pose head and hanging limbs stay interactive in both directions', () => {
  for (const side of [1, -1]) {
    const c = resting(side);
    Object.assign(c.restFig, { layout: LEDGE_POSES.long, k: c.scale / LEDGE_POSES.long.unit });
    const h = c.head();
    assert.ok(c.hit(h.x, h.y));
    for (const dx of [-15, 15, -15, 15, -15]) c.stroke(h.x + dx, h.y - 10);
    assert.ok(c.pet?.since, 'strokes are recognized');
    assert.ok(!c.restFig.petted, 'no lid overlay');
    c.unpet();
    assert.ok(c.hit(c.restFig.x, c.restFig.y + 20));
    c.perch = { id: 'taskbar' }; c.view = { floor: c.restFig.y };
    assert.ok(!c.hit(c.restFig.x, c.restFig.y + 20), 'taskbar stays clickable');
  }
});

test('all ledge poses fit inside their window and follow the ledge', () => {
  for (const layout of Object.values(LEDGE_POSES)) {
    const c = resting();
    c.lounge = { layout }; c.perch = { id: 'window' };
    c.view = { w: 1000 }; c.pos = { x: 300, y: 600 };
    const win = { id: 'window', x: 250, w: 500 };
    c.perchWin = () => win;
    const a = c.restSpot();
    c.pos.y += 50;
    assert.equal(c.restSpot().y, a.y + 50);
    const width = layout.w * c.restK();
    assert.ok(a.x - width / 2 >= win.x);
    assert.ok(a.x + width / 2 <= win.x + win.w);
  }
});

test('only decoded rest artwork can replace the seated pose', async () => {
  const { reducedMotion } = await import('../src/renderer/js/util.js');
  reducedMotion.setting = 'reduced';
  try {
    for (const loaded of ['stretch', 'long', 'knees', undefined]) {
      const c = resting();
      c.restFig = null; c.lounge = null; c.view = { w: 1000 };
      c.p.alpha = 1;
      c.fx.prepareLedge = async () => Boolean(loaded);
      let selected;
      c.fx.lying = (options) => { selected = options.pose; return {}; };
      c.place = () => {}; c.restLoop = () => {};
      await c.lieDown({ pose: loaded });
      assert.equal(selected, loaded);
      if (loaded) assert.equal(c.restFig.layout, LEDGE_POSES[loaded]);
      else { assert.equal(c.p.alpha, 1); assert.equal(c.lounge, null); }
    }
  } finally { reducedMotion.setting = 'auto'; }
});

test('wandering can peek around clear windows from standing, sitting and lying and respects manual placement', () => {
  const c = resting();
  const visits = [];
  c.view = {w:1200,floor:900};
  c.windows = {wins:[{id:5,x:300,y:300,w:500,h:400}]};
  Object.assign(c, { wander: true, nextPeek: 0, peek: side => visits.push(side), flourish() {} });
  c.lounge = { art: true };
  c.wanderStep();
  c.lounge = null;
  c.nextPeek = 0;
  c.wanderStep();
  c.stance = 'stand';
  c.nextPeek = 0;
  c.wanderStep();
  assert.equal(visits.length, 3);
  assert.notEqual(visits[0], visits[1]);
  assert.notEqual(visits[1], visits[2]);
  assert.ok(c.nextPeek >= performance.now() + 134000);
  Object.assign(c, { manuallyPlaced: true, placedUntil: Infinity, nextPeek: 0 });
  c.wanderStep();
  Object.assign(c, { manuallyPlaced: false, wander: false });
  c.wanderStep();
  assert.equal(visits.length, 3);
});

test('a seated pose follows new window coordinates smoothly and ignores transient missing bounds', () => {
  const c = resting();
  const win = { id: 'editor', x: 250, y: 380, w: 500, h: 300 };
  let falls = 0;
  Object.assign(c, { perch: { id: win.id, dx: 250 }, view: { w: 1400, h: 900, floor: 860 }, fall: () => falls++ });
  c.pos = c.seat(win, c.perch.dx);
  c.setWindows({ wins: [win] }, 0);
  const moved = { ...win, x: 370, y: 420 };
  c.setWindows({ wins: [moved] }, 40);
  const target = c.seat(moved, c.perch.dx);
  assert.equal(c.pos.x, 500);
  c.advanceSeat(56);
  assert.ok(c.pos.x > 500 && c.pos.x < target.x);
  assert.ok(c.restSpot().x < target.x);
  for (let now = 72; now <= 240 && c.seatMotionAt != null; now += 16) c.advanceSeat(now);
  assert.deepEqual(c.pos, target);
  c.setWindows({ wins: [] }, 300);
  c.setWindows({ wins: [moved] }, 364);
  assert.equal(falls, 0);
  c.setWindows({ wins: [] }, 400);
  c.setWindows({ wins: [] }, 520);
  assert.equal(falls, 1);
});

 test('automatic home uses the taskbar only when its ledge exists',async()=>{
 const c=Object.create(Capri.prototype),calls=[];
 Object.assign(c,{restOn:'auto',view:{w:1920,h:1080,floor:1040},stance:'stand',spot:()=>({x:1800,y:900}),teleport:async p=>calls.push(['corner',p]),sitOn:async seat=>calls.push(['taskbar',seat.win.id])});
 await c.goHome();assert.equal(calls.at(-1)[0],'taskbar');
 c.view.floor=1080;await c.goHome();assert.equal(calls.at(-1)[0],'corner');
 c.view.floor=1078;await c.goHome();assert.equal(calls.at(-1)[0],'corner');
 c.view.floor=1040;await c.goHome();assert.equal(calls.at(-1)[0],'taskbar');
 });

test('RADIOPORT does not prevent resting on the taskbar',async()=>{
 const capri=Object.create(Capri.prototype);
 const player={id:'radio',x:1350,y:820,w:280};
 Object.assign(capri,{playerLedge:player,restOn:'taskbar',stance:'stand',view:{w:1920,h:1080,floor:1040},spot:()=>({x:1,y:2}),teleport:p=>p,sitOn:seat=>seat});
 assert.equal(capri.restOnTaskbar(),true);
 assert.equal((await capri.goHome()).win.id,'taskbar');
 assert.equal(capri.perchWin('radio'),player);
 capri.playerLedge=null;
 assert.equal(capri.restOnTaskbar(),true);
});

test('manual placement prevents repeated idle returns to taskbar and player', async () => {
  const capri = Object.assign(Object.create(Capri.prototype), {
    manuallyPlaced: true, restOn: 'taskbar', stance: 'stand', wander: true,
    flourish() {}, sitOn() { assert.fail('unexpected automatic seating'); },
    teleport() { assert.fail('unexpected teleport'); }
  });
  await capri.goHome();
  capri.playerLedge = {id:'radio', w:300};
  await capri.goHome();
  capri.wanderStep();
});

test('idle seats vary across open windows and along each window ledge', () => {
  const wins = [
    { id: 'one', x: 100, y: 480, w: 500, h: 300, max: false },
    { id: 'two', x: 700, y: 520, w: 600, h: 360, max: false },
  ];
  const c = Object.assign(Object.create(Capri.prototype), {
    windows: { wins, fg: 'one' }, view: { w: 1600, h: 1080, floor: 1000 }, scale: 1,
    covered: () => false,
  });
  const original = Math.random;
  try {
    Math.random = () => 0;
    const first = c.pickSeat();
    Math.random = () => 0.99;
    const second = c.pickSeat();
    assert.equal(first.win.id, 'one');
    assert.equal(second.win.id, 'two');
    assert.ok(first.dx < wins[0].w * 0.7);
    assert.ok(second.dx > wins[1].w * 0.3);
  } finally { Math.random = original; }
});

test('idle updates preserve the wandering deadline and manual placement expires', () => {
  const capri = Object.assign(Object.create(Capri.prototype), {
    mode:'idle', nextMove:123, manuallyPlaced:true, placedUntil:0, wander:true,
    stance:'stand', pickSeat:()=>null, spot:()=>({}), teleport(){}, peek(){}, flourish(){}
  });
  capri.setMode('idle');
  assert.equal(capri.nextMove,123);
  capri.wanderStep();
  assert.equal(capri.manuallyPlaced,false);
});

test('a short action delays resting without resetting the seated deadline', () => {
  for (const id of ['taskbar', 'window']) {
    let calls = 0;
    const c = Object.assign(Object.create(Capri.prototype), {
      p: {}, view: { h: 960, floor: 920 }, systemIdle: 12000,
      manuallyPlaced: true, wander: false, lieDown() { calls++; },
    });
    c.setStance('sit', { perch: { id, dx: 360 } });
    const at = c.restAt;
    assert.equal(c.restWhenFree(at - 1), false);
    c.act = { player: { name: 'look' } };
    assert.equal(c.restWhenFree(at + 1), false);
    c.act = null;
    assert.equal(c.restWhenFree(at + 50), true);
    assert.equal(c.restWhenFree(at + 51), false);
    assert.equal(calls, 1);
  }
});

test('a manual drop keeps Capri at the same x and only seats her on a visible taskbar', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    manuallyPlaced: true, restOn: 'auto', wander: false, stance: 'stand', mode: 'idle',
    view: { w: 1600, h: 960, floor: 960 }, pos: { x: 580, y: 954 }, scale: 1.05,
    lastActivity: 500, restAt: 12500, nextHome: 0, systemIdle: 12000, p: {},
    teleport(to, options) { this.pos = to; this.setStance(options.stance, options); },
  });
  assert.equal(c.restWhenFree(12499), false);
  assert.equal(c.restWhenFree(12500), false);
  assert.equal(c.stance, 'stand');
  assert.equal(c.pos.x, 580);
  c.view.h += 40;
  c.updateSystemIdle(0);
  assert.equal(c.restWhenFree(12500), false);
  c.updateSystemIdle(12);
  assert.equal(c.restWhenFree(12500), true);
  assert.equal(c.stance, 'sit');
  assert.equal(c.lostTaskbar(), false);
  assert.equal(c.pos.x, 580);
  c.lounge = { layout: LEDGE_POSES.long };
  assert.deepEqual(c.restSpot(), { x: 580, y: 961 });
});

test('resting drawing stays centred without shrinking on narrow windows', () => {
  const c = Object.assign(Object.create(Capri.prototype), {
    view: { w: 1600 }, scale: 1.4, pos: { x: 530, y: 700 }, perch: { id: 8 },
    windows: { wins: [{ id: 8, x: 300, w: 330 }] }, lounge: { layout: LEDGE_POSES.long },
  });
  const w = c.restK() * LEDGE_POSES.long.w;
  assert.equal(w, 1.4 / LEDGE_POSES.long.unit * LEDGE_POSES.long.w);
  assert.ok(Math.abs(c.restSpot().x - 465) < .001);
});
