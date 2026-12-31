'use strict';
// Offline WebGL regression check. Optional argument: output PNG of the actual rendered poses.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'capri-sprites-')));
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

async function checkSprites(baseURL, renderOnly) {
  // The fixture omits app.js, including its startup completion callback.
  document.documentElement.classList.remove('starting');
  const { CEL, loadCel } = await import(baseURL + 'cels.js');
  const { SpriteRenderer } = await import(baseURL + 'sprite.js');
  const { NEUTRAL } = await import(baseURL + 'acting.js');
  const { installClickEffect } = await import(baseURL + 'cursor-click.js');
  let dispatch, enabled = false;
  const motion = { matches: false };
  installClickEffect({ onCommand: handler => { dispatch = handler; } }, () => enabled, motion);
  const click = () => dispatch({ name: 'cursorClick', x: 128, y: 120 });
  const flash = () => document.querySelector('[data-click-effect]');
  const canvas = document.createElement('canvas');
  const sprite = new SpriteRenderer(canvas, await loadCel('stand'));
  const poses = [
    ['stand'], ['hands'], ['think'], ['wave1', 1], ['wave2', 1], ['nice'],
    ['relaxed'], ['fold', 5], ['seat'], ['edge'], ['top'], ['afk'],
    ['carry'], ['spin'], ['stretch-standing'], ['stretch-standing', 0, { stretchFrame: 1 }],
    ['stretch-standing', 0, { stretchFrame: 2, heelLift: 11, spineLift: 5 }],
  ];
  const sheet = document.createElement('canvas');
  sheet.width = 6 * 256;
  sheet.height = 4 * 462 + 490;
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  const base = { ...NEUTRAL, alpha: 1, seed: 1, boil: 0, sit: 0, sparkle: 1, glitch: 0,
    glitchSeed: 0, split: 0, collapse: 0, dissolve: 0, sil: [0,0,0], silAmount: 0, misreg: [0,0] };
  for (const [i, [name, expression = 0, motion]] of poses.entries()) {
    const image = await loadCel(name);
    if (!image) throw Error('Missing ' + name);
    const art = CEL[name];
    if (image.width !== art.width + (art.face ? art.face[2] + 16 : 0) || image.height < art.height) throw Error('Bad sheet ' + name);
    if (!sprite.textures.has(name)) sprite.upload(name, image);
    sprite.resize(1);
    sprite.draw({ ...base, cel: name, expression, ...motion });
    const x = i % 6 * 256, y = name === 'stretch-standing' ? 4 * 462 + 28 : Math.floor(i / 6) * 462;
    ctx.drawImage(canvas, x - 138, y - 40, 532, 532);
    const data = ctx.getImageData(x, y, 256, 440).data;
    let count = 0;
    for (let j = 3; j < data.length; j += 4) if (data[j] > 64) count++;
    if (count < 500 || sprite.gl.getError() || sprite.textures.size > 6) throw Error('Invalid render ' + name);
    if (art.face) {
      sprite.closeUp(100, art.faceY - 20, 48, 160);
      const frames = new Set();
      for (const n of [0, .5, 1, 2, 2.5, 3, 4, 4.5, 5]) {
        sprite.draw({ ...base, cel: name, expression: n });
        frames.add(canvas.toDataURL());
      }
      if (frames.size !== 9) throw Error('Missing expression ' + name);
    }
  }
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#555569';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  if (renderOnly) return { png: sheet.toDataURL(), webgl2: sprite.mipmaps, poses: Object.keys(CEL).length };
  click();
  if (flash()) throw Error('Disabled click effect appeared');
  enabled = true;
  click();
  if (!flash() || flash().style.pointerEvents !== 'none') throw Error('Click effect missing or obstructing clicks');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (!flash()?.style.opacity) throw Error('Click animation did not start');
  enabled = false;
  await new Promise(resolve => requestAnimationFrame(resolve));
  if (flash()) throw Error('Click effect stayed visible after disabling');
  motion.matches = true;
  enabled = true;
  click();
  await new Promise(resolve => setTimeout(resolve, 400));
  if (flash()) throw Error('Reduced click effect did not expire');
  const { Capri } = await import(baseURL + 'capri.js');
  const { reducedMotion } = await import(baseURL + 'util.js');
  reducedMotion.setting = 'full';
  const root = document.createElement('div'), live = document.createElement('canvas');
  document.body.append(root);
  root.append(live);
  const { FxLayer } = await import(baseURL + 'fx.js');
  const { loadWindowCels } = await import(baseURL + 'window-cels.mjs');
  await Promise.all(Object.values(loadWindowCels()).flat().map(img => img.decode()));
  const { windowArrival, sharpExit } = await import(baseURL + 'window-effects.mjs');
  const shell = document.createElement('div');
  document.body.append(shell);
  let release, reveals = 0;
  const ready = new Promise(resolve => { release = resolve; });
  const open = () => windowArrival(shell, {sound:false, reduced:()=>false, ready,
    onReady:()=>{ reveals++; }});
  open();
  const tint = () => document.querySelectorAll('svg.window-red-reveal');
  if (!shell.style.filter.includes('capri-tint-')) throw Error('Missing opening tint');
  open();
  if (tint().length !== 1 || reveals) throw Error('Overlapping browser tints');
  release();
  // The default reveal takes 650 ms plus two paint frames and its cleanup.
  const revealDeadline = performance.now() + 1800;
  while (!reveals && performance.now() < revealDeadline) await new Promise(resolve=>setTimeout(resolve,30));
  if (shell.style.filter || tint().length || reveals !== 1) throw Error('Opening tint stuck ' + [shell.style.filter, tint().length, reveals]);
  // Exercise the reveal handler without shutting down the live audio channel.
  const pagehide = window.addEventListener;
  let finishReveal;
  window.addEventListener = function (type, handler, ...args) {
    if (type === 'pagehide') finishReveal = handler;
    return pagehide.call(this, type, handler, ...args);
  };
  try { open(); } finally { window.addEventListener = pagehide; }
  finishReveal();
  if (tint().length || reveals !== 2) throw Error('Opening tint survived pagehide');
  let closed = false;
  sharpExit(shell,()=>{closed=true;},{sound:false});
  if (!shell.style.filter.includes('capri-tint-')) throw Error('Missing closing tint');
  await new Promise(resolve=>setTimeout(resolve,350));
  if (!closed || shell.style.filter || tint().length) throw Error('Closing tint stuck');
  shell.remove();
  const fx = new FxLayer(document.createElement('canvas'));
  fx.resize(900, 750);
  Object.assign(fx, { crackle() {}, burst() {}, bolt() {} });
  const pet = new Capri({ root, canvas: live, image: await loadCel('stand'), fx, voice: { play() {} } });
  // Drive the idle gesture explicitly so slow software rendering cannot start it mid-test.
  pet.nextStretch = Infinity;
  for (const [name, art] of Object.entries(CEL)) {
    const drawing = await loadCel(name);
    if (!drawing) throw Error('Missing ' + name);
    const mask = pet.buildAlphaMap(drawing, art);
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 420;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(drawing, 0, 0, art.width, art.height, ...art.rect);
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < rgba.length / 4; i++) {
      if (Boolean(mask[i >>> 3] & (1 << (i & 7))) !== (rgba[i * 4 + 3] > 40)) throw Error('Mask mismatch: ' + name);
    }
  }
  console.log('Verified masks for', Object.keys(CEL).length, 'cels');
  pet.wander = false;
  pet.frameMs = 1000 / 60;
  pet.restOn = 'corner';
  function verify(expected) {
    pet.drawFrame();
    const h = pet.head();
    if (pet.sprite.current !== expected || !pet.hit(h.x, h.y) || pet.sprite.gl.getError()) {
      throw Error('Unexpected pose or missed face: ' + expected + ' / ' + pet.sprite.current + ' requested ' + pet.p.cel + ' loaded ' + [...pet.sprite.textures.keys()]);
    }
  }
  for (const scale of [.45, .6, .8, 1, 1.5]) {
    pet.setScale(scale);
    if (live.style.height !== Math.round(532 * scale) + 'px') throw Error('Scale depends on source image');
    verify('stand');
  }
  pet.setScale();
  await pet.sprite.prepare('stretch-standing');
  pet.nextStretch = 0;
  for (const [elapsed, frame] of [[0, 0], [400, 1], [1100, 2], [2250, 1], [2550, 0]]) {
    if (elapsed) pet.stretchStart = performance.now() - elapsed;
    verify('stretch-standing');
    if (pet.p.stretchFrame !== frame) throw Error('Wrong stretch frame at ' + elapsed);
  }
  pet.stretchStart = performance.now() - 2800;
  verify('stand');
  pet.nextStretch = 0;
  verify('stretch-standing');
  pet.memeEyes = true;
  verify('stand');
  pet.memeEyes = false;
  if (pet.stretchStart != null) throw Error('Stretch survived a reaction');
  pet.nextStretch = Infinity;
  pet.setView(900, 750, 710);
  pet.pos = { x: 450, y: pet.floor };
  pet.nextBlink = performance.now() + 30000;
  ctx.globalCompositeOperation = 'source-over';
  const side = parseInt(live.style.height, 10);
  const capture = x => ctx.drawImage(live, x - Math.round(side / 2), 3 * 462 + 80, side, side);
  verify('stand');
  capture(140);
  pet.override = { tilt: 6, head: .16, sx: .96, sy: 1.03 };
  for (const facing of [1, -1]) {
    pet.facing = facing;
    verify('stand');
    if (live.style.transform) throw Error('A second CSS rotation would blur this drawing');
    const center = pet.screenPoint(120, 210), head = pet.head();
    const d = live.width / 2;
    const px = Math.round(d + (head.x - center.x) * devicePixelRatio);
    const py = Math.round(d - (head.y - center.y) * devicePixelRatio);
    const pixels = new Uint8Array(4);
    pet.sprite.gl.readPixels(px, py, 1, 1, pet.sprite.gl.RGBA, pet.sprite.gl.UNSIGNED_BYTE, pixels);
    if (!pixels[3]) throw Error('Rotated drawing missed the face anchor');
    capture(facing === 1 ? 412 : 684);
  }
  pet.override = null;
  pet.facing = 1;
  const anchor = { x: 125, y: 380 };
  await pet.sprite.prepare('carry');
  pet.pickUp({ x: 450, y: 520, at: anchor });
  const arms = [];
  for (const ms of [0, 90, 180, 270]) {
    pet.drawFrame(pet.heldAt + ms);
    if (pet.sprite.current !== 'carry') throw Error('Missing pickup drawings');
    arms.push(pet.p.armL);
  }
  if (arms.some(a => a !== 0)) throw Error('Arms moved during capture');
  const start = pet.heldAt;
  pet.track = [{ x: 100, y: 300, t: start }, { x: 380, y: 300, t: start + 40 }];
  pet.behave(start + 40);
  pet.drawFrame(start + 41);
  const pivot = pet.screenPoint(anchor.x, anchor.y);
  if (!(pet.tilt > 0 && pet.tilt < 20) || Math.hypot(pivot.x - 450, pivot.y - 520) > .01) throw Error('Lost upright grip');
  const reactions = [];
  pet.onHeld = phase => reactions.push(phase);
  for (let t = 80; t <= 2240; t += 40) {
    const x = t % 80 ? 100 : 380;
    pet.track = [{ x: 480 - x, y: 300, t: start + t - 40 }, { x, y: 300, t: start + t }];
    pet.behave(start + t);
  }
  if (!pet.rapidStars || reactions.join() !== 'dizzy') throw Error('Shaking did not produce one dizzy reaction');
  pet.drawFrame(start + 2240);
  if (pet.sprite.current !== 'carry') throw Error('Lost carry pose');
  pet.dragging = pet.manuallyPlaced = false;
  pet.setStance('stand');
  pet.pos = { x: 450, y: pet.floor };
  pet.drop();
  verify('stand');
  if (!pet.rapidStars || !pet.recovery) throw Error('Lost stars after release');
  const end = pet.recovery.shake;
  pet.animate(end - 2000);
  if (!pet.tilt || Math.abs(pet.tilt) > 2.21) throw Error('Bad dizzy sway');
  pet.behave(end + 85);
  pet.animate(end + 85);
  if (pet.rapidStars || !pet.p.head) throw Error('Missing head shake');
  pet.behave(end + 450);
  if (!pet.recovery?.returned || fx.items.filter(i => i.type === 'strike').length < 2) throw Error('Missing return flash');
  pet.behave(end + 550);
  verify('stand');
  pet.pos.y = pet.floor - 180;
  pet.rapidStars = pet.fx.dizzy(() => pet.head(), { life: 3200 });
  pet.drop();
  if (pet.pos.y !== pet.floor || !pet.recovery || pet.recovery.arrived ||
      !fx.items.some(i => i.type === 'travel')) throw Error('Missing lightning to floor');
  const arrival = pet.recovery.start;
  pet.animate(arrival - 1);
  if (pet.p.cel === 'dizzy') throw Error('Head hold before touchdown');
  pet.behave(arrival + 1);
  pet.animate(arrival + 1);
  if (pet.p.cel !== 'stand' || !pet.recovery.arrived) throw Error('Missing ground pose');
  pet.behave(arrival + 3800);
  const { Panel } = await import(baseURL + 'panel.js');
  const { Brain } = await import(baseURL + 'brain.js');
  const { Chat } = await import(baseURL + 'chat.js');
  const { linesFor } = await import(baseURL + 'lines.js');
  const host = {
    onChatDelta() {}, focusOverlay() {}, chatMemory: async () => [],
    chatStatus: async () => ({ ok: true, model: 'offline-test', tools: true }),
  };
  window.host = host;
  const panel = new Panel({ panel: document.getElementById('panel'), ticker: document.getElementById('ticker'), labels: linesFor('ru') });
  const brain = new Brain({ panel, host, lang: 'ru' });
  const chat = new Chat({ capri: pet, panel, host, brain, voice: pet.voice });
  pet.onMove = h => panel.setAnchor(h, pet.view);
  pet.onTeleport = phase => phase === 'start' ? panel.suspend() : panel.resume();
  pet.onThrown = () => panel.say({ kind: 'info', line: brain.t.thrown.feet[0], face: 'smug', hold: 2500 });
  await Promise.all(['spin'].map(name => pet.sprite.prepare(name)));
  pet.throwHer(75, -1570);
  verify('stand');
  const upward=pet.flight;
  for(let i=0;i<130 && pet.flight===upward && upward.v.y<0;i++)pet.updateFly(upward.last+17);
  if(upward.tumble || upward.arc || upward.v.y<0)throw Error('Vertical toss started a spin');
  verify('stand');
  pet.pickUp({x:450,y:460,at:anchor});
  pet.dragging=false;
  pet.setStance('stand');
  pet.pos = {x:150,y:pet.floor};
  pet.throwHer(1350, 120);
  verify('spin');
  let turned = false, blinked = false;
  const thrown = pet.flight;
  for (let i = 0; i < 180 && pet.flight; i++) {
    pet.updateFly(pet.flight.last + 17);
    if (!blinked && pet.flight?.cel === 'spin') {
      verify('spin');
      blinked = true;
    }
    if (thrown.arc >= 360) turned = true;
  }
  if (!turned || !blinked) throw Error('Sharp throw did not complete its turn');
  if (panel.suspended || !panel.visible || !panel.current.line || pet.busy || pet.stance !== 'stand') throw Error('Throw failed to release the dialog');
  verify('stand');
  const marks = fx.items.filter(i => i.type === 'speed-marks');
  if (marks.length || !pet.braking?.dx) throw Error('Unexpected flight/slide lightning or missing braking');
  const stop = pet.braking;
  pet.advanceBrake(stop.start + stop.duration / 2);
  if (Math.abs(pet.pos.x - stop.x - .75 * stop.dx) > .01) throw Error('Bad braking distance');
  pet.advanceBrake(stop.start + stop.duration + 300);
  if (pet.braking) throw Error('Braking failed to finish');
  pet.onThrown = null;
  panel.hide();
  // A fast horizontal impact must not bypass the crash just because vx is high.
  pet.pos = { x: 450, y: pet.floor };
  pet.throwHer(-1500, 0);
  const sideHit = pet.flight;
  sideHit.a = -90;
  sideHit.v.y = 500;
  const reach = pet.reachAt(sideHit.a);
  sideHit.c.y = pet.view.floor - 2 - reach.maxY;
  pet.onFloor(sideHit, reach);
  if (!sideHit.floorHit || !pet.squash || sideHit.cel !== 'spin') throw Error('Missing sideHit impact');
  pet.updateFly(sideHit.last + 55);
  if (pet.spin !== -90) throw Error('Missing hit stop');
  pet.pickUp({ x: 450, y: 460, at: anchor });
  if (pet.flight || pet.squash || pet.spin || panel.suspended) throw Error('Cannot catch during impact');
  pet.dragging = false;
  pet.setStance('stand');
  pet.pos = { x: 450, y: pet.floor };
  pet.p.glitch = pet.p.split = 0;
  let clicks = 0;
  pet.onClick = () => clicks++;
  const fire = (type, x, y, buttons, ctrlKey = false) => live.dispatchEvent(new MouseEvent(type, {
    bubbles: true, clientX: x, clientY: y, buttons, button: 0, ctrlKey,
  }));
  const target = { id: 'target', x: 530, y: 380, w: 300, h: 270 };
  pet.setWindows({ wins: [target, { ...target, id: 'covered' }] });
  pet.drawFrame();
  const grip = pet.head();
  fire('mousedown', grip.x, grip.y, 1, true);
  fire('mousemove', 860, 535, 1, true);
  if (!pet.dragging || pet.stance !== 'held' || fx.items.some(i => i.type === 'miniBolt'))
    throw Error('Full-size grip should ignore Ctrl');
  window.dispatchEvent(new Event('blur'));
  const { Chip } = await import(baseURL + 'chip.js');
  const chip = new Chip(document.createElement('canvas'));
  chip.place(1100, 750);
  chip.setAt(220, 450);
  chip.visible = true;
  chip.onDrag = ({phase, from, to}) => {
    if (phase === 'start') fx.miniBolt(() => chip.lightningHead());
    if (phase === 'move') fx.miniWindowPass(pet, from, to);
  };
  chip.dragTo(350, 520);
  chip.updateDrag(performance.now());
  chip.dragTo(850, 520);
  chip.updateDrag(performance.now());
  const zaps = fx.items.filter(i => i.type === 'miniInterference');
  if (zaps.length !== 1 || zaps[0].rect()?.id !== target.id) throw Error('Expected one combined mini window effect');
  fx.jolt(() => target);
  fx.windowOpen(pet, target.id);
  fx.windowClose(target);
  for (const effect of fx.items.filter(i => ['jolt','windowOpen','windowClose','miniInterference'].includes(i.type))) {
    for (let n = 0; n < effect.frames; n++) {
      const t = (n+.5)/effect.frames;
      fx.draw(effect, t, .016, effect.born + t*effect.life);
    }
  }
  chip.hide();
  pet.setWindows({ wins: [] });
  pet.pos = { x: 450, y: pet.floor };
  pet.setStance('stand');
  for (let i = 0; i < 4; i++) {
    pet.drawFrame();
    const h = pet.head();
    const returning = i === 0 && pet.arrive({ x: 120, y: pet.floor }, { fromHead: h });
    fire('mousedown', h.x, h.y, 1);
    fire('mousemove', h.x + 17, h.y - 32, 1);
    if (returning) await returning;
    if (!pet.dragging || pet.stance !== 'held') throw Error('Grab failed ' + i);
    window.dispatchEvent(new Event('blur'));
    if (pet.dragging || pet.pressed || pet.busy) throw Error('Lost release ' + i);
    for (let j = 0; j < 50 && pet.stance === 'fall'; j++) pet.updateFall(pet.lastFall + 25);
    if (pet.stance !== 'stand') throw Error('Interrupted fall ' + i);
  }
  pet.setStance('stand');
  verify('stand');
  const face = pet.head();
  fire('mousedown', face.x, face.y, 1);
  fire('mouseup', face.x, face.y, 0);
  if (clicks !== 1 || panel.suspended || pet.pressed) throw Error('Lost click after repeated grabs');
  pet.thinking = true;
  await pet.sprite.prepare('think');
  pet.drawFrame();
  verify('think');
  pet.thinking = false;
  pet.speaking = true;
  pet.mood = 'smug';
  await pet.sprite.prepare('hands');
  pet.drawFrame();
  verify('hands');
  pet.speaking = false;
  pet.mood = null;
  pet.setWindows({ wins: [target] });
  await pet.sitOn({ win: target, dx: 120 });
  if (pet.perch?.id !== target.id || fx.items.some(i => i.type === 'possess'))
    throw Error('Unexpected takeover on ordinary seating');
  verify('seat');
  await pet.sitOn({ win: pet.ledge(), dx: 360 });
  verify('seat');
  await pet.teleport(pet.spot('post'));
  pet.setWindows({wins:[{...target,x:285,y:300,w:330,h:300}]});
  for (const side of ['left', 'top', 'right']) {
    await pet.peek(side);
    verify(side === 'top' ? 'top' : 'edge');
    pet.setScale(.85);
    verify(side === 'top' ? 'top' : 'edge');
    await pet.unpeek();
    verify('stand');
  }
  reducedMotion.setting = 'reduced';
  await pet.peek('left');
  verify('edge');
  await pet.unpeek();
  verify('stand');
  reducedMotion.setting = 'full';
  if (!await fx.prepareLedge()) throw Error('Missing reclined artwork');
  const stretch = fx.lying({ pose: 'stretch', x: 430, y: 460, k: .22 });
  stretch.enter();
  const restFrames = new Set();
  const review = document.createElement('canvas');
  review.width=1040; review.height=900;
  const preview=review.getContext('2d');
  preview.fillStyle='#30293e'; preview.fillRect(0,0,1040,900);
  let index=0;
  for (const pose of ['stretch','long','knees']) {
    const item=fx.lying({pose,x:445,y:380,k:.30});
    item.enter();
    for (const tick of [0,49]) {
      fx.ctx.clearRect(0,0,900,750);
      fx.drawLedgeRest(item,item.entered+tick*1000/12+1);
      const d=devicePixelRatio;
      preview.drawImage(fx.canvas,185*d,193*d,520*d,293*d,index%2*520,Math.floor(index/2)*223,520,293);
      index++;
    }
    const counts = [0,1,2].map(amount => {
      item.density = () => amount;
      fx.drawLedgeRest(item, item.entered + 1);
      const data = item.cel.getContext('2d').getImageData(80, 0, 610, 490).data;
      let count = 0;
      for (let i=0; i<data.length; i+=4) if (data[i+1]>140 && data[i+2]>150 && data[i]>180) count++;
      return count;
    });
    if (!(counts[0] < counts[1] && counts[1] < counts[2])) throw Error('Glitter density: '+pose+' '+counts);
    item.stop();
  }
  for (const tick of [0, 312, 317, 321, 332, 346]) {
    fx.ctx.clearRect(0, 0, 900, 750);
    fx.drawLedgeRest(stretch, stretch.entered + tick * 1000 / 12 + 1);
    const k = devicePixelRatio;
    ctx.drawImage(fx.canvas, 250*k, 320*k, 360*k, 208*k, 540 + (restFrames.size % 2) * 484, 930 + Math.floor(restFrames.size / 2) * 149, 268, 149);
    if (tick===317||tick===321) preview.drawImage(fx.canvas,240*k,320*k,380*k,208*k,tick===321?520:0,636,520,285);
    restFrames.add(stretch.cel.toDataURL());
  }
  if (restFrames.size < 5) throw Error('Missing stretch drawings: '+restFrames.size);
  if (stretch.pose !== 'long') throw Error('Expected arms behind head after stretching');
  stretch.pose = 'stretch';
  const expressionCels = new Set();
  for (const tick of [0, 49]) {
    for (const face of [0, .5, 1]) {
      Object.assign(stretch, { face, talkLoop: true });
      fx.drawLedgeRest(stretch, stretch.entered + tick * 1000 / 12 + 1);
      const jaw = stretch.cel.getContext('2d').getImageData(485, 490, 114, 100);
      expressionCels.add(jaw.data.join(','));
    }
  }
  if (expressionCels.size !== 6) throw Error('KO mouth or blink did not change');
  stretch.stop();
  const win = { id: 'editor', x: 60, y: 405, w: 710, h: 270 };
  pet.setWindows({ wins: [win] });
  for (const [view, ledge] of [pet.ledge(), win].entries()) {
    if (view === 0) {
      pet.restOn = 'taskbar';
      pet.systemIdle = 15000;
      pet.nextHome = 0;
      pet.nextTwitch = Infinity;
      pet.idleSince = null;
      pet.pos = { x: 390, y: pet.floor };
      pet.manuallyPlaced = true;
      pet.lastActivity = pet.restAt = performance.now() - 15000;
      pet.behave(performance.now());
      for (let i = 0; i < 250 && pet.busy; i++) await new Promise(resolve => setTimeout(resolve, 20));
      if (pet.stance !== 'sit' || pet.pos.x !== 390) throw Error('Manual placement lost: ' + [pet.stance, pet.pos.x, pet.mode, pet.systemIdle, pet.busy, pet.act?.name]);
    } else {
      pet.pos = pet.seat(win, 390);
      pet.drop();
    }
    for (let i = 0; i < 50 && pet.act; i++) await new Promise(resolve => setTimeout(resolve, 20));
    pet.restIndex = view + 1;
    pet.restAt = performance.now();
    pet.behave(performance.now());
    for (let i = 0; i < 250 && pet.restFig?.entered == null; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const fig = pet.restFig;
    if (fig?.entered == null || fig.pose !== ['long', 'knees'][view] || fig.y !== ledge.y + 1 || !pet.hit(pet.head().x, pet.head().y)) {
      throw Error('No resting drawing on ' + ledge.id);
    }
    fx.ctx.clearRect(0, 0, 900, 750);
    pet.notice(pet.head().x, pet.head().y);
    if (pet.lounge.rising) throw Error('Hover woke the resting pose');
    fx.drawLedgeRest(fig, fig.entered + 650);
    const k = devicePixelRatio;
    ctx.drawImage(fx.canvas, (fig.x - 240) * k, (fig.y - 150) * k, 480 * k, 295 * k, 920, 3 * 462 + view * 202, 480, 295);
    const faces = new Set();
    for (const asleep of [false, true]) {
      fig.asleep = () => asleep;
      for (const face of [0, .5, 1]) {
        Object.assign(fig, { face, talkLoop: true });
        fx.drawLedgeRest(fig, fig.entered + 650);
        faces.add(fig.cel.getContext('2d').getImageData(470, 387, 175, 140).data.join(','));
      }
    }
    if (faces.size !== 4) throw Error('Missing mouth or sleep drawing for ' + fig.pose);
    fig.asleep = () => false;
    fig.talkLoop = false;
    if (view === 1) {
      pet.setWindows({ wins: [{ ...win, x: win.x + 14, y: win.y + 25 }] });
      for (let i = 0; i < 30 && pet.seatMotionAt != null; i++) {
        pet.advanceSeat(pet.seatMotionAt + 16);
      }
      pet.place();
      if (fig.y !== win.y + 26) throw Error('Resting figure lost the moving window');
      const ledgeY = fig.y, oldScale = fig.k;
      for (const pose of ['stretch', 'long', 'knees']) {
        await pet.turnOver();
        const fresh = pet.restFig;
        if (fresh !== fig || fresh.pose !== pose || fresh.y !== ledgeY ||
            fresh.k !== oldScale || !pet.hit(pet.head().x, pet.head().y))
          throw Error('Reclined pose lost scale, ledge or head '+pose+' '+fresh.pose+' '+fresh.y+' '+ledgeY+' '+!!fresh.roll);
        fx.drawLedgeRest(fresh, fresh.entered + 9000);
        if (fresh.reaching || !fresh.cel) throw Error('Unexpected early stretch');
        fx.drawLedgeRest(fresh, fresh.entered + 9400);
        if (pose !== 'knees') continue;
        fresh.yawnAfter = 0;
        for (const tick of [312, 338]) {
          const previous = fresh.cel, start = fresh.entered + (tick + .1) * 1000 / 12;
          fx.drawLedgeRest(fresh, start);
          fx.drawLedgeRest(fresh, start + 110);
          if (fresh.roll?.cel !== previous || previous === fresh.cel) throw Error('Missing yawn transition');
          fx.drawLedgeRest(fresh, start + 340);
          if (fresh.roll) throw Error('Previous drawing retained after transition');
        }
      }
      const resting = pet.restFig;
      resting.settleUntil=0;
      pet.wander = true;
      pet.manuallyPlaced = false;
      pet.nextPeek = 0;
      pet.wanderStep();
      for (let i = 0; i < 250 && pet.busy; i++) await new Promise(resolve => setTimeout(resolve, 20));
      if (pet.stance !== 'peek' || pet.restFig || resting.life !== 0 || pet.lounge || pet.restHidden)
        throw Error('Autonomous wall visit left a resting figure behind');
      verify(pet.peekSide === 'top' ? 'top' : 'edge');
      pet.wander = false;
      await pet.unpeek();
      verify('stand');
    }
    if (pet.restFig) {
      const start = pet.head();
      pet.pickUp({...start, at:pet.spritePoint(start.x,start.y)});
      const bolt = fx.items.find(i=>i.type==='travel' && i.follow);
      if (!bolt || pet.displayPose.alpha !== 0) throw Error('Missing pickup teleport');
      pet.positionCarry(390,330);
      const tip = bolt.follow();
      if (Math.hypot(tip.x-390,tip.y-330)>1) throw Error('Pickup bolt lost pointer');
      await new Promise(resolve=>setTimeout(resolve,260));
      pet.drawFrame();
      if (fig.life || pet.displayPose.alpha < .9 || pet.stance!=='held') throw Error('Rest pickup failed');
      pet.dragging=false;
    }
    pet.setStance('stand');
  }
  pet.chipAt = () => ({ x: 50, y: 660 });
  await pet.stow();
  if (!pet.stowed || pet.busy || pet.act) throw Error('Mini transition stalled');
  pet.readCursor = async () => ({inside:true,x:10});
  await pet.unstow();
  if (pet.pos.x !== pet.spot('post').x) throw Error('Mini exit ignored pointer side');
  if (pet.stowed || pet.busy || panel.suspended) throw Error('Mini exit did not restore the dialog');
  let opening;
  brain.onTalk = () => { opening = chat.start({ quiet: true }); };
  pet.onClick = () => brain.status();
  pet.drawFrame();
  const here = pet.head();
  if (!pet.hit(here.x, here.y)) throw Error('Head is not clickable after mini mode');
  fire('mousedown', here.x, here.y, 1);
  fire('mouseup', here.x, here.y, 0);
  await opening;
  if (!chat.open || !panel.visible || !panel.current.chat || !panel.chatInput.getClientRects().length) {
    throw Error('Chat failed to open after mini mode');
  }
  pet.hidden = true;
  return { review: review.toDataURL(), png: sheet.toDataURL(), webgl2: sprite.mipmaps, poses: Object.keys(CEL).length };
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true, backgroundThrottling: false } });
  setTimeout(() => { console.error('Sprite check timed out'); app.exit(1); }, 60000);
  win.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message); });
  win.webContents.on('render-process-gone', (_, details) => { console.error(details); app.exit(1); });
  const html = path.join(app.getPath('userData'), 'sprite-check.html');
  const renderer = path.resolve(__dirname, '../src/renderer');
  const base = require('node:url').pathToFileURL(renderer + path.sep).href;
  const markup = fs.readFileSync(path.join(renderer, 'index.html'), 'utf8')
    .replace('<head>', '<head><base href="' + base + '">')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  fs.writeFileSync(html, markup);
  await win.loadFile(html);
  console.log('Checking shaders and textures');
  const url = require('node:url').pathToFileURL(path.resolve(__dirname, '../src/renderer/js') + path.sep).href;
  const args = process.argv.slice(2);
  const renderOnly = args.includes('--render-only');
  const [posePath, reviewPath] = args.filter(arg => arg !== '--render-only');
  const params = [url, renderOnly].map(value => JSON.stringify(value)).join(', ');
  const result = await win.webContents.executeJavaScript('(' + checkSprites.toString() + ')(' + params + ').catch(e=>{throw new Error(String(e)+String(e.stack))})');
  if (reviewPath && result.review) fs.writeFileSync(reviewPath,Buffer.from(result.review.split(',')[1],'base64'));
  if (posePath) fs.writeFileSync(posePath, Buffer.from(result.png.split(',')[1], 'base64'));
  console.log('Verified', result.poses, 'cels. WebGL 2:', result.webgl2);
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
