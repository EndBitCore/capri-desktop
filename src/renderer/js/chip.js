// Her two small forms, each on its own little canvas, drawn on twos and only while on screen.
//
// Mask: asleep a while, her mane and her body come apart and what's left is what she is at
// heart in the show, her green mask with its eyes, floating where she was, eyes shut. Now and
// then she cracks one open (her wink). A pointer coming over it stirs her (app.js wakes her).
//
// Chip: put away (Ctrl+Alt+C), all that shows of her is her visor in the bottom-left corner (her
// pictures in assets/capri/mini): it follows the pointer, talks while she says something, blinks.
// Click it and she comes back out; Ctrl + click: her mini chat by it (app.js).

import { COLORS, drawMask, drawMaskEyes } from './fx.js';
import { rand, reducedMotion } from './util.js';

const STEP = 1000 / 12;

// A small canvas of its own, w x h css px, placed by its top-left corner.
class Small {
  constructor(canvas, w, h) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = w;
    this.h = h;
    this.visible = false;
    this.pointer = null; // set while the pointer is over it
    this.gameActive = false;
    this.loopTimer = 0;
    this.shownAt = 0;
    this.x = 0;
    this.y = 0;
    this.loop = this.loop.bind(this);
  }

  moveTo(x, y) {
    const dpr = window.devicePixelRatio || 1;
    if (this.canvas.width !== Math.round(this.w * dpr)) {
      this.canvas.width = Math.round(this.w * dpr);
      this.canvas.height = Math.round(this.h * dpr);
      this.canvas.style.width = `${this.w}px`;
      this.canvas.style.height = `${this.h}px`;
    }
    this.x = x;
    this.y = y;
    this.canvas.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  contains(x, y, pad = 8) {
    return x >= this.x - pad && x <= this.x + this.w + pad && y >= this.y - pad && y <= this.y + this.h + pad;
  }

  show() {
    if (this.visible) return;
    clearTimeout(this.loopTimer);
    this.loopTimer = 0;
    this.visible = true;
    this.canvas.hidden = false;
    this.shownAt = performance.now();
    requestAnimationFrame(this.loop);
  }

  hide() {
    clearTimeout(this.loopTimer);
    this.loopTimer = 0;
    this.visible = false;
    this.canvas.hidden = true;
    this.pointer = null;
  }

  loop(now) {
    if (!this.visible) return;
    const morphing = this.morphing?.(now);
    const smoothDrag = this.dragging && this.smoothWindowMotion !== false;
    const drawStep = smoothDrag && this.frameMs ? 1000 / 60 : (this.frameMs || 1000 / 24);
    const gameIdle = this.gameActive && !this.dragging && !this.dvd && !morphing;
    if (gameIdle) {
      this.loopTimer ||= setTimeout(() => {
        this.loopTimer = 0;
        this.loop(performance.now());
      }, drawStep);
    } else requestAnimationFrame(this.loop);
    const step = smoothDrag ? 0 : this.frameMs || 0;
    if (!step || now >= (this.nextMotion ?? 0)-1) {
      this.nextMotion = this.nextMotion && now-this.nextMotion < step ? this.nextMotion+step : now+step;
      this.updateDrag?.(now);
    }
    if (this.drawStep === drawStep && now < this.nextDraw - 1) return;
    this.nextDraw = this.drawStep === drawStep && now - this.nextDraw < drawStep ? this.nextDraw + drawStep : now + drawStep;
    this.drawStep = drawStep;
    const dpr = window.devicePixelRatio || 1;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.draw(now, Math.floor(now * 24 / 1000));
  }

  // it lands as a white silhouette, one drawing, like her impact frames
  get landing() {
    return performance.now() - this.shownAt < STEP * 1.5 && !reducedMotion.matches;
  }
}

// ---------- her mask, asleep ----------

export class Mask extends Small {
  constructor(canvas) {
    super(canvas, 140, 170);
    this.k = 0.66;
    this.wokeAt = 0;
    this.nextPeek = 0;
    this.peek = null; // { eye, until }
  }

  // Floating with the middle of her face at (x, y), k = how big (her size on screen).
  place(x, y, k) {
    this.k = k;
    this.cx = 70;
    this.cy = 110;
    this.moveTo(x - this.cx, y - this.cy);
  }

  show() {
    this.wokeAt = 0;
    this.nextPeek = performance.now() + rand(5000, 9000);
    super.show();
  }

  // eyes snap open: she's coming back
  wake() {
    this.wokeAt = performance.now();
  }

