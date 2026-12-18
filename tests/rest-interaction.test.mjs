import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 16);
const { Capri } = await import('../src/renderer/js/capri.js');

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
    restFig: { x: 500, y: 450, k: 0.6 / 3.46, side },
    p: { alpha: 0, sparkle: 1 }, petRefuseUntil: 0, pet: null,
    voice: { play() {} }, fx: { hearts() {} }, perform() {},
  });
  return capri;
}

test('resting art stays clickable when the standing sprite is invisible, in both directions', () => {
  for (const side of [1, -1]) {
    const c = resting(side), h = c.head();
    assert.ok(c.hit(h.x, h.y));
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

const { LEDGE_REST } = await import('../src/renderer/js/rest-poses.js');

test('new ledge pose head and hanging limbs stay interactive in both directions', () => {
  for (const side of [1, -1]) {
    const c = resting(side);
    Object.assign(c.restFig, { layout: LEDGE_REST, k: c.scale / LEDGE_REST.unit });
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

test('both ledge poses fit inside their window and follow the ledge', () => {
  for (const layout of [undefined, LEDGE_REST]) {
    const c = resting();
    c.lounge = { layout }; c.perch = { id: 'window' };
    c.view = { w: 1000 }; c.pos = { x: 300, y: 600 };
    const win = { id: 'window', x: 250, w: 500 };
    c.perchWin = () => win;
    const a = c.restSpot();
    c.pos.y += 50;
    assert.equal(c.restSpot().y, a.y + 50);
    const width = (layout?.w || 1474) * c.restK();
    assert.ok(a.x - width / 2 >= win.x);
    assert.ok(a.x + width / 2 <= win.x + win.w);
  }
});

test('(v88) a missing strip falls back to her old way of lying (the cut-out with her legs swinging is back)', async () => {
  const { reducedMotion } = await import('../src/renderer/js/util.js');
  reducedMotion.setting = 'reduced';
  try {
    for (const loaded of [false, true]) {
      const c = resting();
      c.restFig = null; c.lounge = null; c.view = { w: 1000 };
      c.fx.prepareLedge = async () => loaded;
      let selected;
      c.fx.lying = (options) => { selected = options.pose; return {}; };
      c.place = () => {}; c.restLoop = () => {};
      await c.lieDown({ pose: 'ledge' });
      assert.equal(selected, loaded ? 'ledge' : 'classic');
      assert.equal(c.restFig.layout === LEDGE_REST, loaded);
    }
  } finally { reducedMotion.setting = 'auto'; }
});


const { LEDGE_GLITCH, ledgeFrame, tintLedgePixels } = await import('../src/renderer/js/rest-poses.js');

test('teleport entry plays every supplied glitch frame once, then loops the idle strip', () => {
  const start = 1000;
  for (let frame = 0; frame < 10; frame++) {
    assert.deepEqual(ledgeFrame(start + (frame + 0.5) * LEDGE_GLITCH.frameMs, start, false, true), { glitch: true, frame });
  }
  const end = start + 10 * LEDGE_GLITCH.frameMs;
  assert.deepEqual(ledgeFrame(end, start, false, true), { glitch: false, frame: 0 });
  assert.deepEqual(ledgeFrame(end + 59 * 1000 / 12 + 1, start, false, true), { glitch: false, frame: 0 });
  assert.deepEqual(ledgeFrame(start + 100, start, true, true), { glitch: false, frame: 0 });
  assert.deepEqual(ledgeFrame(start + 100, null, false, true), { glitch: false, frame: 0 });
  assert.deepEqual(ledgeFrame(start + 100, start, false, false), { glitch: false, frame: 1 });
});

test('rose grading preserves green eyes, violet, white, ink, and alpha', () => {
  const values = [255, 0, 65, 255, 0, 255, 112, 255, 122, 61, 255, 255, 255, 244, 246, 255, 8, 7, 11, 255, 255, 0, 65, 0];
  const result = tintLedgePixels(new Uint8ClampedArray(values));
  assert.ok(result[1] > values[1]); assert.ok(result[2] > values[2]);
  assert.equal(result[0], 255); assert.equal(result[3], 255);
  assert.deepEqual([...result.slice(4)], values.slice(4));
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