  draw(now, frame) {
    const { ctx } = this;
    const calm = reducedMotion.matches;
    const bob = calm ? 0 : [0, -1.5, -3, -1.5][Math.floor(frame / 6) % 4]; // a slow float, on twos
    if (this.landing) {
      drawMask(ctx, this.cx, this.cy, this.k, { flat: COLORS.paper });
      return;
    }
    let eyes = [0, 0], look = null;
    if (now > this.nextPeek && !this.peek) {
      this.peek = { eye: Math.random() < 0.5 ? 0 : 1, until: now + rand(700, 1100) };
      this.nextPeek = now + rand(7000, 14000);
    }
    if (this.peek) {
      if (now > this.peek.until) this.peek = null;
      else eyes[this.peek.eye] = 0.45; // one eye cracked open, the wink
    }
    if (this.pointer) {
      eyes = [0.35, 0.35]; // stirring
      look = { x: this.pointer.x - this.x, y: this.pointer.y - this.y };
    }
    if (this.wokeAt) {
      eyes = [1, 1];
      look = null;
    }
    const shake = this.wokeAt && !calm ? rand(-2, 2) : 0;
    drawMask(ctx, this.cx + shake, this.cy + bob, this.k, { eyes, look });
  }
}

// ---------- put away ----------

// (v57) Put away (Ctrl+Alt+C): her visor in the bottom-left corner, drawn from her pictures (assets/capri/mini): it
// looks toward the pointer wherever it is on the screen, talks (her mouth open and shut, on twos) while she says
// something, blinks, frowns when she's cross, glitches now and then.
// bottom-left: the bottom-right corner is where the clock and the tray are, the pointer goes there all the time
const MARGIN = { left: 26, bottom: 22 }; // from the side, and from the bottom (or the top) of the screen
const MINI_DIR = '../../assets/capri/mini/';
const MINI = ['idle', 'look_left', 'look_right', 'blink', 'talk', 'talk2', 'annoyed', 'annoyed_talk', 'glitch'];
const IW = 68;                  // her visor's width on screen, css px
const IH = IW * 366 / 480;      // and height (the pictures: 480x366)
const PAD = { x: 8, y: 8 };   // room round it on its canvas, for the float and the twitch

export class Chip extends Small {
  constructor(canvas) {
    super(canvas, IW + PAD.x * 2, Math.ceil(IH) + PAD.y * 2);
    this.mode = 'idle'; // hers: idle | work | alert | sleep
    this.blinkAt = 0;
    this.nextBlink = 0;
    this.glitchAt = -1e9;
    this.nextGlitch = performance.now() + rand(9000, 16000);
    this.cursor = null;           // the pointer, anywhere on her screen (app.js)
    this.talking = () => false;   // is she saying something right now (app.js)
    this.cross = () => false;     // is she cross with you (app.js)
    this.look = 'idle';
    this.lookAt = 0;
    this.onDrag = null; // ({ phase, from, to }) for the full-screen lightning layer
    this.dragTarget = null;
    this.img = {};
    this.uyuImages = {};
    for (const name of ['idle', 'talk', 'talk2']) {
      const im = new Image(); im.src = `${MINI_DIR}uyu-${name}.webp`;
      this.uyuImages[name] = im;
    }
    for (const name of MINI) {
      const im = new Image();
      im.decoding = 'async';
      im.src = `${MINI_DIR}${name}.webp`;
      this.img[name] = im;
    }
  }

  get iw() { return this.uyu ? 96 : IW; }
  get ih() { return this.iw * 366 / 480; }

  set uyu(value) {
    this._uyu = Boolean(value);
    this.w = this.iw + PAD.x * 2;
    this.h = Math.ceil(this.ih) + PAD.y * 2;
    if (this.W && this.H) this.place(this.W, this.H);
  }
  get uyu() { return this._uyu; }

  show() {
    if (this.visible) return;
    this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    this.nextDraw = 0;
    super.show();
    if (!reducedMotion.matches) this.modeMorph(0);
  }

  modeMorph(to) {
    this.morph = { from:1-to, to, start:performance.now(), duration:5*1000/24, mode:true };
  }

  hide() {
    const flight = this.flight;
    this.flight = null;
    this.dragging = false;
    this.dragTarget = null;
    this.dragSample = null;
    this.morph = null;
    this.canvas.style.opacity = '1';
    if (flight) {
      const at = this.freePosition ? { x: this.x, y: this.y } : this.cornerAt(this.corner);
      this.setAt(at.x, at.y);
      flight.resolve(this.corner);
    }
    super.hide();
  }

  // (v59) In its corner of a w x h screen: 'bl' (bottom left, the default), 'br', 'tl' or 'tr' (dragged there).
  place(w, h) {
    this.W = w;
    this.H = h;
    if (this.dragging) return;
    const at = this.freePosition ? { x: Math.max(0, Math.min(w - this.w, this.x)), y: Math.max(0, Math.min(h - this.h, this.y)) } : this.cornerAt(this.corner || 'bl');
    this.setAt(at.x, at.y);
  }

  // where its canvas goes for a corner (its top-left), and its visor in it
  cornerAt(corner) {
    const right = corner[1] === 'r', top = corner[0] === 't';
    const vx = right ? this.W - MARGIN.left - this.iw : MARGIN.left;
    const vy = top ? MARGIN.bottom : this.H - MARGIN.bottom - this.ih;
    return { x: vx - PAD.x, y: vy - PAD.y };
  }

  setAt(x, y) {
    this.moveTo(x, y);
    this.face = { x: x + PAD.x + this.iw / 2, y: y + PAD.y + this.ih * 0.4 }; // the middle of her visor
    this.onMoved?.();
  }

  // its visor on screen: { x, y, w, h }
  rect() {
    return { x: this.x + PAD.x, y: this.y + PAD.y, w: this.iw, h: this.ih };
  }

  // Pointer samples carry direction; animation runs at the display refresh rate.
  dragTo(x, y) {
    if (this.morph?.mode && this.morph.to === 1) return;
    const now = performance.now();
    if (this.flight) {
      this.flight.resolve(this.corner);
      this.flight = null;
      this.dragging = false;
    }
    if (!this.dragging) {
      this.dragSample = { x, y, at: now };
      this.velocity = { x: 0, y: 0 };
      this.dragging = true;
      this.beginMorph(1, now);
      this.canvas.style.opacity = '1';
      this.onDrag?.({ phase: 'start', from: this.center(), to: this.center() });
    }
    const dt = now - this.dragSample.at;
    if (dt > 0) {
      const blend = 1 - Math.exp(-dt / 24);
      this.velocity.x += ((x - this.dragSample.x) / Math.max(8, dt) - this.velocity.x) * blend;
      this.velocity.y += ((y - this.dragSample.y) / Math.max(8, dt) - this.velocity.y) * blend;
    }
    this.dragSample = { x, y, at: now };
    this.dragTarget = this.boundCenter({ x, y });
  }

  boundCenter(p) {
    const left = PAD.x + this.iw / 2, top = PAD.y + this.ih * 0.4;
    return { x: Math.max(left, Math.min(Math.max(left, this.W - this.w + left), p.x)),
      y: Math.max(top, Math.min(Math.max(top, this.H - this.h + top), p.y)) };
  }

  edgeImpact(from, to, velocity, now, dvd = false) {
    const low = this.boundCenter({ x: 0, y: 0 });
    const high = this.boundCenter({ x: this.W, y: this.H });
    const hitX = to.x === low.x || to.x === high.x;
    const hitY = to.y === low.y || to.y === high.y;
    if (!(hitX && from.x !== to.x) && !(hitY && from.y !== to.y)) return;
    // Allow a small gap when the two sides are reached on adjacent frames.
    const inset = 16;
    const nx = to.x <= low.x + inset ? 1 : to.x >= high.x - inset ? -1 : 0;
    const ny = to.y <= low.y + inset ? 1 : to.y >= high.y - inset ? -1 : 0;
    const speed = Math.hypot(nx ? velocity.x : 0, ny ? velocity.y : 0);
    const impact = dvd ? 0.18 : Math.min(1, Math.max(0.15, speed / 3));
    if (now - this.lastImpact < 110) return;
    this.lastImpact = now;
    if (!dvd) this.glitchAt = now;
    this.onDrag?.({ phase: 'impact', from, to, nx, ny, impact, dvd });
  }

  updateDrag(now) {
    const elapsed = Math.max(0, Math.min(40, now - (this.dvdLast ?? now)));
    this.dvdLast = now;
    if (this.dvd && !this.dragging && !reducedMotion.matches) {
      this.dvdVelocity ||= { x: 0.19, y: -0.14 };
      const from = this.center();
      const raw = { x: from.x + this.dvdVelocity.x * elapsed, y: from.y + this.dvdVelocity.y * elapsed };
      const to = this.boundCenter(raw);
      if (raw.x !== to.x || raw.y !== to.y) this.edgeImpact(from, to, this.dvdVelocity, now, true);
      if (raw.x !== to.x) this.dvdVelocity.x *= -1;
      if (raw.y !== to.y) this.dvdVelocity.y *= -1;
      this.freePosition = true;
      this.setAt(to.x - PAD.x - this.iw / 2, to.y - PAD.y - this.ih * 0.4);
    }
    if (!this.dragging || !this.dragTarget) return;
    const from = this.center();
    let to = this.dragTarget;
    const f = this.flight;
    if (!f && from.x === to.x && from.y === to.y) return;
    let done = false;
    if (f) {
      if (now < f.start) return;
      const dt = Math.max(0, Math.min(50, now - f.last));
      f.last = now;
      const decay = Math.exp(-dt / 150);
      const proposed = { x: from.x + f.vx * 150 * (1 - decay), y: from.y + f.vy * 150 * (1 - decay) };
      to = this.boundCenter(proposed);
      done = to.x !== proposed.x || to.y !== proposed.y;
      f.vx *= decay;
      f.vy *= decay;
      done ||= Math.hypot(f.vx, f.vy) < 0.14 || now - f.start > 700;
    }
    this.setAt(to.x - PAD.x - this.iw / 2, to.y - PAD.y - this.ih * 0.4);
    this.onDrag?.({ phase: 'move', from, to });
    this.edgeImpact(from, to, f ? { x: f.vx, y: f.vy } : this.velocity, now);
    if (f && done) {
      this.flight = null;
      this.dragging = false;
      this.dragTarget = null;
      this.beginMorph(0, now);
      this.onDrag?.({ phase: 'land', from, to: this.center() });
      f.resolve(this.corner);
    }
  }

  async drop() {
    if (!this.dragging) return this.corner;
    const now = performance.now();
    this.updateDrag(now);
    this.freePosition = true;
    const freshness = Math.max(0, 1 - (now - (this.dragSample?.at ?? now)) / 100);
    const vx = Math.max(-6, Math.min(6, (this.velocity?.x || 0) * freshness));
    const vy = Math.max(-6, Math.min(6, (this.velocity?.y || 0) * freshness));
    this.dragSample = null;
    if (reducedMotion.matches || Math.hypot(vx, vy) < 0.35) {
      this.dragging = false;
      this.dragTarget = null;
      this.beginMorph(0, now);
      this.onDrag?.({ phase: 'release', from: this.center(), to: this.center() });
      return this.corner;
    }
    this.onDrag?.({ phase: 'charge', from: this.center(), to: this.center() });
    return new Promise(resolve => {
      const start = now;
      this.flight = { vx, vy, start, last: start, resolve };
    });
  }

  morphValue(now) {
    if (!this.morph || reducedMotion.matches) return this.dragging && !reducedMotion.matches ? 1 : 0;
    const t = Math.min(1, Math.max(0, (now - this.morph.start) / this.morph.duration));
    if (this.morph.mode) {
      const index = Math.min(5,Math.floor(t*5));
      return [0,.16,.62,.86,.96,1][this.morph.to ? index : 5-index];
    }
    // Held anime cels: rim, red silhouette, ink slash, gone.
    const cel = [0.22, 0.62, 0.88, 0.88, 1][Math.min(4, Math.floor(t * 4))];
    return this.morph.from + (this.morph.to - this.morph.from) * cel;
  }

  morphing(now) {
    return !reducedMotion.matches && this.morph && now - this.morph.start < this.morph.duration;
  }

  beginMorph(to, now) {
    const from = this.morphValue(now);
    // Preserve the current cel when a transition is interrupted.
    this.morph = { from: to === 1 && !this.morph ? 0 : from, to, start: now,
      duration: 1000 / 8 };
  }

  lightningHead() {
    return this.visible && (this.dragging || this.morphValue(performance.now()) > 0.02) ? this.center() : null;
  }

  drawMiniImage(im, x, y, w, h, now) {
    const amount = this.morphValue(now);
    if (amount > 0.995) return;
    const ctx = this.ctx;
    ctx.save();
    // Collapse only during mode switches. The drag keeps its full-size rim.
    if (this.morph?.mode && amount > 0) {
      const cx=x+w/2, cy=y+h/2;
      ctx.translate(cx,cy);
      ctx.scale(1-.34*amount*amount,1-.94*amount*amount);
      ctx.translate(-cx,-cy);
    }
    ctx.globalAlpha = 1;
    if (amount > 0.01) {
      this.redSprite ||= document.createElement('canvas');
      const tint = this.redSprite;
      if (tint.width !== Math.ceil(w) || tint.height !== Math.ceil(h)) {
        tint.width = Math.ceil(w); tint.height = Math.ceil(h);
      }
      const mask = tint.getContext('2d');
      mask.clearRect(0, 0, tint.width, tint.height);
      mask.drawImage(im, 0, 0, tint.width, tint.height);
      mask.globalCompositeOperation = 'source-in';
      mask.fillStyle = COLORS.red;
      mask.fillRect(0, 0, tint.width, tint.height);
      mask.globalCompositeOperation = 'source-over';
      // Alpha-derived rim follows both the visor and the alternate artwork.
      for (const [dx, dy] of [[-2,0],[2,0],[0,-2],[0,2]]) {
        ctx.drawImage(tint, x + dx, y + dy, w, h);
      }
      ctx.drawImage(im, x, y, w, h);
      if (amount >= 0.6) {
        if (amount >= 0.85) {
          mask.globalCompositeOperation = 'source-in';
          mask.fillStyle = '#080609';
          mask.fillRect(0, 0, tint.width, tint.height);
          mask.globalCompositeOperation = 'source-over';
        }
        ctx.drawImage(tint, x, y, w, h);
      }
    } else ctx.drawImage(im, x, y, w, h);
    ctx.restore();
  }

  center() {
    return { ...this.face };
  }

  // her visor and its mouth
  contains(x, y, pad = 8) {
    const x0 = this.x + PAD.x, y0 = this.y + PAD.y;
    return x >= x0 - pad && x <= x0 + this.iw + pad && y >= y0 - pad && y <= y0 + this.ih + pad;
  }

  setMode(mode) {
    this.mode = mode;
  }

  // a blink now and then, the anime way: shut for two drawings (now and then twice)
  blinking(now, calm) {
    if (calm) return false;
    if (now > this.nextBlink) {
      this.blinkAt = now;
      this.nextBlink = now + (Math.random() < 0.2 ? STEP * 6 : rand(2600, 6500));
    }
    return now - this.blinkAt < STEP * 2;
  }

  // where she looks: at you (the pointer close, or above or below her), else left or right after it. Held a few
  // drawings at least, so her eyes don't flicker between two pictures.
  gaze(now) {
    let want = 'idle';
    const c = this.cursor;
    if (c) {
      const dx = c.x - this.face.x, dy = c.y - this.face.y;
      const d = Math.hypot(dx, dy);
      if (d > 80 && Math.abs(dx) > d * 0.45) want = dx > 0 ? 'look_right' : 'look_left';
    }
    if (want !== this.look && now - this.lookAt > STEP * 3) {
      this.look = want;
      this.lookAt = now;
    }
    return this.look;
  }

  pick(now, frame, calm) {
    if (this.landing) return 'glitch';
    if (this.mode === 'sleep') return 'blink';
    const cross = this.cross();
    if (!calm) {
      if (now > this.nextGlitch) { this.glitchAt = now; this.nextGlitch = now + rand(9000, 18000); }
      if (now - this.glitchAt < STEP * 2) return 'glitch';
      if (this.mode === 'alert' && frame % 10 === 0) return 'glitch';
    }
    if (this.talking()) {
      // Her mouth on twos: open, wider, open, shut.
      const beat = Math.floor(frame / 2) % 4;
      if (cross) return beat % 2 ? 'annoyed' : 'annoyed_talk';
      return ['talk', 'talk2', 'talk', 'idle'][beat];
    }
    if (this.blinking(now, calm)) return 'blink';
    if (cross) return 'annoyed';
    return this.gaze(now);
  }

  draw(now, frame) {
    const { ctx } = this;
    const calm = reducedMotion.matches;
    if (this.morphValue(now) > 0.995) return;
    if (this.uyu) {
      const beat = Math.floor(frame / 2) % 4;
      const name = this.talking() ? ['talk', 'talk2', 'talk', 'idle'][beat] : 'idle';
      const im = this.uyuImages[name];
      if (im?.complete && im.naturalWidth) {
        ctx.imageSmoothingEnabled = true;
        const height = this.ih + 8, width = height * im.naturalWidth / im.naturalHeight;
        this.drawMiniImage(im, PAD.x + (this.iw - width) / 2, PAD.y - 4, width, height, now);
      }
      return;
    }
    const name = this.pick(now, frame, calm);
    const im = this.img[name]?.complete && this.img[name].naturalWidth ? this.img[name] : this.img.idle;
    if (!im?.complete || !im.naturalWidth) return;
    const bob = calm || this.dragging || this.morphing(now) ? 0 : [0, -1.5, -3, -1.5][Math.floor(frame / 6) % 4];
    const shake = !this.dragging && (this.pointer || this.mode === 'alert') && !calm ? rand(-1, 1) : 0;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    this.drawMiniImage(im, PAD.x + shake, PAD.y + bob, this.iw, this.ih, now);
  }
}
