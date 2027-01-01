// Capri herself: where she is, how she moves, how she reacts.
// She acts with her head and her mane like in the show, and she's timed like cel animation:
// pose-to-pose acts (acting.js) drawn on twos, on ones for the action beats.
//
// Stances: floating ("stand"), perched on a window ("sit"), peeking in from a screen edge
// ("peek"), falling ("fall") when the window under her goes away or you drop her, held up by the
// pointer ("held"), flying through the air when you throw her or she jumps to another screen
// ("fly"), and knocked down on the floor after a crash ("down").

import { SpriteRenderer, SPRITE, crouchSources } from './sprite.js';
import { MusicDance } from './music-dance.js';
import { occupied, canPrepareDance, canShowDance, canRest } from './activity-policy.mjs';
import { CEL, HANDS, bodyCel, DEFAULT_SCALE, faceCel, mouthFrame, STRETCH_FRAMES } from './cels.js';
import { ACTS, NEUTRAL, Player } from './acting.js';
import { REST_CYCLE, LEDGE_POSES, STRETCH_REST } from './rest-poses.js';
import { sleep, rand, pick, clamp, lerp, ease, tween, reducedMotion, today } from './util.js';

const ON_TWOS = 1000 / 12;
const ON_ONES = 1000 / 24;
const LEDGE_G = 0.0042; // (v57) her fall back onto a window tossed up under her, px/ms² // riding a window that's moving: she keeps up with it every screen refresh
const SLEEP_AFTER = 10 * 60 * 1000;
const GRAVITY = 2600; // px/s²
const THIGH = 73;     // hip to knee, sprite px (see sprite.js)
const DEG = Math.PI / 180;

// Keep the full refresh rate. Ease very slightly at each 24 Hz boundary
// without dropping frames or changing the duration of a movement.
function motionTime(ms, amount = .01) {
  const phase = ms * 2 * Math.PI / ON_ONES;
  return ms - Math.sin(phase) * amount * ON_ONES / (2 * Math.PI);
}

const STANCES = ['stand', 'relaxed', 'hands'];
const POSE_MS = 4300;
const ARM_KEYS = {
  stand: [0, 0, 1, 1],
  relaxed: [-.88, -.21, .66, .57],
  hands: [-.62, -.12, .72, .66],
  wave: [1.14, -.13, .96, .64],
  carry: [-.85, -.16, .95, .96],
};
function armKey(name) {
  if (name === 'wave1' || name === 'wave2') return 'wave';
  return name === 'fold' ? 'relaxed' : name;
}

// [time, drawing, heel lift, extra spine lift]. Hold the reach, then exhale.
const STRETCH = [
  [0, 0, 0, 0], [240, 0, -3, -2], [320, 1, -1, 0],
  [490, 1, 4, 2], [570, 2, 6, 2], [910, 2, 11, 5],
  [1160, 2, 9, 4], [1440, 2, 11, 5], [1810, 2, 11, 5],
  [2010, 2, 5, 2], [2070, 1, 3, 1], [2200, 1, 0, 0],
  [2260, 0, -2, -1], [2520, 0, 0, 0],
];
export function stretchPose(ms, p) {
  const t = Math.floor(ms / ON_TWOS) * ON_TWOS;
  const i = STRETCH.findIndex(key => key[0] > t);
  if (i <= 0) return false;
  const [start, frame, heel, spine] = STRETCH[i - 1];
  const [end, , nextHeel, nextSpine] = STRETCH[i];
  const k = (t - start) / (end - start);
  p.stretchFrame = frame;
  p.heelLift = lerp(heel, nextHeel, k);
  p.spineLift = lerp(spine, nextSpine, k);
  return true;
}

function standingCel(c, target, now, action, pose) {
  const free = c.stance === 'stand' && !c.busy && !c.dragging && !c.braking &&
    !c.pointing && !c.override && !c.stowing && !reducedMotion.matches;
  const idle = free && target === 'stand' && !action && c.mode === 'idle' &&
    !c.thinking && !c.speaking && !c.calm?.();
  if (!idle || c.memeEyes || c.dancing || c.musicDance?.active || c.recovery || c.p.crouch > 0) c.stretchStart = null;
  else if (c.stretchStart != null || now >= c.nextStretch) {
    if (c.sprite?.textures?.has('stretch-standing')) {
      if (c.stretchStart == null) {
        c.stretchStart = now;
        c.nextStretch = now + rand(90000, 160000);
      }
      if (stretchPose(now - c.stretchStart, c.p)) {
        c.armBridge = c.idleSince = null;
        pose.tilt = pose.bob = pose.head = pose.bend = 0;
        pose.sx = pose.sy = 1;
        return 'stretch-standing';
      }
      c.stretchStart = null;
    } else {
      c.stretchStart = null;
      c.nextStretch = now + 500;
      c.sprite?.prepare('stretch-standing');
    }
  }
  if (idle) {
    if (c.idleSince == null) {
      c.idleSince = now;
      c.sprite?.prepare('relaxed');
      c.sprite?.prepare('hands');
    }
    const index = Math.floor((now - c.idleSince) / POSE_MS) % STANCES.length;
    target = STANCES[index];
  } else c.idleSince = null;

  // Fold the elbows on a single rig, then cut to the finished pose.
  // Never draw two sets of hands, or delay a grab or a physical action.
  const from = armKey(c.p.cel), to = armKey(target);
  if (!free || !ARM_KEYS[to] || !ARM_KEYS[from] ||
      (action && !['curious', 'talk', 'petted'].includes(action) && !c.pet?.since)) {
    c.armBridge = null;
    return target;
  }
  if (c.armBridge?.to !== to) {
    const interrupted = Boolean(c.armBridge);
    c.armBridge = null;
    if (from === to && !interrupted) return target;
    c.sprite?.prepare(target);
    const startPose = from === 'stand'
      ? [c.p.armL, c.p.armR, c.p.longL, c.p.longR] : ARM_KEYS[from];
    c.armBridge = {
      startPose, to, start: now,
      foot: from === 'stand' ? c.p.kickR : from === 'relaxed' ? -.23 : 0,
    };
  }
  // Two distinct anticipation and follow-through drawings.
  const move = c.armBridge;
  const frame = Math.max(0, Math.floor((now - move.start) / ON_ONES));
  if (frame >= 2) {
    c.armBridge = null;
    return target;
  }
  const a = move.startPose, b = ARM_KEYS[to];
  const lead = frame ? .84 : .28;
  const follow = frame ? .69 : .14;
  // Turn rigid arms for two cels. Only the finished drawing hides them.
  pose.armL = lerp(a[0], b[0], lead);
  pose.armR = lerp(a[1], b[1], follow);
  pose.longL = pose.longR = 1;
  // The relaxed drawing has the heels together. Bring the trailing
  // foot under the hips before the arms disappear behind the back.
  pose.kickR = lerp(move.foot ?? 0, to === 'relaxed' ? -.23 : 0, follow);
  pose.hair += frame ? -1.1 : -.4;
  return 'stand';
}

// Thrown (throwHer): her middle, where she spins and where she's held while she flies (sprite px),
// how fast the pointer has to be going when you let go of her for her to fly instead of drop
// (px/s), and as fast as she goes.
const MID = { x: 118, y: 232 };
const THROW_MIN = 650;
const SPIN_MIN = 1150;
const THROW_MAX = 4200;
const THROW_GRAVITY = 2500;
const LEAP_GRAVITY = 3000;
// the stances where she's turned by her own spin (this.spin) instead of her acts' lean
const SPUN = new Set(['held', 'fly', 'down']);
// Lying back on the ledge she sits on (lieDown): how far she's turned over (degrees), how far up
// that puts her so she rests on it instead of sinking into it (sprite px), and the acts she can
// do lying there (anything else, she sits back up for it first).
const LIE = 60;
const LIE_LIFT = 18;
const LYING_ACTS = new Set(['talk', 'look', 'split', 'petted']);
// Petting her: your pointer going back and forth over her mane, each way at least STROKE px (at
// her full size), turning within PET_GAP of the last turn. Three turns and she's being petted;
// a while of it nonstop and she's had enough.
const STROKE = 22;
const PET_GAP = 700;
const PET_ENOUGH = 8000;


const GREEN = [0.21, 1, 0.48];
// The three flat transition PNGs are the same silhouette. Apply their
// colours and opacity to the current drawing so a raised hand stays raised.
const INK = [18 / 255, 5 / 255, 28 / 255];
const RED_SIL = [245 / 255, 0, 68 / 255];
const RED = [1, 0.13, 0.32];

export class Capri {
  constructor({ root, canvas, image, fx, voice }) {
    this.root = root;
    this.canvas = canvas;
    this.sprite = new SpriteRenderer(canvas, image);
    // (v81) her face for her chat icon, drawn on its own at the icon's size (a crop of her on-screen sprite, scaled up,
    // was blurry): (x0, y0) the corner of the square in cut-out px, side its size, n the icon's px. Returns its canvas.
    this.faceShot = (x0, y0, side, n) => {
      try {
        this.iconSprite ||= new SpriteRenderer(document.createElement('canvas'), image);
        this.iconSprite.closeUp(x0, y0, side, n);
        this.iconSprite.draw(this.p);
        return this.iconSprite.canvas;
      } catch {
        this.faceShot = null; // no second WebGL context: the icon copies her sprite as before
        return null;
      }
    };
    this.fx = fx;
    this.voice = voice;

    this.scale = DEFAULT_SCALE;
    this.view = { w: innerWidth, h: innerHeight, floor: innerHeight }; // floor: the top of the taskbar
    this.pos = { x: innerWidth - 200, y: innerHeight - 6 }; // her feet
    this.facing = 1; // 1: as drawn (reaching left), -1: mirrored
    this.mode = 'idle'; // idle | work | alert | sleep
    this.stance = 'stand';
    this.perch = null;    // { id, dx }: the window she sits on, and where along it
    this.peekSide = null; // left | right | top
    this.windows = { fg: 0, wins: [] };
    this.busy = false;
    this.hidden = false;
    this.stowed = false;  // folded away in her biochip (Ctrl+Alt+C)
    this.dormant = false; // asleep, down to her mask
    this.gameActive = false;
    this.loopTimer = 0;
    this.wander = true;
    this.possessWindows = true; // tray: "Possess my windows"
    this.restOn = 'auto'; // where she rests when nothing's going on: her corner, or 'taskbar' (her menu)
    this.nextHome = 0;
    this.manuallyPlaced = false;
    this.dragging = false;
    this.track = [];      // where the pointer was lately while it holds her: [{ x, y, t }]
    this.spin = 0;        // degrees she's turned while held, flying or knocked down
    this.held = null;     // Pivot and spring velocity while she follows the pointer.
    this.heldAt = 0;
    this.heldLongSaid = false;
    this.heldDizzySaid = false;
    this.rapidMoveSince = 0;
    this.rapidMoveUntil = 0;
    this.rapidStars = null;
    this.flight = null;   // thrown, or jumping to another screen (see throwHer)
    this.lying = null;    // knocked down: { c: her middle on screen, side }
    this.lounge = null;   // lying back on her ledge: { side, angle, rising }
    this.restFig = null;  // (v70) her resting drawing on her ledge (fx.lying), while she lies there
    this.restHidden = false; // her sprite is out of it (alpha 0) while that drawing is on
    this.squash = null;   // flattened against what she just hit, on screen
    this.override = null; // a pose laid over her acts, drawing by drawing (getting back up)
    this.throwId = 0;     // bumped by every throw and every grab: what was going on after a throw stops
    this.pet = null;      // your pointer stroking her mane: { x, dir, run, turns, last, since, end }
    this.petRefuseUntil = 0; // petted too long: not again before then
    this.fondness = 0;    // how close she is to you, 0 to 4 (bond.js stages)

    this.p = {
      seed: 0, hair: 0, head: 0, mane: 0, armL: 0, armR: 0, longL: 1, longR: 1, sit: 0, crouch: 0, hunch: 0, bend: 0, kickL: 0, kickR: 0,
      smear: [0, 0], echo: [0, 0],
      glitch: 0, glitchSeed: 0, split: 0, collapse: 0, dissolve: 0, pix: 0, sparkle: 1,
      sil: INK, silAmount: 0, misreg: [0, 0], alpha: 1,
    };
    this.bob = 0;
    this.tilt = 0;
    this.sx = 1;
    this.sy = 1;
    this.base = new Player('stand');
    this.act = null;
    this.lastDraw = 0;

    const now = performance.now();
    this.lastActivity = now;
    this.systemIdle = 0;
    this.restAt = now + 12000;
    this.nextStretch = now + 6500;
    this.nextTwitch = now + rand(4000, 9000);
    this.nextMove = now + rand(38000, 62000);
    this.nextPeek = now + rand(65000, 105000);
    this.nextPossess = now + rand(90000, 180000);
    this.nextShed = now + rand(3000, 8000);
    this.nextNotice = 0;
    this.peekUntil = 0;
    this.lastGlyph = 0;
    this.sleptAt = 0;
    this.pointing = null; // what she's showing you: { rect, aim, dir, side, reach, label, pointer }
    this.mouse = null; // last pointer position seen

    this.onMove = null;     // her head moved on screen
    this.onTeleport = null; // ('start' | 'end')
    this.onClick = null;
    this.onMenu = null;   // right-click on her
    this.onMode = null;   // (mode, previous)
    this.onStow = null;   // she's in her biochip
    this.onUnstow = null; // she's coming out of it
    this.chipAt = null;   // () => the biochip's middle on screen
    this.onDoze = null;   // ('start', face) | 'waking' | 'end': down to her mask and back
    this.onThrown = null; // ({ how: 'ko' | 'feet' | 'ledge' | 'leap', hard, hits }) once she's back to herself
    this.onHeld = null;   // ('long' | 'dizzy'): a reaction while she is being held
    this.canCross = null; // (side, y) => is there another screen past that side's edge, at that height
    this.onCross = null;  // async (side, at) => moves her window over to it: { y } there, or null
    this.onScreenOf = null; // async (cursor) => her window moved to the screen the pointer is on: the pointer there

    this.alphaMap = this.buildAlphaMap(image, CEL.stand);
    this.hitMaps = new Map([['stand', this.alphaMap]]);
    this.hull = buildHull(this.alphaMap);
    this.setScale(this.scale);
    this.bindPointer();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ---------- geometry ----------

  // Read each body's silhouette once at logical size, excluding the face strip.
  buildAlphaMap(image, art, bounds = [0, 0, SPRITE.width, SPRITE.height]) {
    const [left, top, width, height] = bounds;
    const [x, y, w, h] = art.rect;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, art.sourceX ?? 0, 0, art.width, art.height, x - left, y - top, w, h);
    // Clicks and collision hulls both use exactly the same alpha threshold.
    // Cache one bit per logical pixel, independent of the drawing's resolution.
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const mask = new Uint8Array(Math.ceil(width * height / 8));
    for (let i = 0; i < width * height; i++) {
      if (rgba[i * 4 + 3] > 40) mask[i >>> 3] |= 1 << (i & 7);
    }
    return mask;
  }

  setScale(scale = DEFAULT_SCALE) {
    this.scale = scale;
    if (this.stance === 'peek' && !this.busy) this.alignPeek();
    if (this.stance === 'sit' && this.perch) {
      const win = this.perchWin(this.perch.id);
      if (win) {
        this.pos.y = this.seat(win, this.perch.dx).y;
        this.seatMotionAt = null;
      }
    }
    this.sprite.resize(scale);
    this.place();
  }

  // Flip, lean and squash all pivot on her feet, or on her seat when she sits on a ledge (so a
  // squash presses her onto it instead of pulling her down through it), on where you hold her
  // (she swings from it), or on her middle while she flies or lies on the floor.
  pivotPoint() {
    if (this.stance === 'held' && this.held) return this.held.at;
    if (this.stance === 'fly' || this.stance === 'down') return MID;
    if (this.stance === 'sit') return { x: SPRITE.feet.x, y: SPRITE.hip };
    return SPRITE.feet;
  }

  // A point of the sprite on screen, as it's drawn before she's turned: from her feet, the way she faces.
  flat(sx, sy) {
    const s = this.scale;
    return { x: this.pos.x + (sx - SPRITE.feet.x) * s * this.facing, y: this.pos.y + (sy - SPRITE.feet.y) * s + this.bob };
  }

  // How far she's turned on screen, degrees: her lean or spin,.
  get turn() {
    return this.tilt;
  }

  // ...and where that point really is, once she's turned around her pivot.
  screenPoint(sx, sy) {
    const P = this.pivotPoint();
    const o = this.flat(P.x, P.y);
    const p = this.flat(P.x + (sx - P.x) * (this.sx ?? 1), P.y + (sy - P.y) * (this.sy ?? 1));
    return this.turn ? turnAround(p, o, this.turn * DEG) : p;
  }

  // Inverse of the drawing transform for hit testing and pickup.
  spritePoint(x, y) {
    const P = this.pivotPoint();
    const o = this.flat(P.x, P.y);
    const at = this.turn ? turnAround({ x, y }, o, -this.turn * DEG) : { x, y };
    return {
      x: P.x + (at.x - o.x) * this.facing / (this.scale * (this.sx || 1)),
      y: P.y + (at.y - o.y) / (this.scale * (this.sy || 1)),
    };
  }

  // How far her outline reaches from her middle on screen once turned `deg` (px): { minX, maxX,
  // minY, maxY }, and `low`, the x of her lowest point (where she touches the floor). Her outline
  // at rest, mane and all: she bounces off the edges of the screen with the tips of her mane.
  reachAt(deg, facing = this.facing) {
    const a = deg * DEG, c = Math.cos(a), sn = Math.sin(a), s = this.scale;
    const r = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, low: 0 };
    const hull = this.flight?.tumble && this.spinHulls?.get(this.flight.cel);
    for (const [hx, hy] of hull || this.hull) {
      const x = hx * facing;
      const X = (x * c - hy * sn) * s, Y = (x * sn + hy * c) * s;
      if (X < r.minX) r.minX = X;
      if (X > r.maxX) r.maxX = X;
      if (Y < r.minY) r.minY = Y;
      if (Y > r.maxY) {
        r.maxY = Y;
        r.low = X;
      }
    }
    return r;
  }

  // Flying or lying there, she's placed by her middle: her feet follow from it.
  setMid(c) {
    const s = this.scale;
    this.pos = { x: c.x - (MID.x - SPRITE.feet.x) * s * this.facing, y: c.y - (MID.y - SPRITE.feet.y) * s };
  }

  setView(w, h, floor = h) {
    this.view = { w, h, floor };
    if (this.stance === 'peek' && !this.busy) this.alignPeek();
    if (this.lostTaskbar()) {
      this.pos = this.manuallyPlaced ? { x: this.pos.x, y: this.floor } : this.spot('post');
      this.setStance('stand');
    }
    if (this.stance === 'sit' && this.perch?.id === 'taskbar' && !this.busy) {
      this.trackSeat(this.seat(this.ledge(), clamp(this.perch.dx, 50, w - 60)), performance.now());
    }
    if (this.stance === 'stand') {
      this.pos.x = clamp(this.pos.x, 60, w - 60);
      this.pos.y = clamp(this.pos.y, SPRITE.height * this.scale, floor - 4);
    }
    this.place();
  }

  place() {
    this.dragPositionPending = false;
    const s = this.scale;
    if (this.restFig) { // her resting drawing goes where her ledge goes (a window being moved)
      this.restFig.k = this.restK();
      const at = this.restSpot();
      this.restFig.x = at.x;
      this.restFig.y = at.y;
      // Move the drawing with the window at 60 Hz; its own cels keep their original timing.
      this.restFig.smooth = this.stance === 'sit' && performance.now() - (this.riding ?? -Infinity) < 800;
    }
    const center = this.screenPoint(SPRITE.width / 2, SPRITE.height / 2);
    const half = Math.round((SPRITE.height + 2 * SPRITE.pad) * s) / 2;
    const dpr = globalThis.devicePixelRatio || 1;
    const left = Math.round((center.x - half) * dpr) / dpr;
    const top = Math.round((center.y - half) * dpr) / dpr;
    let move = `translate3d(${left}px, ${top}px, 0)`;
    // flattened against a wall or the floor: squashed on screen, around where she hit it
    const sq = this.squashNow();
    if (sq) {
      const ox = (sq.at.x - left).toFixed(1), oy = (sq.at.y - top).toFixed(1);
      move += ` translate(${ox}px, ${oy}px) scale(${sq.x.toFixed(3)}, ${sq.y.toFixed(3)}) translate(${-ox}px, ${-oy}px)`;
    }
    // Rotate the last held cel around the canvas centre. screenPoint above
    // already moves that centre around the actual grab point.
    if (this.heldCanvas && this.turn) move += ` rotate(${this.turn}deg)`;
    this.root.style.transform = move;
    // lying on her ledge, she rests on it: nothing of her shows below its edge
    const edge = this.lyingOn();
    this.root.style.clipPath = edge === null ? '' : `polygon(-9999px -9999px, 9999px -9999px, 9999px ${edge - top}px, -9999px ${edge - top}px)`;
    if (this.stance === 'peek' && this.peekWindow) {
      const win = this.peekWindow;
      const x = win.x - left, y = win.y - top;
      const bounds = this.peekSide === 'top' ? [-9999, x + win.w, y + 13*s, x]
        : this.peekSide === 'left' ? [y, x + 15*s, y + win.h, -9999]
        : [y, 9999, y + win.h, x + win.w - 15*s];
      const [t,r,b,l] = bounds;
      this.root.style.clipPath = `polygon(${l}px ${t}px,${r}px ${t}px,${r}px ${b}px,${l}px ${b}px)`;
    }
    this.onMove?.(this.head());
  }

  // Lying down on her ledge (all the way over: on the way, her legs still hang in front of it):
  // the y of its edge on screen, else null.
  lyingOn() {
    if (!this.lounge || Math.abs(this.lounge.angle) < LIE - 6 || !this.perch) return null;
    if (this.lostTaskbar()) return null;
    const win = this.perchWin(this.perch.id);
    return win ? win.y + 1 : null;
  }

  // her face on screen, plus `top`: the tips of her mane
  head(at = this.pos, facing = this.facing) {
    if (at === this.pos && this.restFig) return this.restHead(this.restFig);
    const s = this.scale;
    const bob = at === this.pos ? this.bob : 0;
    const dx = (SPRITE.head.x - SPRITE.feet.x) * s * facing;
    const dy = (SPRITE.feet.y - (at === this.pos && this.stance === 'sit' ? CEL.seat.faceY : SPRITE.head.y)) * s;
    if (at === this.pos && !SPUN.has(this.stance) && !this.lounge && (this.tilt || (this.sy ?? 1) !== 1 || (this.sx ?? 1) !== 1)) {
      const face = this.screenPoint(SPRITE.head.x, this.stance === 'sit' ? CEL.seat.faceY : SPRITE.head.y);
      return { ...face, top: this.screenPoint(SPRITE.head.x, 0).y };
    }
    if (at === this.pos && (SPUN.has(this.stance) || this.lounge) && this.tilt) {
      // turned around (held, thrown, lying there): her face where it really is, the tips of her mane above it
      const face = this.screenPoint(SPRITE.head.x, SPRITE.head.y);
      return { ...face, top: face.y - 70 * s };
    }
    return { x: at.x + dx, y: at.y - dy + bob, top: at.y - SPRITE.feet.y * s + bob };
  }

  // Is this screen point on her body? Uses the cut-out's alpha so empty space stays click-through.
  hit(x, y) {
    if (this.restFig && !this.hidden) { // lying as her drawing: its box (a bit in from the corners)
      const f = this.restFig, art = f.layout || STRETCH_REST;
      const w = art.w * f.k, top = f.y - (art.anchor ?? art.h) * f.k;
      if (this.perch?.id === 'taskbar' && y > this.view.floor) return false;
      return x >= f.x - w / 2 + 6 && x <= f.x + w / 2 - 6 && y >= top + 6 && y <= top + art.h * f.k;
    }
    if (this.hidden || this.p.alpha < 0.5) return false;
    if (this.peekWindow) {
      const w = this.peekWindow;
      if (x >= w.x && x <= w.x+w.w && y >= w.y && y <= w.y+w.h) return false;
    }
    if (this.perch?.id === 'taskbar' && y > this.view.floor) return false;
    if (y > (this.lyingOn() ?? Infinity)) return false; // lying on a window: what's cut off under her is the window's
    const at = this.spritePoint(x, y);
    let sx = at.x;
    let sy = at.y;
    if (this.dancing) sy += this.displayPose.danceHop;
    if (!this.dancing && this.p.bend && sy > SPRITE.hip - 16) {
      // same hips as the shader: legs swung around her hip, easing in over the waist
      const k = clamp((sy - (SPRITE.hip - 16)) / 24, 0, 1);
      const a = -this.p.bend * k * k * (3 - 2 * k);
      const dx = sx - MID.x, dy = sy - SPRITE.hip;
      sx = MID.x + dx * Math.cos(a) - dy * Math.sin(a);
      sy = SPRITE.hip + dx * Math.sin(a) + dy * Math.cos(a);
    }
    if (this.p.crouch > 0.5) {
      // crouched: the same bones as the shader (body hunched, legs folded)
      for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) {
        for (const pt of crouchSources(sx + dx, sy + dy, this.p)) {
          const px = Math.round(pt.x), py = Math.round(pt.y);
          if (px < 0 || py < 0 || px >= SPRITE.width || py >= SPRITE.height) continue;
          if (inSilhouette(this.alphaMap, py * SPRITE.width + px)) return true;
        }
      }
      return false;
    }
    const name = this.sprite?.current || 'stand';
    const art = CEL[name];
    const frame = name === 'stretch-standing' ? STRETCH_FRAMES[this.p.stretchFrame ?? 0] : null;
    const mapKey = frame ? name + frame[0] : name;
    if (this.hitMaps && !this.hitMaps.has(mapKey) && this.sprite?.drawing) {
      const rect = [...art.rect];
      const crop = { ...art, rect };
      if (frame) {
        const scale = rect[2] / art.width;
        crop.sourceX = frame[1];
        crop.width = frame[2] - frame[1];
        rect[0] += (frame[1] - frame[0]) * scale;
        rect[1] -= frame[3] * scale;
        rect[2] = crop.width * scale;
      }
      if (name === 'edge' || name === 'top') {
        rect[0] = rect[1] = 0;
        rect[2] = SPRITE.width;
        rect[3] = SPRITE.height;
      }
      this.hitMaps.set(mapKey, this.buildAlphaMap(this.sprite.drawing, crop,
        name === 'spin' ? spinBounds : undefined));
    }
    const alpha = this.hitMaps?.get(mapKey) || this.alphaMap;
    if (frame) {
      const weight = (a, b) => {
        const t = clamp((sy - a) / (b - a), 0, 1);
        return 1 - t * t * (3 - 2 * t);
      };
      sy += weight(350, 418) * this.p.heelLift + weight(162, 232) * this.p.spineLift;
    }
    if (name === 'edge' || name === 'top') {
      // The side drawing extends into the canvas padding left of the rig.
      sx = (sx - art.rect[0]) * SPRITE.width / art.rect[2];
      sy = (sy - art.rect[1]) * SPRITE.height / art.rect[3];
    }
    if (this.p.sit > 0 && name !== 'seat' && this.p.cel !== 'seat' && sy > SPRITE.hip) {
      // same fold as the shader: short thighs, legs ridden up
      const c = lerp(1, 0.3, this.p.sit);
      sy = sy <= SPRITE.hip + THIGH * c ? SPRITE.hip + (sy - SPRITE.hip) / c : sy + THIGH * (1 - c);
    }
    const spinMap = name === 'spin' && this.hitMaps?.has(name);
    const [left, top, width, height] = spinMap ? spinBounds : [0, 0, SPRITE.width, SPRITE.height];
    for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) {
      const px = Math.round(sx + dx - left), py = Math.round(sy + dy - top);
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      if (inSilhouette(alpha, py * width + px)) return true;
    }
    return false;
  }

  faceCenter() {
    this.facing = this.pos.x > this.view.w / 2 ? 1 : -1;
  }

  // Which way is the middle of the screen from her, -1 or 1.
  towardCenter() {
    return this.pos.x > this.view.w / 2 ? -1 : 1;
  }

  // the reaching side of the cut-out points toward screen x
  faceToward(x) {
    this.facing = x < this.pos.x ? 1 : -1;
  }

  get floor() {
    return this.view.floor - 6;
  }

  spot(name) {
    const { w } = this.view;
    const s = this.scale;
    const side = 150 * s + 30;
    switch (name) {
      case 'post':
        return { x: w - side - 30, y: this.floor };
      case 'stage':
        return { x: w * 0.5 + rand(-w * 0.12, w * 0.12), y: this.floor };
      case 'chip': // next to her biochip, bottom left
        return { x: side + 30, y: this.floor };
      default: {
        const y = Math.random() < 0.65 ? this.floor : rand(SPRITE.height * s + 200, this.floor);
        let x = rand(side, w - side);
        if (Math.abs(x - this.pos.x) < w * 0.2) x = clamp(w - x, side, w - side);
        return { x, y };
      }
    }
  }

  // ---------- windows ----------

  setWindows(data, now = performance.now()) {
    this.windows = data;
    if (this.stance === 'peek' && !this.busy) {
      this.alignPeek();
      this.place();
      return;
    }
    if (this.crossing) return; // (v84) her window is crossing to another screen with her: she handles the list from there herself
    if (this.stance !== 'sit' || !this.perch || this.busy || this.dragging) { this.air = null; return; }
    const win = this.perchWin(this.perch.id);
    const dx = win ? clamp(this.perch.dx, 50, win.w - 60) : 0;
    const to = win ? this.seat(win, dx) : null;
    // (v57) her window dragged over to another of your screens: she goes along with it, still sitting on it
    if (this.perch.id !== 'radio' && this.perch.id !== 'taskbar' && this.onLedgeCross) {
      const out = to ? (to.x < 0 || to.x > this.view.w) : null;
      // gone from this screen's list at once (flung over): where she was last, a little past the edge she was nearest
      const last = this.lastSeat;
      const flung = !win && last && (last.x < 120 || last.x > this.view.w - 120) &&
        now - last.t < 1500 && this.seatLostAt != null && now - this.seatLostAt >= 120;
      if (out || flung) {
        const at = out ? to : { x: last.x < 120 ? -40 : this.view.w + 40, y: last.y };
        this.followLedge(at);
        return;
      }
    }
    if (!win || !this.canSit(win) || this.covered(win, win.x + dx)) {
      this.seatMotionAt = null;
      this.seatLostAt ??= now;
      if (!reducedMotion.matches && now - this.seatLostAt < 120) return;
      this.air = null;
      this.fall(); // the ledge is gone (closed, minimized, maximized or covered)
      return;
    }
    this.seatLostAt = null;
    if (this.perch.id !== 'taskbar') this.lastSeat = { x: to.x, y: to.y, t: now };
    // (v57) how fast the ledge goes up or down (px/ms, smoothed): tossed up, she flies up off it
    const prev = this.ledgeAt;
    if (prev && prev.id === this.perch.id) {
      const dt = Math.max(8, now - prev.t);
      const v = clamp((to.y - prev.y) / dt, -6, 6);
      this.ledgeV = now - prev.t > 250 ? v : (this.ledgeV || 0) * 0.4 + v * 0.6;
    } else this.ledgeV = 0;
    this.ledgeAt = { id: this.perch.id, y: to.y, t: now };
    this.seatAt = to;
    if (!reducedMotion.matches && !this.lounge && this.perch.id !== 'taskbar') {
      if (this.air) {
        // in the air over it: the ledge coming up under her pushes her up with it
        if (to.y < this.air.y) { this.air.y = to.y; this.air.vy = Math.min(this.air.vy, this.ledgeV); }
      } else if (this.ledgeV < -1.25 && to.y < this.pos.y) {
        this.seatMotionAt = null;
        this.air = { y: to.y, vy: this.ledgeV, t: now, peak: to.y }; // carried up fast: she keeps going when it stops
      }
    }
    if (this.air) return; // in the air: she moves on her own drawings (flyOffLedge), over where the window is
    this.trackSeat(to, now);
  }

  trackSeat(to, now) {
    this.seatAt = to;
    if (to.x === this.pos.x && to.y === this.pos.y) {
      this.seatMotionAt = null;
      return;
    }
    if (reducedMotion.matches || this.smoothWindowMotion === false) {
      this.pos = to;
      this.seatMotionAt = null;
      if (this.smoothWindowMotion !== false || !this.frameMs) this.place();
      return;
    }
    this.seatMotionAt ??= now;
  }

  advanceSeat(now) {
    const to = this.seatAt;
    const dt = clamp(now - this.seatMotionAt, 0, 50);
    const mix = 1 - Math.exp(-dt / 30);
    const x = this.pos.x + (to.x - this.pos.x) * mix;
    const y = this.pos.y + (to.y - this.pos.y) * mix;
    const settled = Math.hypot(to.x - x, to.y - y) < .5;
    this.pos = settled ? { ...to } : { x, y };
    this.seatMotionAt = settled ? null : now;
    this.riding = now;
  }

  // (v57) Her flight off a window tossed up under her, every drawing: up as fast as it threw her, slowing, and back
  // down onto it (it may have moved meanwhile), a little bump as she lands.
  flyOffLedge(now) {
    const a = this.air;
    if (!a || !this.seatAt) return;
    const dt = Math.min(90, now - a.t);
    a.t = now;
    a.vy += LEDGE_G * dt;
    a.y += a.vy * dt;
    a.peak = Math.min(a.peak, a.y);
    const ground = this.seatAt.y;
    if (a.y >= ground && a.vy > 0) {
      const high = ground - a.peak;
      this.air = null;
      this.pos = { ...this.seatAt };
      if (high > 40) {
        this.voice.play('land');
        this.perform('plop');
        this.fx.burst(this.pos.x, this.pos.y - (SPRITE.feet.y - SPRITE.hip) * this.scale, { count: 6, power: 0.35, spread: 30 });
      }
    } else {
      if (a.vy < 0 && !a.cued && ground - a.y > 30) { a.cued = true; this.voice.play('rise'); }
      this.pos = { x: this.seatAt.x, y: Math.min(a.y, ground) };
    }
    this.place();
  }

  // (v57) Her window carried past the edge of her screen with her on it: her window goes to the screen it's on now
  // (app.js), and she stays on it there. `at`: a point of hers past the edge, on her screen's coordinates.
  // (v84) Through her portal, like every other move to another screen: the lightning takes her off the old screen, and
  // strikes her in on her window on the new one (no half of her left hanging at the edge, no hard cut).
  async followLedge(at) {
    if (this.crossing || this.busy || this.stowed) return;
    this.crossing = true;
    this.busy = true;
    this.air = null;
    const perch = { ...this.perch };
    const face = this.facing;
    let completed = false;
    try {
      this.wake();
      this.onTeleport?.('start');
      const fromHead = await this.vanish({ toward: at });
      this.root.hidden = true; // past the edge: nothing of her left here while her window moves
      this.fx.clear();
      let ok = null;
      try { ok = await this.onLedgeCross(at); } catch { ok = null; }
      this.root.hidden = this.hidden;
      if (ok?.data) this.windows = ok.data;
      const win = ok ? this.perchWin(perch.id) : null;
      if (win && this.canSit(win)) {
        const dx = clamp(perch.dx, 50, win.w - 60);
        const to = this.seat(win, dx);
        this.lastSeat = { x: to.x, y: to.y, t: performance.now() };
        this.ledgeAt = null;
        await this.arrive(to, { stance: 'sit', perch: { id: perch.id, dx }, face, fromHead, beam: false });
      } else {
        // no window there to sit on (or no screen): back to her corner, the way any move goes
        this.lastSeat = null;
        await this.arrive(this.spot('post'), { fromHead });
      }
      completed = true;
    } finally {
      this.crossing = null;
      this.root.hidden = this.hidden;
      this.busy = false;
      if (completed) await this.settle();
      else this.onTeleport?.('end');
    }
  }

  // Where her feet go so that her hips rest on the window's top edge.
  seat(win, dx) {
    return { x: win.x + dx, y: win.y + 3 + (SPRITE.feet.y - SPRITE.hip) * this.scale };
  }

  canSit(win) {
    if (win.id === 'radio') return false;
    if (win.id === 'taskbar') return true;
    // A window can move higher while she is lying flat. Keep it until
    // there is no longer room for this drawing above the title bar.
    const resting = this.restFig && this.perch?.id === win.id;
    const roomAbove = resting ? (this.restFig.layout.anchor ?? this.restFig.layout.h) * this.restK() + 4
      : SPRITE.hip * this.scale + 12;
    return !win.max && !win.fullscreen && win.w > 260 && win.y > roomAbove && win.y < this.view.floor - 80;
  }

  // Is her spot on that ledge hidden under a window that's above it?
  covered(win, x) {
    if (win.id === 'radio'||win.id === 'taskbar') return false; // nothing goes over the taskbar
    const half = 34 * this.scale;
    const { wins } = this.windows;
    for (const o of wins) {
      if (o === win || o.id === win.id) return false; // reached it: everything after is below
      if (o.x < x + half && o.x + o.w > x - half && o.y <= win.y && o.y + o.h >= win.y) return true;
    }
    return false; // window not in the list any more
  }

  // A window she could sit on, the one in front first. Returns { win, dx } or null.
  // The top of the taskbar (the bottom of her screen), as a ledge to sit on like a window's: her
  // legs hang down behind it.
  ledge() {
    return { id: 'taskbar', x: 0, y: this.view.floor, w: this.view.w, h: this.view.h - this.view.floor, max: false };
  }

  // What she's perched on, from its id: a window, or the taskbar.
  perchWin(id) {
    if(id==='radio')return this.playerLedge;
    return id === 'taskbar' ? this.ledge() : this.windows.wins.find((w) => w.id === id);
  }

  hasTaskbarLedge() {
    return this.view.h - this.view.floor > 4;
  }

  restOnTaskbar() {
    return this.restOn !== 'corner' && this.hasTaskbarLedge();
  }

  lostTaskbar() {
    return this.perch?.id === 'taskbar' && !this.hasTaskbarLedge();
  }

  // Back to where she rests: her corner, or sitting on the taskbar below it.
  goHome() {
    if (this.manuallyPlaced) return Promise.resolve();
    const post = this.spot('post');
    if (!this.restOnTaskbar()) return this.teleport(post);
    if (this.stance === 'sit' && this.perch?.id === 'taskbar') return Promise.resolve();
    const left = this.mode === 'idle' && this.wander && Math.random() < .5;
    const dx = left ? this.view.w * rand(.16,.38) : clamp(this.view.w - 440, this.view.w * .6, post.x);
    return this.sitOn({ win: this.ledge(), dx });
  }

  pickSeat({ frontOnly = false, except = null } = {}) {
    const options = [];
    for (const win of this.windows.wins) {
      // The player is a ledge only when the user drops Capri onto it; never pick it as an idle seat.
      if (win.id === 'radio' || win.id === except || !this.canSit(win)) continue;
      // Vary both the window and the place along its top edge. Keep enough
      // room for her full pose at either end instead of clustering at the right.
      const min = Math.max(70, 90*this.scale-win.x);
      const max = Math.min(win.w-70, this.view.w-90*this.scale-win.x);
      if (max < min) continue;
      const dx = [rand(min,max),min,max,(min+max)/2].find(x=>!this.covered(win, win.x+x));
      if (dx !== undefined) options.push({win,dx});
    }
    const front = options.filter((o) => o.win.id === this.windows.fg);
    const candidates = frontOnly ? front : options;
    return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null;
  }

  // ---------- frame loop ----------

  setDanceEnabled(enabled) {
    if (this.danceEnabled === enabled) return;
    this.danceEnabled = enabled;
    this.syncMusicDance(true);
  }

  setMusic(state) {
    const key = state.playing ? JSON.stringify([state.app, state.title, state.artist]) : null;
    if (key === this.trackKey) return;
    if (!key && this.trackKey) this.pausedTrack = this.trackKey;
    const resumed = key && key === this.pausedTrack;
    if (key) this.pausedTrack = null;
    this.trackKey = key;
    const alreadyPlaying = this.music;
    this.music = Boolean(key);
    if (key && !resumed) this.trackDance = this.trackDance ? 3 - this.trackDance : (Math.random() < .5 ? 1 : 2);
    // Track/metadata updates must not reset the phrase or skip its break.
    if (alreadyPlaying && key && this.musicDance) {
      this.musicDance.nextDance = this.trackDance;
      return;
    }
    this.syncMusicDance(resumed);
  }

  syncMusicDance(quickStart) {
    const now = performance.now();
    this.musicDance?.stop(now);
    this.musicDance = null;
    this.dancing = false;
    if (!this.music || !this.danceEnabled) return;
    this.musicDance = new MusicDance(this.sprite, now, { dance: this.trackDance });
    if (quickStart) this.musicDance.due = now + 1200;
    if (!this.stowed && (this.dormant || this.mode === 'sleep')) this.wake();
  }

  interval() {
    if (this.gpuLag && !reducedMotion.matches && this.stance === 'stand' &&
        !this.busy && !this.dragging && !this.pressed && !this.air && !this.gameActive) {
      return Math.max(125, this.frameMs || 0);
    }
    if (this.dancing) return 1000 / this.musicDance.fps;
    if (!this.frameMs) return ON_ONES;
    const interactive = this.dragging || this.seatMotionAt != null || this.stance === 'held' || this.stance === 'fly' ||
      this.air || (this.stance === 'sit' && this.perch && this.perch.id !== 'taskbar');
    return interactive && this.smoothWindowMotion !== false ? 1000 / 60 : this.frameMs;
  }

  loop(now) {
    if (this.hidden || this.stowed || this.dormant) {
      if (this.musicDance?.request) this.musicDance.stop(now);
      this.dancing = false;
      this.loopTimer ||= setTimeout(() => {
        this.loopTimer = 0;
        this.loop(performance.now());
      }, 250);
      return;
    }
    requestAnimationFrame(this.loop);
    // Advance physics on its own deadline, independent of the drawing clock.
    const step = this.interval();
    const ms = 1000 / 60;
    const advance = !ms || now >= (this.nextMotion ?? 0) - 1;
    if (advance) this.nextMotion = this.nextMotion && now-this.nextMotion < ms ? this.nextMotion+ms : now+ms;
    if (advance && this.air) this.flyOffLedge(now);
    if (advance && this.stance === 'sit' && !this.busy && !this.dragging) {
      if (this.seatLostAt != null && now - this.seatLostAt >= 120) this.setWindows(this.windows, now);
      if (this.seatMotionAt != null && !this.air) this.advanceSeat(now);
    }
    const moving = this.recovery || this.braking || this.stance === 'fall' || this.stance === 'fly' || this.stance === 'held';
    if (moving && advance) this.behave(now);
    if (now < (this.nextCelAt || 0) - 1 && this.celStep === step) {
      // Reuse the held drawing. Only its physical rotation follows the display.
      if (this.smoothWindowMotion !== false && (this.stance === 'held' || this.stance === 'fly') && this.spin !== this.drawSpin) {
        this.tilt = this.spin + (this.celLean || 0);
        this.drawSpin = this.spin;
        if (!this.heldCanvas) this.sprite.draw(this.displayPose || this.p, this.turn * DEG, this.facing * this.sx, this.sy);
      }
      if (this.smoothWindowMotion !== false && (this.dragPositionPending || (advance && (moving || this.air || this.stance === 'sit')))) {
        this.applyPendingDrag();
        this.place();
      }
      return;
    }
    this.nextCelAt = this.celStep === step && now - this.nextCelAt < step ? this.nextCelAt + step : now + step;
    this.celStep = step;
    this.applyPendingDrag();
    this.drawFrame(now);
    if (!moving) this.behave(now);
  }

  applyPendingDrag() {
    const point = this.pendingDragPoint;
    if (!point) return;
    this.pendingDragPoint = null;
    if (this.held?.fromRest) this.positionCarry(point.x, point.y);
    else this.pos = {
      x: point.down.pos.x + point.dx,
      y: clamp(point.down.pos.y + point.dy, SPRITE.height * this.scale * 0.5, this.floor),
    };
  }

  drawFrame(now = performance.now()) {
    this.lastDraw = now;
    if (this.music && !this.hidden && !this.stowed && !this.dormant &&
        now - (this.lastNote || 0) > 700 && !this.dancing) {
      this.lastNote = now;
      const h = this.head();
      this.fx.note(h.x + rand(-40, 40) * this.scale, h.top + 10);
    }
    const lag = this.underLoad && !this.busy && !this.dragging && this.stance === 'stand' && !reducedMotion.matches;
    this.animate(lag && !this.act && !this.armBridge ? Math.max(this.base.start, Math.floor(now / 110) * 110) : now);
    const dance = this.musicDance?.pose(now, canShowDance(this, now, reducedMotion.matches));
    this.dancing = Boolean(dance);
    // Reveal the new pose behind the lightning without stretching either sprite.
    const canFlash = !reducedMotion.matches && this.stance === 'stand' &&
      !this.busy && !this.dragging && !this.pressed && !this.hidden && !this.stowed &&
      !this.dormant && !this.recovery && !this.air && !this.stowing;
    if (!canFlash) this.danceTransitionAt = null;
    if (this.dancing !== Boolean(this.danceWasVisible)) {
      this.danceWasVisible = this.dancing;
      if (canFlash) {
        this.danceTransitionAt = now;
        const h = this.head();
        this.fx.strike(h.x, h.top + 65 * this.scale, { reach: 105 * this.scale, count: 3, cross: 1, life: 180, inward: true });
      }
    }
    if (dance) {
      this.tilt = this.bob = 0;
      this.sx = this.sy = 1;
    }
    // Keep teleport frames local to this draw so a new grab cancels them immediately.
    const r = this.recovery;
    let drawing = dance ? { ...this.p, ...dance, bend: 0 } : this.p;
    if (this.danceTransitionAt != null) {
      const age = now - this.danceTransitionAt;
      if (age < 160) {
        const strength = 1 - age / 160;
        drawing = { ...drawing, alpha: drawing.alpha * Math.min(1, age / 55), sil: RED_SIL, silAmount: strength,
          split: 1.5 * strength, glitch: .18 * strength };
      } else this.danceTransitionAt = null;
    }
    if (r && !reducedMotion.matches) {
      const elapsed = now - (now >= r.returnAt ? r.returnAt : r.start);
      if (elapsed < 0) drawing = { ...this.p, alpha: 0 };
      else if (elapsed < 2 * ON_ONES) drawing = {
        ...this.p, sil: elapsed < ON_ONES ? GREEN : INK, silAmount: 1, glitch: .32, split: 3,
      };
    }
    if (!reducedMotion.matches && !this.dragging && !this.gameActive) {
      const noise = now < this.interferenceUntil;
      if (noise || (this.underLoad && now % 3600 < 200)) {
        const step=Math.floor(now/85);
        drawing={...drawing,glitchSeed:step%97,glitch:noise ? .58 : .19,split:noise?3+step%4:1.6};
      }
    }
    if (this.stance === 'held' && this.held?.teleport && now - this.heldAt < 5 * ON_ONES) {
      const frame = Math.floor((now - this.heldAt) / ON_ONES);
      drawing = frame < 3 ? {...drawing, alpha:0} :
        {...drawing, sil:frame === 3 ? RED_SIL : INK, silAmount:.85, split:1.5};
    }
    this.displayPose = drawing;
    this.heldCanvas = this.stance === 'held';
    this.sprite.draw(drawing, this.heldCanvas ? 0 : this.turn * DEG, this.facing * this.sx, this.sy);
    // (v97) her window's icon copies her only while her face is where it should be: lying on a ledge, held, flying or
    // knocked down it showed a piece of her body instead — then her last good face (or her still portrait) stays
    const faceOk = !this.lounge && !this.restFig && !this.restHidden && !this.lying && !SPUN.has(this.stance) && drawing.alpha > 0.6 && !(drawing.silAmount > 0.3);
    this.onDrawn?.(this.canvas, this.facing, this.faceShot, faceOk); // (a WebGL drawing can be copied only now)
    this.place();
  }

  // Pick the drawing: the stance's cycle underneath, the current act on top.
  animate(now) {
    const p = this.p;
    p.glitterDensity = this.glitterDensity ?? 1;
    // Hold highlights for a drawing, and freeze them completely while carried.
    if (!this.dragging && now - (this.seedAt || 0) >= ON_TWOS - 1) { p.seed = Math.random() * 100; this.seedAt = now; }

    const sampleAt = player => player.start + motionTime(now - player.start);
    const under = this.base.sample(sampleAt(this.base));
    const base = under ? this.base.resolve(under.pose, this.facing) : {};
    let act = null;
    let cue = null;
    if (under && under.index !== this.baseIndex) {
      this.baseIndex = under.index;
      if (!this.act) cue = under.cue; // the stance's own cues, when no act is on top
    }
    if (this.act) {
      const drawing = this.act.player.sample(sampleAt(this.act.player));
      if (drawing) {
        act = this.act.player.resolve(drawing.pose, this.facing);
        if (drawing.index !== this.act.index) {
          this.act.index = drawing.index;
          cue = drawing.cue;
        }
      } else {
        this.endAct(true);
      }
    }
    // Keep the idle motion continuous across pose changes and frame rates.
    if (!reducedMotion.matches && this.mode !== 'sleep' && !this.lounge && !this.busy) {
      const elapsed = motionTime(now - this.base.start);
      if (this.base.name === 'stand') {
        // Four pixels of lift in 20 sheet frames. Only the extremities
        // trail the torso; the hips stay centred under the face.
        const phase = elapsed * 2 * Math.PI / (20 * ON_TWOS);
        const breath = Math.cos(phase);
        Object.assign(base, {
          bob: -2 + 2 * breath, hair: -2.5 * Math.cos(phase - .18),
          head: .009 * Math.sin(phase - .35), tilt: 0,
          armL: .045 * breath - .005, armR: .04 * Math.cos(phase - .28),
          kickL: .009 * Math.sin(phase - .6), kickR: .008 * Math.sin(phase + .3),
        });
      } else if (this.stance === 'sit' && !this.p.crouch) {
        const phase = elapsed * 2 * Math.PI / 2250;
        const swing = Math.cos(phase);
        base.kickL = .11 + .105 * swing;
        base.kickR = .11 - .105 * swing;
        base.hair = -2.5 * Math.sin(phase);
        base.head = -.025 * Math.sin(phase - .25);
      }
    }
    const pose = { ...NEUTRAL, ...base, ...act };
    const action = this.act?.player.name;
    if (this.lounge && act) {
      // lying there, her head stays up on her arm: a look or a nod moves it from there
      pose.head = (base.head ?? 0) + (act.head ?? 0);
      pose.mane = (base.mane ?? 0) + (act.mane ?? 0);
    }
    if (this.mode === 'sleep' && this.stance === 'sit' && !act) {
      if (this.lounge) Object.assign(pose, { head: -0.62, mane: -0.14, kickL: 0.22 }); // dozing off lying there, head drooping
      else if (this.p.crouch > 2.5) Object.assign(pose, { head: 0.5, mane: -0.14, hunch: 28, armL: -1.2, longL: 1.1, armR: -0.55 }); // dozing hunched, head hanging
      else if (this.p.crouch > 1.5) Object.assign(pose, { head: 0.3, mane: -0.1, hunch: 10, kickL: 0.04, kickR: 0.02, armL: -1.0, longL: 1.06, armR: -0.42 }); // dozing sideways, head drooping
      else if (this.p.crouch > 0.5) Object.assign(pose, { head: 0.34, mane: -0.12, hunch: 18, kickL: -0.03, kickR: -0.03, armL: -1.12, longL: 1.16, armR: -0.95, longR: 1.1 }); // dozing crouched, head on her knees
      else Object.assign(pose, { head: 0.12, mane: -0.1, kickL: 0.03, kickR: 0.03, armL: -0.45, armR: -0.45 }); // dozing on the ledge
    }
    if (this.stance === 'fly') this.flyPose(pose);
    if (this.stance === 'held' && this.held && !reducedMotion.matches) {
      pose.armL = pose.armR = 0;
      pose.longL = pose.longR = 1;
      const age = motionTime(Math.max(0, now - this.heldAt));
      pose.sy = 1 + .035 * Math.exp(-age / 100) * Math.cos(age / 64);
      pose.sx = 1 - (pose.sy - 1) * .5;
      const breath = Math.sin(age * .00236);
      pose.hair = breath * 1.6 - this.spin * this.facing * .22;
      pose.head = .035 * breath - this.spin * this.facing * .004;
      pose.mane = Math.min(.13, Math.abs(this.spin) * .007);
      // The shins trail behind a sweep, unless the grab itself is on a leg.
      const { y } = this.held.at;
      const lean = this.spin * this.facing / 19;
      const lift = 1 - Math.exp(-age / 90);
      const freeLegs = clamp((300 - y) / 80, 0, 1);
      const lag = clamp(lean * .15 + this.facing * this.held.velocity * .0005, -.23, .23);
      pose.kickL = freeLegs * lift * (.17 + lag + .055 * breath);
      pose.kickR = freeLegs * lift * (.04 - lag - .05 * breath);

      // The carry rig takes a single lateral displacement in logical pixels.
      pose.kickL = (pose.kickL - pose.kickR) * 28;
    }
    if (this.stance === 'fall' && !reducedMotion.matches) {
      const speed = clamp(this.vy / 1250, 0, 1);
      pose.armL = .16 + .28 * speed;
      pose.armR = .38 + .47 * speed;
      pose.kickL = .16 * (1 - speed);
      pose.kickR = .1 * speed;
      pose.mane = .21 * speed;
      pose.head = .06 * speed;
    }
    if (this.braking) {
      const b = this.braking;
      const age = motionTime(Math.max(0, now - b.start));
      const stop = clamp((now - b.start) / b.duration, 0, 1);
      const settle = Math.max(0, age - b.duration) / 260;
      const weight = 1 - ease.inOut(clamp(settle, 0, 1));
      const spring = Math.exp(-age / 118) * Math.sin(age / 52);
      const slide = b.dir * this.facing;
      const armAge = Math.floor(age / ON_ONES) * ON_ONES;
      const brace = 1 - ease.inOut(clamp((armAge - b.duration) / 220, 0, 1));
      const spread = brace * (1 + .14 * Math.sin(Math.PI * clamp(armAge / 115, 0, 1)));
      Object.assign(pose, {
        sy: 1 - b.power * (.065 * weight + .13 * spring),
        sx: 1 + b.power * (.045 * weight + .05 * spring),
        tilt: -b.dir * (7 - stop * 5) * weight,
        bob: -Math.abs(b.dir) * (4 - stop * 3) * weight * this.scale,
        armL: lerp(base.armL ?? 0, .19 + .27 * slide, spread),
        armR: lerp(base.armR ?? 0, .49 - .29 * slide, spread),
        kickL: (.16 + .06 * slide) * weight, kickR: (.16 - .06 * slide) * weight,
        head: (.1 * spring + .04 * weight) * b.power, hair: -slide * 5 * weight,
      });
    }
    if (this.recovery && !reducedMotion.matches) {
      const { start, shake } = this.recovery;
      // Hold the weight shifts on twos. The hand follows the head through the shake.
      const t = Math.floor(Math.max(0, now - start) / ON_TWOS) * ON_TWOS;
      const weight = clamp((shake - now) / 420, 0, 1);
      const sway = Math.sin(t * .006) * weight;
      const snap = Math.max(0, Math.floor((now - shake) / ON_ONES));
      const nod = [0, -.12, -.16, .14, .11, -.09, -.05, .045, .02][snap] || 0;
      Object.assign(pose, {
        tilt: 2.2 * sway, head: nod - .035 * sway, hair: 1.5 * sway - 16 * nod,
        kickL: 0, kickR: 0, bob: -1 * sway * sway * this.scale,
      });
    }
    if (this.override) Object.assign(pose, this.override);

    const target = bodyCel(this, action, now, reducedMotion.matches);
    p.cel = this.stowCel || standingCel(this, target, now, action, pose);
    // The red arm already hangs vertically in the standing sheet. A shared
    // inward rotation pushes it through the hip before the other arm settles.
    const resting = !action || this.armBridge || action === 'talk' || action === 'curious';
    if (resting && p.cel === 'stand' && this.stance === 'stand' && !this.pointing && !this.override && !this.stowing && !this.braking) {
      pose.armL = Math.max(-.34, pose.armL);
      pose.armR = Math.max(.035, pose.armR);
      pose.longL = Math.max(.94, pose.longL);
      pose.longR = Math.max(.96, pose.longR);
      pose.sx = pose.sy = 1;
    } else if (p.cel === 'seat' && !this.lounge && resting) {
      // Keep the palms outside the hips even while the seat texture loads.
      pose.armL = -.22;
      pose.armR = .08;
      pose.longL = pose.longR = 1;
      pose.sx = pose.sy = 1;
    }
    p.head = pose.head;
    p.mane = pose.mane;
    p.hair = pose.hair;
    p.petSpread = 0;
    if (this.petFlutter && !reducedMotion.matches) {
      const age = Math.max(0, now - this.petFlutter.time);
      const wave = Math.exp(-age / 240) * Math.cos(age / 65) * this.petFlutter.strength;
      p.hair += wave;
      p.petSpread = Math.exp(-age / 340) * Math.cos(age / 85) *
        Math.abs(this.petFlutter.strength) * 0.9;
      if (age > 1200) this.petFlutter = null;
    }
    p.armL = pose.armL;
    p.armR = pose.armR;
    p.longL = pose.longL;
    p.longR = pose.longR;
    p.kickL = pose.kickL;
    p.kickR = pose.kickR;
    p.bend = pose.bend;
    p.hunch = p.crouch > 0.5 ? pose.hunch : 0;
    p.expression = this.memeEyes ? 0 : faceCel(this, action, now, reducedMotion.matches);
    if (this.stance === 'peek') {
      // Keep her grip on the edge.
      pose.tilt = pose.bob = 0;
      pose.sx = pose.sy = 1;
    }
    p.smear = [0, 0];
    p.echo = [0, 0];
    // on a ledge she stays seated: no lifting off it, no sinking through it
    const bob = this.stance === 'sit' ? clamp(pose.bob, -3, 2) : pose.bob;
    const spun = SPUN.has(this.stance);
    this.bob = spun || this.dragging ? 0 : bob;
    this.drawSpin = this.spin;
    this.celLean = pose.tilt;
    this.tilt = spun ? this.spin + pose.tilt : pose.tilt;
    if (this.lounge && !this.lounge.art) {
      const { side, angle } = this.lounge;
      this.tilt += side * angle;
      this.bob -= LIE_LIFT * this.scale * Math.max(0, Math.sin(angle * DEG));
    }
    this.sx = pose.sx;
    this.sy = pose.sy;
    if (this.debug) Object.assign(p, this.debug); // --dev pose overrides
    if (cue) this.onCue(cue);
  }

  behave(now) {
    if (occupied(this) || this.music || this.musicDance?.manual) {
      if (this.mode === 'sleep') this.setMode('idle');
      this.lastActivity = now;
    }
    if (this.stance === 'fall') {
      this.updateFall(now);
      return;
    }
    if (this.stance === 'fly') {
      this.updateFly(now);
      return;
    }
    if (this.stance === 'held') {
      this.swing(now);
      if (this.rapidStars && now >= this.rapidStars.born + this.rapidStars.life) this.rapidStars = null;
      const points = this.track || [];
      let distance = 0;
      for (let i = 1; i < points.length; i++) distance += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      const span = points.length > 1 ? Math.max(12, points.at(-1).t - points[0].t) : 0;
      const rapid = span > 0 && now - points.at(-1).t < 100 && distance * 1000 / span > 2200;
      if (rapid) this.rapidMoveUntil = now + 180;
      if (now < this.rapidMoveUntil) {
        if (!this.rapidMoveSince) this.rapidMoveSince = now;
        if (now - this.rapidMoveSince >= 2000) {
          if (!this.rapidStars || now - this.rapidStars.born >= this.rapidStars.life) {
            this.rapidStars = this.fx.dizzy(() => { const h = this.head(); return { x: h.x, y: h.top + 10 }; }, { life: 3200 });
          }
          this.rapidStars.life = now - this.rapidStars.born + 3200;
          if (!this.heldDizzySaid) {
            this.heldDizzySaid = true;
            this.onHeld?.('dizzy');
          }
        }
      } else {
        this.rapidMoveSince = 0;
      }
      if (!this.heldLongSaid && this.heldAt && now - this.heldAt >= 9000) {
        this.heldLongSaid = true;
        this.onHeld?.('long');
      }
      return;
    }
    if (this.recovery) {
      const r = this.recovery;
      if (now >= r.shake) this.rapidStars = null;
      if (now >= r.returnAt + 2 * ON_ONES || reducedMotion.matches) this.recovery = null;
      else if (now >= r.returnAt && !r.returned) {
        r.returned = true;
        this.recoveryStrike();
      } else if (now >= r.start && !r.arrived) {
        r.arrived = true;
        this.recoveryStrike();
      }
      if (this.recovery && !this.braking) return;
    }
    if (this.braking) {
      if (!this.pressed) this.advanceBrake(now);
      return;
    }
    if (this.pressed) return;
    if (this.busy || this.dragging || this.stowing) return;
    // (v98) her line or her chat is up: she keeps still so it can be read — no twitches, no wandering off, no lying
    // down, no teleports (her panel follows her, so every move of hers jerked the text away). Afterwards a moment more.
    if (!this.musicDance?.manual && this.calm?.()) {
      this.calmUntil = now + 2500;
      this.nextMove = Math.max(this.nextMove, now + 6000);
      this.nextTwitch = Math.max(this.nextTwitch, now + 4000);
      this.nextHome = Math.max(this.nextHome || 0, now + 6000);
      return;
    }
    if (!this.musicDance?.manual && now < (this.calmUntil || 0)) return;

    if (canPrepareDance(this, reducedMotion.matches) && now >= this.musicDance.prepareAt) {
      if (this.mode === 'sleep') this.wake();
      if (['sit', 'peek', 'down'].includes(this.stance) && !this.musicDance.gettingUp) {
        const dance = this.musicDance;
        dance.gettingUp = true;
        this.teleport({ x: clamp(this.pos.x, 100, this.view.w - 100), y: this.floor })
          .finally(() => { dance.gettingUp = false; });
        return;
      }
      // Keep her standing as the next phrase loads and while it plays.
      this.restAt = Math.max(this.restAt, now + 3000);
      this.nextMove = Math.max(this.nextMove, now + 3000);
      this.nextTwitch = Math.max(this.nextTwitch, now + 3000);
    }

    if (this.dancing) {
      const { period, start } = this.musicDance.active;
      const beat = Math.floor((now - start) / period - .5);
      if (beat >= 0 && this.musicDance.active.lastBeat !== beat) {
        this.musicDance.active.lastBeat = beat;
        this.lastNote = now;
        const h = this.head();
        this.fx.note(h.x + rand(-40, 40) * this.scale, h.top + 10);
      }
      return;
    }

    if (this.stretchStart != null) return;
    if (now > this.nextTwitch) {
      this.nextTwitch = now + rand(5000, 13000);
      if (!reducedMotion.matches && this.mode !== 'sleep') this.twitch();
    }

    // a shard of her mane breaks off now and then and drifts away
    if (now > this.nextShed) {
      this.nextShed = now + rand(4000, 11000) * (this.mode === 'sleep' ? 2.5 : 1);
      if (!reducedMotion.matches && this.stance !== 'peek') this.shed();
    }

    if (this.mode === 'idle' && this.systemIdle >= SLEEP_AFTER &&
        now - this.lastActivity >= SLEEP_AFTER) this.setMode('sleep');
    // Keep the sleeping figure visible instead of replacing it with a floating mask.

    if (this.stance === 'peek' && now > this.peekUntil) {
      this.unpeek();
      return;
    }

    if (this.reactAngry(now)) return;

    if (now < this.restFig?.settleUntil || this.restWhenFree(now)) return;
    if (this.mode === 'idle' && now > this.nextPossess && !this.act && !this.speaking && !this.thinking
        && !this.dragging && !this.pressed && !this.lounge && this.canPossess()) {
      this.nextPossess = now + rand(120000, 240000);
      this.possess({ angry: Boolean(this.isAngry?.()) });
    }
    if (this.mode === 'idle' && !this.busy && now > this.nextMove && !this.act && !this.speaking && !this.thinking &&
        !this.pointing && !this.pet?.since && !this.lounge?.rising && !this.restFig?.talkLoop &&
        (!this.lounge || this.restFig)) {
      this.nextMove = now + (this.stance === 'sit' ? rand(36000, 58000) : rand(43000, 71000)); // sitting on a window she gets restless sooner
      this.wanderStep();
    }

    // music playing on the PC: little green notes float up over her head
    if (this.music && !this.stowed && !this.dormant && now - (this.lastNote || 0) > 700) {
      this.lastNote = now;
      const h = this.head();
      this.fx.note(h.x + rand(-40, 40) * this.scale, h.top + 10);
    }

    if (this.mode === 'work' && !this.stare && now - this.lastGlyph > 420) {
      this.lastGlyph = now;
      const h = this.head();
      this.fx.glyph(h.x, h.y - 30);
    }
  }

  // Count from landing. A short action delays a change of pose without
  // starting the wait all over again. The frame loop already pauses for chat.
  restWhenFree(now) {
    if (!canRest(this)) return false;
    if (this.stance === 'sit' && this.perch && now >= this.restAt) {
      this.restAt = now + 1000; // retry if the pose changed during image decoding
      this.lieDown();
      return true;
    }
    if (this.stance !== 'stand' || this.mode !== 'idle' || now < this.nextHome) return false;
    if (this.armBridge || (this.idleSince != null && now - this.idleSince >= POSE_MS &&
        now - this.idleSince < POSE_MS * STANCES.length)) return false;
    if (now < this.restAt || now - this.lastActivity < 12000) return false;
    const post = this.spot('post');
    if (!this.manuallyPlaced && (this.restOnTaskbar() || Math.hypot(post.x - this.pos.x, post.y - this.pos.y) > 8)) {
      this.nextHome = now + 8000;
      this.goHome();
      return true;
    }
    if (!this.restOnTaskbar() || Math.abs(this.pos.y - this.floor) > 8) return false;
    // Keep her where she was dropped, even with wandering disabled.
    const dx = this.pos.x;
    this.teleport(this.seat(this.ledge(), dx), {
      stance: 'sit', perch: { id: 'taskbar', dx, floor: true }, face: this.facing,
    });
    return true;
  }

  // What she does with herself when nobody needs her.
  wanderStep() {
    if (this.manuallyPlaced && this.wander && performance.now() >= this.placedUntil) {
      this.manuallyPlaced = false;
    }
    if (this.manuallyPlaced || !this.wander || this.stance === 'peek') {
      if (this.stance !== 'peek') this.flourish();
      return;
    }
    // A window visit is available from a ledge too. Space it out and avoid
    // repeating the same edge. An active conversation always takes priority.
    const now = performance.now();
    if (this.perch?.id !== 'radio' && !reducedMotion.matches && now >= this.nextPeek) {
      const sides = ['left','right','top'].filter(edge => this.peekTarget(edge));
      if (sides.length) {
        this.nextPeek = now + rand(135000, 210000);
        this.lastEdge = pick(sides.length > 1 ? sides.filter(edge => edge !== this.lastEdge) : sides);
        this.peek(this.lastEdge);
        return;
      }
      this.nextPeek = now + 15000;
    }
    // attached to you (bond.js): now and then she just comes over to where your pointer is
    if (this.fondness >= 3 && this.mouse && Math.random() < 0.2) {
      const to = this.summonSpot(this.mouse);
      if (Math.hypot(to.x - this.pos.x, to.y - this.pos.y) > 200) {
        this.teleport(to, { face: this.mouse.x < to.x ? 1 : -1 }).then(() => this.perform('curious', this.mouse && this.mouse.x < this.pos.x ? -1 : 1));
        return;
      }
    }
    if (this.perch?.id !== 'radio' && this.stance === 'sit' && Math.random() < .35) {
      const seat = this.pickSeat({except:this.perch?.id});
      if (seat) { this.sitOn(seat); return; }
    }
    if (this.lounge) {
      this.flourish(); // lying there: she stays a while longer, or gets back up
      return;
    }
    if (this.stance === 'sit' && this.perch?.id === 'taskbar') {
      // nothing to hop off or take over down there: a flourish, or off for a bit (she comes back)
      if (Math.random() < 0.6) this.flourish();
      else this.teleport(this.spot('random'));
      return;
    }
    if (this.stance === 'sit') {
      const r = Math.random();
      // (v75) resting comes first: seated and bored, she lies back more often than anything else
      if (!this.lounge && Math.random() < 0.5) { this.lieDown(); return; }
      // she likes getting into windows: the most likely thing she does on one
      if (r < 0.6 && this.canPossess()) this.possess({ angry: Boolean(this.isAngry?.()) });
      else if (r < 0.7) this.flourish();
      else if (r < 0.85) this.fall(); // just hops off the ledge
      else this.teleport(this.spot('random'));
      return;
    }
    const seat = this.pickSeat();
    const r = Math.random();
    if (seat && r < 0.5) this.sitOn(seat);
    else if (r < 0.72) this.teleport(this.spot('random'));
    else this.flourish();
  }

  flourish() {
    if(this.perch?.id==='radio')return;
    if (this.memeEyes) {
      if (this.stance === 'stand') this.perform(pick(['spin', 'hop']), this.towardCenter());
      return;
    }
    if (this.lounge?.art && !reducedMotion.matches && !this.restFig?.talkLoop && Date.now() >= this.lounge.turnAt && Math.random() < 0.25) {
      this.turnOver();
    } else if (this.lounge) {
      if (Math.random() < .4) this.getUp();
      else if (this.restFig && !reducedMotion.matches) this.restFig.lookAt = performance.now();
    } else if (this.stance === 'sit') {
      if (Math.random() < 0.75) this.lieDown();
      else this.perform(pick(['look', 'look', 'split']));
    } else if (!reducedMotion.matches && Math.random() < .22) {
      this.waveUntil = performance.now() + 2000;
    } else this.perform(pick(['spin', 'look', 'hop', 'curious', 'split']), this.towardCenter());
  }

  // Decode before hiding the seat. A slow load must not leave the ledge empty.
  async lieDown({ pose, force = false } = {}) {
    if (this.lounge || this.stance !== 'sit' || (this.busy && !force) || this.act || this.pointing) return;
    const perch = this.perch;
    pose ??= REST_CYCLE[this.restIndex ?? 0];
    if (!await this.fx.prepareLedge()) return;
    if (this.perch !== perch || (!force && (this.calm?.() || this.dragging))) return;
    if (this.lounge || this.stance !== 'sit' || (this.busy && !force) || this.act || this.pointing || this.hidden || this.stowed || this.dormant) return;
    if (force) this.p.alpha = 0;
    const from = this.head();
    const layout = LEDGE_POSES[pose];
    this.restIndex = (REST_CYCLE.indexOf(pose) + 1) % REST_CYCLE.length;
    const lounge = { side: this.facing, angle: LIE, rising: null, art: true, fig: null, layout };
    this.lounge = lounge;
    this.restHidden = true; // her sprite is out of it from here: nothing may bring it back until she gets up
    this.p.crouch = 0;
    const p = this.p, s = this.scale, k = this.restK();
    const calm = reducedMotion.matches;
    const gone = () => this.lounge !== lounge;
    if (!calm && !force) {
      p.sil = RED_SIL;
      p.silAmount = 1;
      this.drawFrame();
      await sleep(ON_ONES);
      if (gone()) return;
      this.voice.play('teleport-out');
      Object.assign(p, { alpha: 0, silAmount: 0 });
      this.drawFrame();
      const spot = this.restSpot();
      this.fx.travel(from, { x: spot.x, y: spot.y - (layout.anchor ?? layout.h) * k * 0.4 }, { life: 110, reach: 50 * s + 20, sharp: true });
      await sleep(110 - ON_ONES);
      if (gone()) return;
    } else p.alpha = 0;
    const at = this.restSpot();
    const fig = this.fx.lying({ x: at.x, y: at.y, side: lounge.side, k, pose,
      still: calm, density: () => this.glitterDensity ?? 1, sparkle: () => Math.max(.85, this.p.sparkle ?? 1), asleep: () => this.mode === 'sleep',
      visible: () => !(this.hidden || this.stowed || this.dormant) });
    fig.layout = layout;
    fig.yawnAfter = this.nextStretch ?? 0;
    fig.onStretch = now => {
      this.nextStretch = fig.yawnAfter = now + 120000;
      fig.settleUntil = now + 25000;
      lounge.turnAt = Date.now() + 25000;
      this.nextMove = Math.max(this.nextMove, fig.settleUntil);
    };
    this.restFig = fig;
    if (this.speaking) this.restTalking(true);
    lounge.fig = fig;
    this.place(); // publish the resting head position to the dialog immediately
    this.voice.play('land');
    if (!calm) {
      this.fx.strike(at.x, at.y - (layout.anchor ?? layout.h) * k * 0.4, { reach: 100 * s + 30, count: 3, life: 260, inward: true, dir: Math.atan2(at.y - from.y, at.x - from.x) + Math.PI, cone: 0.25, width: 1.4 });
      fig.flash = 1;
      fig.shake = 5;
      await sleep(ON_ONES);
      if (gone()) return;
      fig.flash = 2;
      await sleep(ON_ONES);
      if (gone()) return;
      fig.flash = 0;
      fig.enter?.(); // the supplied glitch entry starts after the lightning
      await sleep(ON_TWOS);
      fig.shake = 0;
    }
    this.restLoop(lounge, fig);
  }

  // Leave the pose in place through conversation, sleep and petting.
  async restLoop(lounge, fig) {
    const alive = () => this.lounge === lounge && this.restFig === fig;
    await sleep(ON_TWOS * 2);
    // (v86) she does not lie the same way for ever: after a while (and now and then again) she turns over
    lounge.turnAt = Date.now() + rand(38000, 62000);
    while (alive()) {
      if (Date.now() > lounge.turnAt && !fig.talkLoop && !this.pet?.since && !this.calm?.() && !reducedMotion.matches) {
        if (!this.busy && !this.act && !this.pointing && !this.dormant && !this.stowed && this.mode === 'idle' && Math.random() < 0.6) {
          await this.turnOver();
          if (!alive()) return;
          lounge.turnAt = Date.now() + rand(38000, 62000);
        } else lounge.turnAt = Date.now() + rand(15000, 30000);
      }
      if (!fig.talkLoop && !reducedMotion.matches && this.mode !== 'sleep' && Math.random() < .12) {
        fig.glitchBurst?.(rand(110, 180), .5);
      }
      await sleep(rand(3200, 5500));
    }
  }

  // Her mouth, on twos, for as long as she is saying something lying there (v77: it used to move for half a second and stop,
  // however long she spoke): each call extends it (a streamed answer calls it with every piece); restTalking(true) keeps it
  // going until restTalking(false) (her voice).
  async restTalk(ms = 1600) {
    this.restTalking(true, ms);
  }

  restTalking(on, ms = 0) {
    const fig = this.restFig;
    if (!fig) return;
    if (!on) { fig.talkUntil = 0; return; }
    fig.talkUntil = ms ? Math.max(fig.talkUntil || 0, Date.now() + ms) : Infinity;
    if (fig.talkLoop) return;
    if (!reducedMotion.matches) fig.glitchBurst?.(100, .35);
    fig.talkLoop = true;
    (async () => {
      const start = performance.now();
      while (this.restFig === fig) {
        if (Date.now() < (fig.talkUntil || 0)) {
          fig.face = reducedMotion.matches ? 1 : mouthFrame(performance.now() - start);
        } else if (fig.face === 1 && !reducedMotion.matches) {
          fig.face = .5;
        } else break;
        await sleep(ON_TWOS);
      }
      fig.talkLoop = false;
      if (this.restFig === fig) fig.face = 0;
    })();
  }

  restK() {
    const art = this.lounge?.layout || STRETCH_REST;
    const win = this.perch && this.perchWin(this.perch.id);
    const available = win?.id === 'radio' ? Math.min(this.view.w, win.w) : this.view.w;
    return Math.min(this.scale / art.unit, (available - 8) / art.w);
  }

  // The middle of its bottom edge: on her ledge, where she sits (kept inside her window).
  restSpot() {
    const art = this.lounge?.layout || STRETCH_REST;
    const s = this.scale, w = art.w * this.restK();
    let x = this.pos.x;
    const win = this.perch ? this.perchWin(this.perch.id) : null;
    if(win?.id==='radio')return {x:win.x+win.w/2,y:win.y+Math.round(115*this.restK())};
    if (win && win.id !== 'taskbar') {
      const left = this.seatMotionAt != null ? win.x + this.pos.x - this.seatAt.x : win.x;
      x = win.w < w + 8 ? left + win.w / 2 : clamp(x, left + w / 2 + 4, left + win.w - w / 2 - 4);
    }
    return { x: clamp(x, w / 2 + 4, this.view.w - w / 2 - 4), y: this.pos.y - (SPRITE.feet.y - SPRITE.hip) * s - 2 };
  }

  // Her face on that drawing, and the tips of her mane.
  restHead(fig) {
    const art = fig.layout || STRETCH_REST;
    const head = fig.reaching ? art.reachHead : art.head;
    return { x: fig.x + fig.side * head.x * fig.k, y: fig.y + head.y * fig.k, top: fig.y - (art.anchor ?? art.h) * fig.k };
  }

  // Getting up (or leaving) as lightning: the bolt runs the length of her as she lies, her drawing tears, two impact
  // frames, and she's gone. (v91) The same picture every time a drawing of hers is taken by the lightning.
  async restFlash(fig) {
    if (reducedMotion.matches) return;
    const head = this.restHead(fig);
    const mid = { x: fig.x, y: (head.top + fig.y) / 2 };
    this.fx.strike(mid.x, mid.y, {
      reach: Math.max(110, Math.abs(fig.y - head.top) * 1.5), count: 2, life: 260,
      dir: fig.side >= 0 ? 0 : Math.PI, cone: 0.22, width: 1.3,
    });
    fig.glitchUntil = 0;
    fig.shake = 0;
    await sleep(ON_ONES);
    fig.flash = 1;
    fig.flashUntil = performance.now() + ON_ONES;
    await sleep(ON_ONES);
    fig.flash = 2;
    fig.flashUntil = performance.now() + ON_ONES;
    await sleep(ON_ONES);
    fig.flash = 0;
  }

  // Up from resting: the same hard bolt, back up to where she sits, and she's there on the strike.
  async restUp(lounge) {
    const fig = lounge.fig;
    const p = this.p;
    if (!fig) { // still on her way down: she just stays as she was
      this.liftRest();
      this.lounge = null;
      return;
    }
    const head = this.restHead(fig);
    await this.restFlash(fig);
    if (this.lounge !== lounge) return;
    const perch = this.perch;
    const to = { ...this.pos };
    fig.stop();
    this.restFig = null;
    this.restHidden = false;
    this.lounge = null;
    p.silAmount = 0;
    await this.arrive(to, { stance: 'sit', perch, face: lounge.side, fromHead: head });
  }

  // Off somewhere else while lying there (a teleport, taking a window over): the drawing goes in lightning. Her face, for
  // where it leaves from.
  async restVanish() {
    const lounge = this.lounge;
    const fig = this.restFig;
    const head = this.restHead(fig);
    await this.restFlash(fig);
    fig.stop();
    this.restFig = null;
    this.restHidden = false; // her sprite stays out (alpha 0) until arrive() shows her
    this.lounge = null;
    Object.assign(this.p, { alpha: 0, silAmount: 0 });
    void lounge;
    return head;
  }

  // Her resting drawing goes and she's herself again, at once (picked up, anything that moves her).
  liftRest() {
    this.restHidden = false;
    this.restFig?.stop();
    this.restFig = null;
    Object.assign(this.p, { alpha: this.mode === 'sleep' ? 0.55 : 1, silAmount: 0, glitch: 0, split: 0 });
    if (!this.dragging) this.twitch();
  }

  // Keep the ledge, speech loop and pointer target throughout the bolt.
  async turnOver() {
    const lounge = this.lounge, fig = this.restFig;
    if (!lounge?.art || !fig || lounge.turning || fig.reaching || fig.roll) return;
    const interrupted = () => this.lounge !== lounge || this.restFig !== fig || lounge.rising ||
      this.dragging || this.busy || fig.talkLoop || this.pet?.since || this.mode === 'sleep';
    if (interrupted()) return;
    lounge.turning = true;
    try {
      if (!reducedMotion.matches) {
        fig.lookAt = performance.now();
        await sleep(ON_TWOS * 1.5);
        if (interrupted() || fig.reaching) return;
      }
      if (!reducedMotion.matches) {
        await this.restFlash(fig);
        if (interrupted()) { fig.shake = 0; return; }
      }
      fig.pose = REST_CYCLE[this.restIndex];
      this.restIndex = (this.restIndex + 1) % REST_CYCLE.length;
      lounge.layout = fig.layout = LEDGE_POSES[fig.pose];
      fig.skipYawn = null;
      fig.enter();
      this.place();
      if (!reducedMotion.matches) {
        fig.shake = 0;
        fig.flash = 1;
        fig.flashUntil = performance.now() + ON_ONES * 2;
        this.fx.strike(fig.x, fig.y - 85 * fig.k, {reach: 170 * this.scale, count: 3, inward: true, life: 210});
        await sleep(ON_ONES * 2);
        fig.flash = 0;
      }
    } finally {
      lounge.turning = false;
    }
  }

  // Back up from lying there: a push, her arms coming back out of her, her legs swinging back down
  // as she sits up past upright, then she settles on her seat. Resolves once she's sitting (at
  // once if she wasn't lying down).
  getUp() {
    const lounge = this.lounge;
    if (!lounge) return Promise.resolve();
    if (lounge.art) {
      lounge.rising ??= this.restUp(lounge);
      return lounge.rising;
    }
    // (v91) every way of lying is a drawing of hers now (lieDown), so there is no sprite-by-sprite rising left to do
    this.liftRest();
    this.lounge = null;
    this.p.sit = 1;
    this.p.crouch = this.crouchSeat();
    this.base = this.restBase();
    return Promise.resolve();
  }

  // ---------- acting ----------

  // Play an act from acting.js. Resolves when it's over (or cut off by a stronger one).
  perform(name, dir = 0, { reach = 1 } = {}) {
    if (this.stowed || this.dormant) return Promise.resolve(); // nobody to act: she's in her biochip, or just her mask
    if (SPUN.has(this.stance)) return Promise.resolve(); // held, flying or knocked down: not now
    if (this.lounge?.art && this.restFig && LYING_ACTS.has(name)) return name === 'talk' ? this.restTalk() : Promise.resolve(); // her drawing has only its faces
    if (this.lounge && !LYING_ACTS.has(name)) return this.getUp().then(() => this.perform(name, dir, { reach }));
    const act = ACTS[name];
    if (!act) return Promise.resolve();
    if (reducedMotion.matches && act.fps === 24) {
      if (act.flip) this.facing *= -1;
      return Promise.resolve();
    }
    const next = new Player(name, { dir, reach });
    // If she is already looking with her hands behind her, keep that
    // drawing when the pointer reaches her instead of resetting her arms.
    if (name === 'curious' && this.p.cel === 'relaxed') next.start -= 6 * ON_TWOS;
    if (this.act && this.act.player.priority > next.priority) return Promise.resolve();
    this.endAct(false);
    return new Promise((done) => {
      this.act = { player: next, done };
    });
  }

  endAct(completed) {
    const current = this.act;
    if (!current) return;
    this.act = null;
    if (completed && current.player.act.flip) this.facing *= -1;
    current.done();
  }

  setStance(stance, { perch = null, peekSide = null, dir = 0 } = {}) {
    if (stance === 'sit' && perch?.id === 'taskbar' && !this.hasTaskbarLedge()) {
      stance = 'stand';
      perch = null;
      this.pos.y = this.floor;
    }
    this.braking = null;
    this.idleSince = this.armBridge = null;
    if (stance !== 'sit') this.air = null;
    this.seatMotionAt = this.seatLostAt = this.ledgeAt = this.lastSeat = null;
    this.recovery = null;
    if (this.rapidStars && !['stand', 'sit', 'fly', 'fall'].includes(stance)) {
      this.rapidStars.life = 0;
      this.rapidStars = null;
    }
    if (this.restHidden) this.liftRest(); // picked up, dropped, anything: her resting drawing goes, she's herself
    this.stance = stance;
    this.perch = perch;
    this.peekSide = peekSide;
    if (stance !== 'peek') this.peekWindow = null;
    this.p.sit = stance === 'sit' ? 1 : 0;
    this.restAt = performance.now() + (stance === 'sit' ? rand(11000, 19000) : rand(20000, 33000));
    if (stance === 'sit') {
      this.sprite?.prepare('seat');
    }
    // The drawn seat holds until she is free to lie back.
    this.perchStyle = stance !== 'sit' ? 'dangle' : 'rest';
    if (!SPUN.has(stance)) this.spin = 0;
    if (stance !== 'held') this.held = null;
    if (stance !== 'down') this.lying = null;
    this.lounge = null;
    this.p.crouch = this.crouchSeat();
    this.base = this.restBase(dir);
  }

  // The cycle under her acts: her stance's, or holding her arm out at what she's showing you.
  restBase(dir = 0) {
    const pt = this.pointing;
    if (pt && (this.stance === 'stand' || this.stance === 'sit')) return new Player('pointing', { dir: pt.dir, reach: pt.reach });
    return new Player(this.baseAct(), { dir });
  }

  // Her legs folded on her window (not on the taskbar, not lying back): 1 crouched, 2 sitting sideways, 0 neither.
  crouchSeat() {
    if (this.stance !== 'sit' || this.lounge || this.perch?.id === 'taskbar') return 0;
    return { crouch: 1, side: 2, slump: 3 }[this.perchStyle] || 0;
  }

  baseAct() {
    if (this.stance === 'sit') return this.lounge ? 'lounge' : this.perchStyle === 'dangle' ? 'sit' : ['sitStill', 'perch', 'sideSit', 'slump'][this.crouchSeat()];
    if (this.stance === 'peek') return 'peek';
    if (this.stance === 'fall' || this.stance === 'held' || this.stance === 'down') return 'held';
    if (this.stance === 'fly') return this.flight?.kind === 'leap' ? 'leap' : 'held';
    return this.mode === 'sleep' ? 'sleep' : 'stand';
  }

  setMode(mode) {
    const now = performance.now();
    if (mode !== 'sleep') this.lastActivity = now;
    if (this.mode === mode) return;
    // after anything happens, stay put a while (so she doesn't wander off right after "done")
    this.nextMove = Math.max(this.nextMove, now + rand(25000, 48000));
    const prev = this.mode;
    this.mode = mode;
    if (mode === 'sleep') this.sleptAt = now;
    if (mode !== 'idle' && mode !== 'sleep' && this.perch?.id !== 'radio') this.getUp(); // something's going on: no lying around
    this.onMode?.(mode, prev);
    if (this.stance === 'stand') this.base = this.restBase();
    const p = this.p;
    if (this.restHidden) return; // lying as her drawing: her sprite stays out of it
    if (mode === 'sleep') tween(p, { alpha: 0.55, sparkle: 0.35 }, 900, ease.inOut);
    else tween(p, { alpha: 1, sparkle: 1 }, 250, ease.out);
  }

  wake() {
    if (this.mode === 'sleep') this.setMode('idle');
    this.lastActivity = performance.now();
    if (this.dormant) this.rouse(); // down to her mask: she comes back
  }
  updateSystemIdle(seconds) {
    if (!Number.isFinite(seconds)) return;
    this.systemIdle = seconds * 1000;
    if (this.systemIdle < 2000 && this.mode === 'sleep') this.setMode('idle');
  }

  // Where her face is drawn now (her mask on the cut-out, turned with her head, dropped with her shoulders)
  facePoints() {
    if (this.hidden || this.stowed || this.dormant || this.p.alpha < 0.5) return null;
    const NECK = { x: 122, y: 162 };
    const a = this.p.head || 0;
    const turn = (x, y) => {
      const dx = x - NECK.x, dy = y - NECK.y, c = Math.cos(a), sn = Math.sin(a);
      return { x: NECK.x + c * dx - sn * dy, y: NECK.y + sn * dx + c * dy + (this.p.hunch || 0) };
    };
    const art = CEL[this.p.cel];
    const c = turn(art?.faceX ?? SPRITE.head.x, art?.faceY ?? SPRITE.head.y);
    const face = this.screenPoint(c.x, c.y);
    return { face, s: this.scale, tilt: a * this.facing + (this.turn || 0) * DEG };
  }

  // Somewhere to be while Claude works: on the window in front if she can sit on it, else her corner.
  goToWork() {
    this.setMode('work');
    if (this.manuallyPlaced) return;
    const seat = this.pickSeat({ frontOnly: true });
    if (seat) {
      if (this.stance === 'sit' && this.perch?.id === seat.win.id) return;
      this.sitOn(seat);
      return;
    }
    if (this.restOnTaskbar()) {
      this.goHome();
      return;
    }
    const post = this.spot('post');
    if (this.stance !== 'stand' || Math.hypot(post.x - this.pos.x, post.y - this.pos.y) > 320) this.teleport(post);
  }

  // Claude did something: come out of hiding.
  attend() {
    this.wake();
    if (this.stance === 'peek' && !this.busy) this.teleport(this.spot('post'));
  }

  twitch() {
    const p = this.p;
    p.glitchSeed = Math.random() * 100;
    p.glitch = rand(0.15, 0.3);
    p.split = 2;
    setTimeout(() => {
      p.glitch = 0;
      p.split = 0;
    }, ON_TWOS * 2);
  }

  // a small jolt each time Claude touches something
  pulse() {
    if (this.busy || this.dragging || reducedMotion.matches) return;
    const p = this.p;
    p.glitchSeed = Math.random() * 100;
    p.glitch = 0.12;
    setTimeout(() => { p.glitch = 0; }, ON_TWOS);
  }

  shed() {
    const s = this.scale;
    const h = this.head();
    const a = rand(-Math.PI * 0.95, -Math.PI * 0.05); // somewhere on the upper rim of the mane
    const r = rand(70, 100) * s;
    const x = h.x + Math.cos(a) * r, y = h.y - 40 * s + Math.sin(a) * r * .85;
    this.fx.drift(x, y, a);
    if (this.mode !== 'sleep' && !this.braking && (this.glitterDensity ?? 1) > 0) {
      this.fx.add({ type: 'staticFleck', x, y, angle: a, scale: s, life: 8 * ON_ONES });
    }
  }

  // A point of the sprite (sprite px) on screen, where she stands, the way she faces.
  toScreen(sx, sy) {
    const s = this.scale;
    return {
      x: this.pos.x + (sx - SPRITE.feet.x) * s * this.facing,
      y: this.pos.y - (SPRITE.feet.y - sy) * s + this.bob,
    };
  }

  // Which arm points to screen side `dir`: 'L' or 'R' (the sprite may be mirrored).
  armToward(dir) {
    return dir * this.facing < 0 ? 'L' : 'R';
  }

  // Shoulder and hand of one arm on screen, at the arm's current angle (same turn as the shader).
  limb(side) {
    const left = side === 'L';
    const shoulder = left ? SPRITE.shoulder : SPRITE.shoulderR;
    const tips = HANDS[this.p.cel];
    if (tips) {
      return { shoulder: this.screenPoint(shoulder.x, shoulder.y), hand: this.screenPoint(...tips[left ? 0 : 1]) };
    }
    const hand = left ? SPRITE.hand : SPRITE.handR;
    const a = left ? this.p.armL : -this.p.armR;
    const k = left ? this.p.longL : this.p.longR;
    const vx = (hand.x - shoulder.x) * k, vy = (hand.y - shoulder.y) * k;
    const hx = shoulder.x + Math.cos(a) * vx - Math.sin(a) * vy;
    const hy = shoulder.y + Math.sin(a) * vx + Math.cos(a) * vy;
    return { shoulder: this.screenPoint(shoulder.x, shoulder.y), hand: this.screenPoint(hx, hy) };
  }

  // Red sparks off her fingers: she's hacking something. On a window, she jacks into it:
  // the sparks go down into the ledge and run along it.
  spark() {
    if (this.busy || this.hidden || reducedMotion.matches || this.stance === 'peek' || this.stance === 'fall') return;
    const s = this.scale;
    const side = Math.random() < 0.5 ? 'L' : 'R';
    const { hand } = this.limb(side);
    const out = (side === 'L' ? -1 : 1) * this.facing;
    if (this.stance === 'sit') {
      const ledge = this.pos.y - (SPRITE.feet.y - SPRITE.hip) * s - 3;
      const at = { x: hand.x + out * rand(10, 40) * s, y: ledge };
      const run = { x: at.x + out * rand(90, 200), y: ledge + rand(-2, 2) };
      this.fx.bolt(hand, at, { life: 200, forks: 1, width: 2 });
      this.fx.bolt(at, run, { life: 260, forks: 2, width: 2 });
    } else {
      for (let i = 0; i < 2; i++) {
        const to = { x: hand.x + out * rand(30, 80) * s, y: hand.y + rand(-50, 30) * s };
        this.fx.bolt(hand, to, { life: rand(140, 220), forks: 1, width: 2 });
      }
    }
    this.voice.play('bolt', { soft: true });
  }

  // The menace: a jolt of red lightning at your pointer, and a grin.
  zap(x, y) {
    if (this.busy || this.hidden || this.act || reducedMotion.matches || this.stance !== 'stand') return false;
    const dir = x < this.pos.x ? -1 : 1;
    const side = this.armToward(dir);
    const reach = () => {
      const sh = this.limb(side).shoulder;
      return clamp(Math.atan2(sh.y - y, Math.abs(x - sh.x)) + (side === 'L' ? 0.65 : 1.37), -0.3, 2.45);
    };
    this.zapAt = { x, y, side, dir };
    this.perform('zap', dir, { reach });
    return true;
  }

  // Flat-colour impact frames, one drawing each.
  async flash(colors) {
    const p = this.p;
    for (const color of colors) {
      p.sil = color;
      p.silAmount = 1;
      this.drawFrame();
      await sleep(ON_ONES);
    }
    p.silAmount = 0;
  }

  // Effects and sounds pinned to drawings of an act (the third item of a key in acting.js).
  onCue(cue) {
    const s = this.scale;
    const h = this.head();
    const mane = { x: h.x, y: h.y - 40 * s };
    switch (cue) {
      case 'gather': // shards sucked into the mane before it blows
        this.fx.burst(mane.x, mane.y, { count: 18, inward: true, power: 0.7, spread: 170 * s });
        break;
      case 'launch':
        this.voice.play('rise');
        this.fx.slices(h.x - 70 * s, h.y - 40 * s, 170 * s, 300 * s, { count: 5 });
        break;
      case 'peak':
        this.voice.play('done');
        this.fx.lines(mane.x, mane.y, { inner: 150 * s + 30 });
        this.fx.ring(mane.x, mane.y);
        this.fx.burst(mane.x, mane.y, { count: 34, power: 1.2, spread: 140 * s });
        setTimeout(() => this.flash([GREEN, INK, GREEN]), 0);
        break;
      case 'speak':
        this.fireSpeak();
        break;
      case 'notice':
        this.twitch();
        break;
      case 'zap':
        if (this.zapAt) {
          const { x, y, side } = this.zapAt;
          this.fx.travel(() => this.limb(side).hand, { x, y }, { life: 240, reach: 30, sharp: true, width: 8 });
          this.fx.burst(x, y, { count: 8, power: 0.35, spread: 16 });
          this.fx.ring(x, y, { size: 0.22 });
          this.voice.play('bolt');
        }
        break;
      case 'grin':
        this.zapAt = null;
        break;
      // pointing at something (pointAt)
      case 'spot': // her head snaps to it: a glint where she's looking
        if (this.pointing) {
          const { aim } = this.pointing;
          this.fx.ring(aim.x, aim.y, { size: 0.18 });
          this.voice.play('tick');
        }
        break;
      case 'coil': // winding up: shards pulled into her, a crackle
        this.fx.burst(h.x, h.y + 40 * s, { count: 10, inward: true, power: 0.45, spread: 90 * s });
        this.voice.play('bolt', { soft: true });
        break;
      case 'lock': { // the strike: lightning off her fingertip, the reticle slams onto it
        const pt = this.pointing;
        if (pt && !pt.pointer) {
          const hand = this.limb(pt.side).hand;
          pt.pointer = this.fx.pointer(() => this.limb(pt.side).hand, pt.rect, pt.aim, { label: pt.label });
          if (!reducedMotion.matches) {
            this.fx.bolt(() => this.limb(pt.side).hand, pt.aim, { life: 260, forks: 3, width: 3 });
            this.fx.ring(pt.aim.x, pt.aim.y, { size: 0.55 });
            this.fx.burst(pt.aim.x, pt.aim.y, { count: 12, power: 0.5, spread: 20 });
          }
          this.voice.play('bolt');
        }
        break;
      }
      case 'tap':
        this.pointing?.pointer?.tap();
        break;
      case 'minds':
        this.twitch();
        break;
      case 'snap':
        this.twitch();
        this.voice.play('tick');
        break;
      case 'dust': // shaking off a crash: her mane flares and the shards fly off it
        this.fx.burst(mane.x, mane.y, { count: 16, power: 0.7, spread: 150 * s });
        this.voice.play('tick');
        break;
      case 'steam': { // overheating: heat coming off her, and she flushes red for a drawing
        this.fx.heat(h.x + rand(-30, 30) * s, h.top + 20 * s);
        const p = this.p;
        p.sil = RED;
        p.silAmount = 0.32;
        setTimeout(() => {
          if (p.sil === RED && p.silAmount < 0.5) p.silAmount = 0;
        }, ON_TWOS);
        break;
      }
      case 'hiss': // sparks crawling over her, and a hiss
        this.fx.crackle(() => this.head(), { life: 520, radius: 90 * s + 20, count: 3 });
        this.voice.play('possess');
        break;
      default:
        break;
    }
  }

  fireSpeak() {
    const fn = this.onSpeak;
    this.onSpeak = null;
    fn?.();
  }

  async hurt() {
    this.perform('flinch');
    if (reducedMotion.matches) return;
    const p = this.p;
    p.sil = RED;
    p.silAmount = 1;
    this.drawFrame();
    await sleep(ON_TWOS);
    p.silAmount = 0;
    p.glitchSeed = Math.random() * 100;
    p.glitch = 0.7;
    p.split = 7;
    await tween(p, { glitch: 0, split: 0 }, 450, ease.out);
  }

  // Job done: the victory sequence (acting.js), its effects on cue. onSpeak runs when she
  // comes back down (that's when the "done" panel comes in), or at the end if anything cut it short.
  async celebrate({ onSpeak } = {}) {
    this.onSpeak = onSpeak;
    if (reducedMotion.matches || this.stowed || this.dormant || SPUN.has(this.stance)) {
      this.voice.play('done');
      this.fireSpeak();
      return;
    }
    await this.perform('victory', this.towardCenter());
    this.fireSpeak();
  }

  // ---------- moving around ----------

  // Flash the current silhouette as the lightning strikes.
  // Leaves her invisible until the caller brings her back at the destination.
  // (v54) toward: where she's going (a point on screen): her lightning leans that way, no burst out of her.
  async vanish({ beam = true, toward = null, fixed = false } = {}) { // eslint-disable-line no-unused-vars
    if (this.restFig) return this.restVanish(); // lying as her drawing: it goes in lightning
    const p = this.p;
    const s = this.scale;
    const from = { ...this.pos };
    const head = this.head();
    this.stopPointing(); // nor does what she was showing you
    if (reducedMotion.matches) {
      await tween(p, { alpha: 0 }, 160, ease.linear);
      return head;
    }
    this.stowCel = this.sprite?.current || p.cel;
    this.voice.play('teleport-out');
    const ground = from.y - (this.p.sit ? (SPRITE.feet.y - SPRITE.hip) * s : 0);
    const mid = { x: from.x, y: (head.top + ground) / 2 };
    const tall = Math.max(120, ground - head.top);
    // a jolt first: the lightning is already in her
    p.glitchSeed = Math.random() * 100;
    p.glitch = 0.4;
    p.split = 3;
    const dy = mid.y - this.pos.y;
    const lean = toward && Math.hypot(toward.x - mid.x, toward.y - mid.y) > 60 ? Math.atan2(toward.y - mid.y, toward.x - mid.x) : null;
    const follow = fixed ? null : () => ({ x: this.pos.x, y: this.pos.y + dy });
    this.fx.strike(mid.x, mid.y, { reach: tall * 0.55 + 30, count: 3, cross: 1, life: 380, dir: lean, cone: 0.3, follow });
    this.drawFrame();
    await sleep(ON_ONES * 2);
    p.sil = RED_SIL;
    p.silAmount = 1;
    this.drawFrame();
    await sleep(ON_ONES * 2);
    p.sil = INK;
    p.alpha = 229 / 255;
    this.drawFrame();
    await sleep(ON_ONES);
    p.sil = RED_SIL;
    p.alpha = 114 / 255;
    this.drawFrame();
    await sleep(ON_ONES);
    this.stowCel = null;
    Object.assign(p, { silAmount: 0, alpha: 0, glitch: 0, split: 0, collapse: 0, dissolve: 0, pix: 0 });
    return head;
  }

  // Back at `to`: a bolt across the screen from where she was, the lightning strikes the spot, and she's there on
  // the strike, in two impact frames. (`beam` is kept for the callers: there's no beam any more.)
  // (v54) way: the angle her lightning came in at (her intro): its strike comes in only from there, no crackling round her.
  async arrive(to, { face = null, stance = 'stand', perch = null, peekSide = null, dir = 0, fromHead = null, beam = true, way = null, trail = false } = {}) { // eslint-disable-line no-unused-vars
    const p = this.p;
    const s = this.scale;
    const grab = this.throwId;
    if (stance === 'sit') this.sprite?.prepare('seat');
    const facing = face ?? (to.x > this.view.w / 2 ? 1 : -1);
    const toHead = this.head(to, facing);
    // her lightning flies from where she was to where she's going, and she arrives where it lands
    if (fromHead && !reducedMotion.matches) {
      // (v54) a sharp, straight hit: quick, speeding up into where she lands, and the strike there comes in its way
      const life = clamp(Math.hypot(toHead.x - fromHead.x, toHead.y - fromHead.y) * 0.16, 110, 220);
      this.fx.travel(fromHead, { x: toHead.x, y: toHead.y + 40 * this.scale }, { life, reach: 50 * this.scale + 20, sharp: true });
      if (way === null) way = Math.atan2(toHead.y + 40 * this.scale - fromHead.y, toHead.x - fromHead.x);
      await sleep(life - ON_ONES);
    }
    // A delayed return from the resting drawing cannot take over a new grab.
    if (grab !== this.throwId || this.dragging || this.stowed) return;
    this.pos = { ...to };
    this.facing = facing;
    this.setStance(stance, { perch, peekSide, dir });
    this.place();

    if (reducedMotion.matches) {
      p.collapse = 0;
      p.dissolve = 0;
      await tween(p, { alpha: this.mode === 'sleep' ? 0.55 : 1 }, 160, ease.linear);
      return;
    }
    const ground = stance === 'sit' ? to.y - (SPRITE.feet.y - SPRITE.hip) * s : to.y;
    const tall = Math.max(120, ground - toHead.top);
    this.voice.play('teleport-in');
    // the lightning strikes in toward the spot (first drawing: halfway there)
    const dy = (toHead.top + ground) / 2 - this.pos.y;
    this.fx.strike(to.x, this.pos.y + dy, { reach: tall * 0.5 + 30, count: 3, cross: 1, life: 360, inward: true, dir: way === null ? null : way + Math.PI, cone: 0.25, follow: () => ({ x: this.pos.x, y: this.pos.y + dy }) });
    // and it keeps crackling on her a moment, wherever she goes
    if (!reducedMotion.matches && (way === null || trail)) this.fx.crackle(() => ({ x: this.pos.x, y: this.pos.y + dy }), { life: 900, radius: tall * 0.35 + 20, count: 3 });
    await sleep(ON_ONES * 2);
    // she's there on the strike: two impact frames, the anime way, then herself
    Object.assign(p, { alpha: this.mode === 'sleep' ? 0.55 : 1, collapse: 0, dissolve: 0, pix: 0, glitchSeed: Math.random() * 100, glitch: 0.45, split: 4 });
    p.sil = RED_SIL;
    p.silAmount = 1;
    this.drawFrame();
    await sleep(ON_ONES);
    p.sil = INK;
    this.drawFrame();
    await sleep(ON_ONES);
    p.silAmount = 0;
    if (stance === 'sit') this.perform('plop');
    await tween(p, { glitch: 0, split: 0 }, 160, ease.out);
  }

  // Leave in a strike of red lightning, reappear somewhere else.
  async teleport(to, opts = {}) {
    if (this.stowed || this.stowing || this.dragging || this.pressed) return;
    if (this.busy || this.dormant) {
      this.pending = { to, opts };
      if (this.dormant) this.rouse(); // asleep, down to her mask: she comes back first, then goes
      return;
    }
    this.busy = true;
    this.wake();
    this.onTeleport?.('start');
    const fromHead = await this.vanish({ toward: this.head(to, opts.face ?? (to.x > this.view.w / 2 ? 1 : -1)) });
    await sleep(70);
    await this.arrive(to, { ...opts, fromHead });
    await this.settle();
  }

  // After a move: free again, stay put a while, the panel back, and the move that was waiting, if any.
  async settle() {
    this.busy = false;
    this.nextMove = Math.max(this.nextMove, performance.now() + rand(25000, 60000));
    this.onTeleport?.('end');
    if (this.pending && !this.stowing) {
      const next = this.pending;
      this.pending = null;
      await this.teleport(next.to, next.opts);
    }
  }

  // Ctrl+Alt+C: one flash and a streak into the chip.
  async stow() {
    if (this.stowed || this.stowing) return;
    this.stowing = true;
    this.pending = null;
    this.cancelGrab?.();
    if (this.flight && !this.flight.crossing) {
      this.throwId++;
      this.flight = this.squash = null;
      this.busy = false;
      this.setStance('stand');
    }
    // Never start a second teleport while the first is still changing windows.
    while (this.busy || this.dragCrossing) await sleep(ON_ONES);
    this.busy = true;
    this.endAct(false);
    this.onTeleport?.('start');
    const from = this.head();
    if (this.dormant) {
      this.dormant = false;
      this.onDoze?.('end');
    }
    if (!reducedMotion.matches) {
      // Keep her current silhouette, including a lying pose, for one flash.
      const chip = this.chipAt();
      this.voice.play('charge');
      if (this.restFig) this.restFig.flash = 1;
      else {
        this.stowCel = this.sprite.current;
        Object.assign(this.p, { sil: RED_SIL, silAmount: 1 });
        this.drawFrame();
      }
      await sleep(ON_ONES);
      if (this.restFig) this.restFig.flash = 2;
      else { this.p.sil = INK; this.drawFrame(); }
      this.fx.travel(from, chip, {life:5*ON_ONES, reach:45, sharp:true});
      await sleep(ON_ONES);
      if (this.restFig) this.restFig.flash = 3;
      else { Object.assign(this.p, {sil: RED_SIL, alpha: 114/255}); this.drawFrame(); }
      await sleep(ON_ONES);
      this.fx.strike(chip.x, chip.y, { reach: 90, count: 3, cross: 0, life: 260, inward: true, width: .7 });
    }
    this.stowCel = null;
    if (this.rapidStars) this.rapidStars.life = 0;
    if (this.restFig) this.restFig.stop();
    this.lounge = this.restFig = null;
    this.restHidden = false;
    Object.assign(this.p, { alpha: 0, silAmount: 0, glitch: 0, split: 0 });
    this.setStance('stand');
    this.stowed = true;
    this.stowing = false;
    this.hidden = true;
    this.root.hidden = true;
    this.onStow?.();
    this.busy = false;
    if (this.unstowAfter) this.unstow(); // called back out while she was folding herself away
  }

  // (v94) Put away last time: her splash still plays at start-up, then its lightning goes into her biochip
  async introStowed({ still = reducedMotion.matches } = {}) {
    this.busy = true;
    this.hidden = true;
    this.root.hidden = true;
    this.p.alpha = 0;
    const chip = this.chipAt?.() || { x: innerWidth - 60, y: innerHeight - 60 };
    const from = await this.fx.splash({
      still,
      toward: chip,
      onCue: (cue) => {
        if (cue === 'open') this.voice.play('charge');
        else if (cue === 'slash') { this.voice.play('bolt'); this.voice.play('land'); }
        else if (cue === 'tear') this.voice.play('bolt');
        else if (cue === 'gone') this.voice.play('teleport-out');
      },
    });
    if (this.quitting) return;
    if (from && !still) {
      this.fx.travel(from, chip, { life: 120, reach: 40, sharp: true });
      await sleep(120 - ON_ONES);
    }
    this.busy = false;
    this.stowNow();
  }

  // Already in it, no show (put away last time, she starts in it).
  stowNow() {
    this.stowed = true;
    this.hidden = true;
    this.root.hidden = true;
    this.p.alpha = 0;
    this.onTeleport?.('start');
    this.onStow?.();
  }

  // Asleep a while: her mane and her body come apart (shards drifting down, the drawing
  // dissolving) and all that's left is her mask, floating there, eyes shut (chip.js Mask).
  async doze() {
    if (this.busy || this.dormant || this.stowed || this.hidden) return;
    this.busy = true;
    this.endAct(false);
    this.onTeleport?.('start');
    this.dozedOn = this.stance === 'sit' ? { ...this.perch } : null;
    const s = this.scale;
    const h = this.head();
    if (!reducedMotion.matches) {
      for (let i = 0; i < 10; i++) this.shed();
      this.fx.burst(h.x, h.y + 60 * s, { count: 10, power: 0.3, spread: 120 * s });
      this.p.glitchSeed = Math.random() * 100;
      await tween(this.p, { dissolve: 0.9, glitch: 0.25, sparkle: 0 }, 700, ease.in);
    }
    this.setStance('stand'); // no ledge to fall off while she's away
    Object.assign(this.p, { alpha: 0, dissolve: 0, glitch: 0 });
    this.hidden = true;
    this.root.hidden = true;
    this.dormant = true;
    this.onDoze?.('start', h);
    this.busy = false;
  }

  // Back from her mask: her eyes snap open, then she comes back together around it,
  // on her ledge again if it's still there.
  async rouse() {
    if (!this.dormant) return;
    this.dormant = false;
    this.busy = true;
    this.onDoze?.('waking');
    if (this.mode === 'sleep') this.setMode('idle');
    this.lastActivity = performance.now();
    await sleep(reducedMotion.matches ? 0 : 280);
    this.onDoze?.('end');
    this.hidden = false;
    this.root.hidden = false;
    Object.assign(this.p, { alpha: 0, collapse: 0.6, dissolve: 0.5, glitch: 0, split: 0, sparkle: 1 });
    const win = this.dozedOn && this.perchWin(this.dozedOn.id);
    if (win && this.canSit(win) && !this.covered(win, win.x + this.dozedOn.dx)) {
      await this.arrive(this.seat(win, this.dozedOn.dx), { face: this.facing, stance: 'sit', perch: this.dozedOn, beam: false });
    } else {
      await this.arrive({ x: this.pos.x, y: this.dozedOn ? this.floor : this.pos.y }, { face: this.facing, beam: false });
    }
    this.dozedOn = null;
    await this.settle();
  }

  // Out of her biochip: a streak from the chip, and she arrives next to it.
  async unstow() {
    this.unstowAfter = this.stowing;
    if (!this.stowed) return;
    this.stowed = false;
    this.busy = true;
    await this.waitForChip?.();
    const chip = this.chipAt();
    if (!reducedMotion.matches) {
      this.onChipCollapse?.();
      this.voice.play('charge');
      this.fx.strike(chip.x, chip.y, {reach: 72, count: 4, inward: true, life: 5 * ON_ONES});
      await sleep(5 * ON_ONES);
    }
    this.onUnstow?.();
    this.hidden = false;
    this.root.hidden = false;
    if (this.mode === 'sleep') this.setMode('idle');
    this.lastActivity = performance.now();
    Object.assign(this.p, { alpha: 0, collapse: 1, dissolve: 0.5, glitch: 0, split: 0 });
    const cursor = await this.readCursor?.();
    await this.arriveAtEdge(cursor, chip);
    await this.settle();
  }

  sitOn({ win, dx }) {
    if (win.id === 'radio') return Promise.resolve();
    return this.teleport(this.seat(win, dx), { stance: 'sit', perch: { id: win.id, dx }, face: this.facing });
  }

  windowCanBeTaken(win) {
    if (!win || win.id === 'taskbar' || win.fullscreen || win.fullScreen) return false;
    const { w, h } = this.view;
    return !(win.x <= 2 && win.y <= 2 && win.x + win.w >= w - 2 && win.y + win.h >= h - 2);
  }

  takeoverRect(id) {
    const win = this.windows.wins.find(w => w.id === id);
    const front = this.windows.wins.find(w => w.id === this.windows.fg);
    return this.windowCanBeTaken(win) && (!front || this.windowCanBeTaken(front)) ? win : null;
  }

  possessionWindow(angry = false) {
    const seated = this.stance === 'sit' && this.takeoverRect(this.perch?.id);
    if (seated) return seated;
    if (!angry) return null;
    const front = this.takeoverRect(this.windows.fg);
    return front || this.windows.wins.map(w => this.takeoverRect(w.id)).find(Boolean) || null;
  }

  canPossess(angry = false) {
    return this.possessWindows && !this.busy && !this.hidden && !this.dragging && !this.pressed
      && !this.stowed && !this.dormant && !reducedMotion.matches
      && ['stand', 'sit'].includes(this.stance) && Boolean(this.possessionWindow(angry));
  }

  reactAngry(now) {
    if (!this.isAngry?.() || now < (this.nextAngryPossess || 0) || this.act || this.speaking
        || this.thinking || this.pointing || this.pet?.since || this.musicDance?.manual
        || this.lounge || this.mode === 'sleep') return false;
    if (!this.canPossess(true)) return false;
    this.nextAngryPossess = now + 90000;
    this.possess({ angry: true });
    return true;
  }

  // The windows in front of window `id` (nothing of hers is drawn over those).
  coversOf(id) {
    const front = [];
    for (const o of this.windows.wins) {
      if (o.id === id) break;
      front.push(o);
    }
    return front;
  }

  // Like in the show, she gets into things: she dives into the window she sits on and takes it
  // over (fx.possess: its frame crackles, it glitches, it looks at you with her eyes), then comes
  // out of another window, or further along this one if there's no other. When angry, it
  // glares at you, with `say` written across it.
  async possess({ say = '', angry = false } = {}) {
    if (!this.canPossess(angry)) return false;
    const s = this.scale;
    const win = this.possessionWindow(angry);
    const id = win.id;
    const entry = clamp(this.pos.x - win.x, 0, win.w);
    this.busy = true;
    this.wake();
    this.onTeleport?.('start');
    await this.perform('dive');
    await this.enterPossessedWindow({ x: win.x + entry, y: win.y + 40 * s });

    const rect = () => this.takeoverRect(id);
    const covers = () => this.coversOf(id);
    const taken = this.fx.possess(rect, { covers, entry, look: () => this.mouse, say, angry });
    await sleep(300);
    this.voice.play('possess');
    await sleep(say ? clamp(1600 + say.length * 60, 3000, 6500) : 2600); // a line written across it: time to read it (and time to see the window bug out)
    taken.leave();
    await sleep(260);

    const here = rect();
    let seat = this.pickSeat({ except: id });
    if (!seat && here && this.canSit(here)) {
      const dx = clamp(here.w - entry + rand(-60, 60), 60, Math.max(60, here.w - 190)); // the other end of it
      if (!this.covered(here, here.x + dx)) seat = { win: here, dx };
    }
    const to = seat ? this.seat(seat.win, seat.dx) : this.spot('random');
    const toHead = this.head(to);
    if (here) {
      // out through the system, from the middle of the window to where she comes out
      this.fx.streak(here.x + here.w / 2, here.y + here.h * 0.46, toHead.x, toHead.y);
      await sleep(60);
    }
    if (seat) this.fx.strike(to.x, (toHead.top + seat.win.y) / 2, { reach: Math.max(100, seat.win.y - toHead.top) * 0.5 + 30, count: 3, cross: 1, life: 300, inward: true }); // the lightning she comes out on
    await this.arrive(to, seat ? { stance: 'sit', perch: { id: seat.win.id, dx: seat.dx }, beam: false } : {});
    await this.settle();
    return true;
  }

  async enterPossessedWindow(into) {
    const head = await this.vanish({ toward: into, fixed: true });
    this.fx.travel(head, into, { life: 180, reach: 52, sharp: true });
    this.voice.play('bolt');
    await sleep(150);
    this.fx.strike(into.x, into.y, { reach: 95, count: 3, life: 300, inward: true });
  }
  // Check the exposed outline and the grip against windows ahead in Z order.
  peekPositions(side, win) {
    const s = this.scale, top = side === 'top', left = side === 'left';
    const cel = top ? CEL.top : CEL.edge;
    const [x,y,w,h] = cel.rect;
    const width = (top ? w : w * .67) * s, height = h * s;
    const grip = top ? {x: win.x + win.w / 2, y: win.y}
      : {x: left ? win.x : win.x + win.w, y: win.y + win.h / 2};
    const sign = left ? 1 : -1;
    const at = top ? {x: grip.x, y: grip.y + (SPRITE.feet.y - y - 919*h/cel.height)*s}
      : {x: grip.x - sign*(x + 908*w/cel.width - SPRITE.feet.x)*s,
         y: grip.y + (SPRITE.feet.y - y - h/2)*s};
    const from = top ? {...at,y:at.y+height+14} : {...at,x:at.x+sign*(width+14)};
    const box = top ? {x:grip.x-width/2,y:grip.y-height,w:width,h:height+12}
      : {x:grip.x-(left ? width : 12),y:grip.y-height/2,w:width+12,h:height};
    return {at,from,box,grip};
  }

  peekTarget(side, id) {
    const wins = this.windows?.wins || [];
    for (const [index,win] of wins.entries()) {
      if ((id != null && id !== win.id) || win.max || win.fullscreen || ['radio','taskbar'].includes(win.id)) continue;
      const target = this.peekPositions(side,win);
      const b = target.box;
      if ((side === 'top' ? win.w < b.w : win.h < b.h) || b.x < 4 || b.y < 4 ||
          b.x+b.w > this.view.w-4 || b.y+b.h > this.view.floor-4) continue;
      if (wins.some((o,j) => o !== win && o.id !== win.id && (j < index || (!o.max && !o.fullscreen)) && o.x < b.x+b.w && o.x+o.w > b.x && o.y < b.y+b.h && o.y+o.h > b.y)) continue;
      return {...target,win};
    }
    return null;
  }

  alignPeek() {
    const target = this.peekTarget(this.peekSide, this.peekWindow?.id);
    if (!target) { this.unpeek(); return; }
    this.peekWindow = target.win;
    this.pos = target.at;
    this.peekFrom = target.from;
  }

  async peek(side = pick(['left', 'right', 'top'])) {
    if (this.busy) return;
    side = [side,'top','left','right'].find(candidate => this.peekTarget(candidate));
    if (!side) {
      if (!this.p.alpha && !this.restFig) await this.teleport(this.spot('post'));
      return;
    }
    const {at,from,grip,win} = this.peekTarget(side);
    const top = side === 'top';
    const facing = top ? pick([1,-1]) : side === 'left' ? 1 : -1;
    this.busy = true;
    this.wake();
    this.onTeleport?.('start');
    const ready = this.sprite.prepare(top ? 'top' : 'edge');
    const origin = (this.restFig || this.p.alpha > 0) ? await this.vanish() : null;
    this.pos = { ...from };
    this.facing = facing;
    this.peekWindow = win;
    this.setStance('peek', { peekSide: side, dir: -facing });
    if (!reducedMotion.matches && origin) {
      this.fx.travel(origin, grip, { life: 145, reach: 30, sharp: true });
      await sleep(130);
    }
    await ready;
    Object.assign(this.p, { collapse: 0, dissolve: 0, glitch: 0, split: 0, alpha: 1 });
    await tween(this.pos, at, reducedMotion.matches ? 0 : ON_ONES * 9, ease.out);
    this.peekFrom = from;
    this.peekUntil = performance.now() + rand(15000, 40000);
    await this.settle();
    if (this.stance === 'peek') this.alignPeek();
  }

  // Duck back out of view, then show up somewhere else (or peek from another edge, if shy).
  async unpeek({ shy = false } = {}) {
    if (this.busy || this.stance !== 'peek') return;
    this.busy = true;
    const origin = this.head();
    await tween(this.pos, this.peekFrom || this.pos, reducedMotion.matches ? 0 : ON_ONES * 6, ease.in);
    this.p.alpha = 0;
    this.p.collapse = 1;
    this.p.dissolve = 0.5;
    this.busy = false;
    const side = this.peekSide;
    this.setStance('stand');
    if (shy && Math.random() < 0.6) {
      this.peek(pick(['left', 'right', 'top'].filter((x) => x !== side)));
      return;
    }
    this.busy = true;
    this.onTeleport?.('start');
    const seat = this.wander ? this.pickSeat() : null;
    if (seat && Math.random() < 0.4) {
      await this.arrive(this.seat(seat.win, seat.dx), { stance: 'sit', perch: { id: seat.win.id, dx: seat.dx }, fromHead: origin });
    } else {
      await this.arrive(this.spot('random'), { fromHead: origin });
    }
    await this.settle();
  }

  // Where she'd end up falling straight down from here: a free ledge under her, or the floor.
  landing() {
    const hip = this.pos.y - (SPRITE.feet.y - SPRITE.hip) * this.scale;
    let best = null;
    for (const win of this.windows.wins) {
      if (!this.canSit(win) || win.y < hip - 4) continue;
      if (this.pos.x < win.x + 40 || this.pos.x > win.x + win.w - 40) continue;
      if (this.covered(win, this.pos.x)) continue;
      if (!best || win.y < best.y) best = win;
    }
    if (best) {
      const dx = this.pos.x - best.x;
      return { y: this.seat(best, dx).y, stance: 'sit', perch: { id: best.id, dx } };
    }
    return { y: this.floor, stance: 'stand', perch: null };
  }

  fall() {
    if (this.stance === 'fall') return;
    this.landingSpot = this.landing();
    this.setStance('fall');
    this.vy = 0;
    this.lastFall = performance.now();
    this.nextFallMark = this.lastFall;
    if (reducedMotion.matches) this.updateFall(this.lastFall + 10000);
  }

  updateFall(now) {
    const target = this.landingSpot;
    const dt = clamp((now - this.lastFall) / 1000, 0, .05);
    this.lastFall = now;
    this.vy = Math.min(this.vy + GRAVITY * dt, 1900);
    const y = reducedMotion.matches ? target.y : this.pos.y + this.vy * dt;
    if (y < target.y) {
      this.pos.y = y;
      return;
    }
    this.pos.y = target.y;
    this.setStance(target.stance, { perch: target.perch });
    if (target.stance === 'sit') {
      this.perform('plop');
    } else {
      this.beginBrake(0, this.vy, now);
    }
    this.voice.play('land');
  }

  // First appearance: drop in from the top of the screen.
  async materialize(at) {
    const p = this.p;
    this.pos = { ...at };
    this.faceCenter();
    this.setStance('stand');
    if (reducedMotion.matches) {
      p.alpha = 0;
      this.place();
      await tween(p, { alpha: 1 }, 300, ease.linear);
      return;
    }
    this.busy = true;
    p.alpha = 0;
    p.collapse = 1;
    p.dissolve = 0.5;
    this.place();
    await sleep(250);
    this.fx.strike(at.x, at.y - 150 * this.scale, { reach: 170 * this.scale + 40, count: 3, cross: 1, life: 360, inward: true, follow: () => ({ x: this.pos.x, y: this.pos.y - 150 * this.scale }) });
    if (!reducedMotion.matches) this.fx.crackle(() => ({ x: this.pos.x, y: this.pos.y - 150 * this.scale }), { life: 900, radius: 120 * this.scale + 30, count: 3 });
    this.voice.play('teleport-in');
    await sleep(ON_ONES * 2);
    Object.assign(p, { alpha: 1, collapse: 0, dissolve: 0, pix: 0 });
    await tween(p, { glitch: 0.5, split: 5 }, 120, ease.out);
    await tween(p, { glitch: 0, split: 0 }, 260, ease.out);
    this.busy = false;
  }

  // Her intro, when she starts: her splash (her face filling the middle of the screen, held a moment, then torn away
  // into a spark that goes out where she stands), and her body unfolds there (fx.splash).
  // `still`: no motion, it comes and goes where it is (Windows' animations off).
  async intro(at, { label = 'hi', caption = '', still = reducedMotion.matches } = {}) {
    const p = this.p;
    this.pos = { ...at };
    this.faceCenter();
    this.setStance('stand');
    this.busy = true;
    this.onTeleport?.('start'); // the panel waits for her
    p.alpha = 0;
    p.collapse = 1;
    p.dissolve = 0.5;
    this.place();
    const head = this.head(at, this.facing);
    // her splash (fx.splash): her face over the whole screen, then it tears and goes in her lightning
    const from = await this.fx.splash({
      still,
      toward: { x: head.x, y: head.y + 40 * this.scale }, // (v54) she goes into her lightning leaning that way
      onCue: (cue) => {
        if (cue === 'open') this.voice.play('charge');
        else if (cue === 'slash') { this.voice.play('bolt'); this.voice.play('land'); }
        else if (cue === 'tear') this.voice.play('bolt');
        else if (cue === 'gone') this.voice.play('teleport-out');
      },
    });
    if (this.quitting) return; // (v95) Capri is closing: she doesn't come out after all
    // (v54) and her lightning hits, sharp and straight, where she'll stand, and she's there: no burst of bolts, the
    // hit's bolts all coming in the way it came
    const hit = { x: head.x, y: head.y + 40 * this.scale };
    let way = null;
    if (from && !still) {
      way = Math.atan2(hit.y - from.y, hit.x - from.x);
      this.fx.travel(from, hit, { life: 120, reach: 50 * this.scale + 20, sharp: true });
      await sleep(120 - ON_ONES);
      this.fx.strike(hit.x, hit.y, { reach: 120 * this.scale + 50, count: 3, life: 240, inward: true, dir: way + Math.PI, cone: 0.22, width: 1.4 });
      this.voice.play('land');
      this.voice.play('bolt');
    }
    await this.arrive(at, { face: this.facing, beam: false, way });
    this.busy = false;
    this.onTeleport?.('end');
  }

  // (v66) Quitting: she turns into her lightning and goes into a red screen. A crouch and a jolt of glitch, the lightning
  // running down her, her red silhouette (an impact frame), and she's a bolt: it strikes from where she was to the middle
  // of your screen, hard and straight, and the whole screen goes the red of a window she takes (fx.possess): switched
  // on from a line across its middle, full of interference a moment, then switched off down to a line, and gone.
  // About two seconds, plus preparation of the temporary monitor effects.
  async farewell({ redScreen = null } = {}) {
    // (v92) folded away in her biochip (Ctrl+Alt+C) or asleep down to her mask: the lightning takes that instead of her
    // body. Before, farewell gave up here and the chip was left sitting in the corner until Capri closed.
    // (v95) quitting during her splash (or anything she was in the middle of): the splash goes at once and nothing she
    // was doing is waited for — before, the farewell waited on her move, and Capri closed at its timeout with no bolt
    this.quitting = true;
    this.fx.stopSplash?.();
    if (this.stowed || this.dormant) return this.farewellSmall({ redScreen });
    if (this.hidden) return;
    this.busy = true;
    this.wake?.();
    this.stopPointing?.();
    this.endAct(false);
    const s = this.scale;
    const p = this.p;
    const mid = { x: this.view.w / 2, y: this.view.h / 2 };
    // (v91) whatever she is right now, the lightning takes her from there. Lying on a ledge she is her drawing (her
    // sprite is out at alpha 0): getting her up first took seconds, ran past the moment Capri closes and left her
    // drawing standing there while the red came up. Her drawing is torn and taken where it lies instead.
    const fig = this.lounge ? this.restFig : null;
    const head = fig ? this.restHead(fig) : null;
    const c = fig ? { x: fig.x, y: (head.top + fig.y) / 2 } : this.screenPoint(MID.x, MID.y);
    const way = Math.atan2(mid.y - c.y, mid.x - c.x);
    const clear = () => { // nothing of hers is left on screen while the red comes up
      this.restFig?.stop();
      this.restFig = null;
      this.lounge = null;
      this.restHidden = false;
      Object.assign(p, { alpha: 0, silAmount: 0, glitch: 0, split: 0 });
      this.root.hidden = true;
    };
    if (reducedMotion.matches) {
      if (fig) fig.flash = 1;
      await tween(p, { alpha: 0 }, 160, ease.linear);
      clear();
      await sleep(150);
    } else if (fig) {
      // lying there: the bolt runs the length of her, her drawing tears, two impact frames, and she's gone with it
      this.voice.play('charge');
      const span = Math.max(120, Math.abs(fig.y - head.top) * 1.6);
      this.fx.strike(c.x, c.y, { reach: span, count: 2, life: 300, dir: fig.side >= 0 ? 0 : Math.PI, cone: 0.22, width: 1.4 });
      this.fx.strike(c.x, c.y, { reach: 150 * s + 50, count: 3, life: 300, dir: way, cone: 0.3, width: 1.4 });
      fig.glitchBurst?.(ON_ONES * 4, 1.5);
      fig.shake = 6;
      await sleep(ON_ONES * 2);
      fig.flash = 1;
      await sleep(ON_ONES);
      fig.flash = 2;
      await sleep(ON_ONES);
      clear();
      this.voice.play('teleport-out');
      this.fx.travel({ x: c.x, y: head.top + (c.y - head.top) * 0.4 }, mid, { life: 140, reach: 80 * s + 30, sharp: true });
      await sleep(140 - ON_ONES);
    } else {
      // on her feet (or sitting): she braces, the bolt runs down her, red, ink, and she is the bolt
      this.voice.play('charge');
      if (this.stance !== 'sit' && p.alpha > 0.1) await Promise.race([this.perform('crouch', mid.x < c.x ? -1 : 1), sleep(420)]);
      const top = this.head();
      this.fx.strike(c.x, top.top + 10 * s, { reach: Math.max(160, this.pos.y - top.top) * 0.9, count: 2, life: 300, dir: Math.PI / 2, cone: 0.1, width: 1.4, follow: () => ({ x: this.screenPoint(MID.x, MID.y).x, y: this.head().top + 10 * s }) });
      this.fx.strike(c.x, c.y, { reach: 150 * s + 50, count: 3, life: 300, dir: way, cone: 0.3, width: 1.4 });
      p.glitchSeed = Math.random() * 100;
      p.glitch = 0.7;
      p.split = 5;
      await sleep(ON_ONES * 2);
      p.sil = RED_SIL;
      p.silAmount = 1;
      this.drawFrame();
      await sleep(ON_ONES * 2);
      p.sil = INK;
      this.drawFrame();
      await sleep(ON_ONES);
      clear();
      this.drawFrame();
      this.voice.play('teleport-out');
      this.fx.travel(c, mid, { life: 140, reach: 80 * s + 30, sharp: true });
      await sleep(140 - ON_ONES);
    }
    if (reducedMotion.matches) return;
    // the hit, and the whole screen goes red
    this.voice.play('bolt');
    this.fx.strike(mid.x, mid.y, { reach: 160 * s + 60, count: 3, life: 220, inward: true, dir: way + Math.PI, cone: 0.25, width: 1.5 });
    // (v95) its sound first: with the red on every screen (redScreen) it used to return before the sound was played
    this.voice.play('possess');
    this.redOn = true;
    if (redScreen && await redScreen()) return;
    const screen = { x: 0, y: 0, w: this.view.w, h: this.view.h };
    const red = this.fx.possess(() => screen, { covers: () => [], angry: false });
    await sleep(1050); // on (3 drawings), and a moment of interference
    red.leave();      // off, down to a line
    await sleep(320);
  }

  // (v92) Goodbye from her biochip or her sleeping mask: the bolt hits the little thing in the corner, it goes out with
  // it, and the lightning carries on to the middle of the screen as it does when she leaves herself.
  async farewellSmall({ redScreen = null } = {}) {
    this.busy = true;
    const s = this.scale;
    const mid = { x: this.view.w / 2, y: this.view.h / 2 };
    const at = (this.stowed ? this.chipAt?.() : this.head()) || mid;
    const way = Math.atan2(mid.y - at.y, mid.x - at.x);
    const gone = () => {
      if (this.stowed) { this.stowed = false; this.onUnstow?.(); }
      if (this.dormant) { this.dormant = false; this.onDoze?.('end'); }
      this.hidden = true;
      this.root.hidden = true;
      Object.assign(this.p, { alpha: 0, silAmount: 0 });
    };
    if (reducedMotion.matches) {
      gone();
      await sleep(150);
      return;
    }
    this.voice.play('charge');
    this.fx.strike(at.x, at.y, { reach: 90 * s + 50, count: 3, life: 260, inward: true, dir: way + Math.PI, cone: 0.3, width: 1.2 });
    await sleep(ON_ONES * 3);
    this.voice.play('teleport-out');
    this.fx.strike(at.x, at.y, { reach: 70 * s + 30, count: 2, life: 220, dir: way, cone: 0.25, width: 1.3 });
    gone();
    await sleep(ON_ONES);
    this.fx.travel(at, mid, { life: 140, reach: 80 * s + 30, sharp: true });
    await sleep(140 - ON_ONES);
    this.voice.play('bolt');
    this.fx.strike(mid.x, mid.y, { reach: 160 * s + 60, count: 3, life: 220, inward: true, dir: way + Math.PI, cone: 0.25, width: 1.5 });
    // (v95) its sound first: with the red on every screen (redScreen) it used to return before the sound was played
    this.voice.play('possess');
    this.redOn = true;
    if (redScreen && await redScreen()) return;
    const screen = { x: 0, y: 0, w: this.view.w, h: this.view.h };
    const red = this.fx.possess(() => screen, { covers: () => [], angry: false });
    await sleep(1050);
    red.leave();
    await sleep(320);
  }

  // ---------- showing you things ----------

  // The point of `rect` (overlay coordinates) she aims at from where she is: its closest point,
  // a little inside. Off her screen (the tray, down in the taskbar), the edge of her screen.
  aimPoint(rect) {
    const { w, h } = this.view;
    const sh = this.limb(this.armToward(rect.x + rect.w / 2 < this.pos.x ? -1 : 1)).shoulder;
    const inset = Math.min(24, rect.w / 3, rect.h / 3);
    return {
      x: clamp(clamp(sh.x, rect.x + inset, rect.x + rect.w - inset), 6, w - 6),
      y: clamp(clamp(sh.y, rect.y + inset, rect.y + rect.h - inset), 6, h - 4),
    };
  }

  // Where to stand to point at `rect`: beside it, on the side with more room, her shoulder a bit
  // below its middle (on the floor for things low on the screen).
  spotNear(rect) {
    const s = this.scale;
    const { w, h } = this.view;
    const side = 150 * s + 30;
    const reach = 230 * s + 90; // from her feet to what she points at: room for the arm to shoot out
    const roomLeft = rect.x, roomRight = w - (rect.x + rect.w);
    let x;
    if (Math.max(roomLeft, roomRight) >= side + 40) {
      x = roomRight >= roomLeft ? rect.x + rect.w + reach : rect.x - reach;
    } else {
      x = rect.x + rect.w / 2 < w / 2 ? w - side : side; // nowhere beside it: the far side of the screen
    }
    x = clamp(x, side, w - side);
    const cy = clamp(rect.y + rect.h / 2, 0, h);
    const shoulderToFeet = (SPRITE.feet.y - SPRITE.shoulder.y) * s;
    const y = cy > h * 0.6 ? this.floor : clamp(cy + shoulderToFeet + 50, SPRITE.height * s + 40, this.floor);
    return { x, y, face: rect.x + rect.w / 2 < x ? 1 : -1 };
  }

  // Go and point at `rect`, and keep pointing (a dashed line from her finger, brackets, `label`)
  // until stopPointing(). Resolves once she's there with her arm out.
  async pointAt(rect, { label = '' } = {}) {
    if (this.stowed) return false;
    this.stopPointing();
    const spot = this.spotNear(rect);
    if (this.stance !== 'stand' || Math.hypot(spot.x - this.pos.x, spot.y - this.pos.y) > 140) {
      await this.teleport({ x: spot.x, y: spot.y }, { face: spot.face });
    }
    if (this.stowed || this.hidden) return false;
    const aim = this.aimPoint(rect);
    const dir = aim.x < this.pos.x ? -1 : 1;
    const side = this.armToward(dir);
    // Compensate for each arm’s own resting angle.
    const reach = () => {
      const sh = this.limb(side).shoulder;
      return clamp(Math.atan2(sh.y - aim.y, Math.abs(aim.x - sh.x)) + (side === 'L' ? 0.65 : 1.37), -0.6, 2.45);
    };
    this.pointing = { rect, aim, dir, side, reach, label, pointer: null };
    this.base = this.restBase();
    await this.perform('point', dir, { reach });
    if (this.pointing && !this.pointing.pointer) this.onCue('lock'); // the act was cut short
    return true;
  }

  // Done showing: the line reels back into her finger, the reticle lets go, the arm snaps back.
  stopPointing() {
    const pt = this.pointing;
    if (!pt) return;
    this.pointing = null;
    pt.pointer?.retract();
    this.base = this.restBase();
    if (!this.busy && !this.hidden && this.stance === 'stand') this.perform('unpoint', pt.dir);
  }

  // Can she point at this window so you'd see it: not maximized, its top not under other windows.
  canPoint(win) {
    return Boolean(win && !win.max && win.w > 120 && win.y > -10 && !this.covered(win, win.x + win.w / 2));
  }

  // Where to stand next to the mouse pointer.
  summonSpot(cursor) {
    const { w } = this.view;
    const s = this.scale;
    const side = 150 * s + 30;
    const dx = cursor.x > w / 2 ? -260 : 260;
    return {
      x: clamp(cursor.x + dx, side, w - side),
      y: clamp(cursor.y + SPRITE.height * s * 0.45, SPRITE.height * s + 120, this.floor),
    };
  }

  // Show up next to the mouse pointer (used when Claude needs you).
  async summon(cursor) {
    this.manuallyPlaced = false;
    const to = this.summonSpot(cursor);
    if (this.stance === 'stand' && Math.hypot(to.x - this.pos.x, to.y - this.pos.y) < 160) {
      this.facing = cursor.x < this.pos.x ? 1 : -1;
      return;
    }
    await this.teleport(to, { face: cursor.x < to.x ? 1 : -1 });
  }

  // Next to the pointer wherever it is: on her screen, or on another one (she goes over to it
  // first). Resolves with the pointer as seen from where she ends up, or null.
  async toPointer(cursor) {
    if (!cursor) return null;
    if (cursor.inside) {
      await this.summon(cursor);
      return cursor;
    }
    if (cursor.display == null || !this.onScreenOf) return null;
    return this.onScreenOf(cursor);
  }

  setHidden(hidden) {
    this.hidden = hidden;
    this.root.hidden = hidden;
  }

  // ---------- pointer ----------

  bindPointer() {
    let down = null;
    // The resting art is on the full-screen FX canvas, outside the sprite's
    // DOM rectangle. Listen on the window and use the same hit test for both.
    const onControl = (e) => e.target.closest?.('.panel, .chip, .ticker');
    let menuFromPress = false;
    const openMenu = e => {
      if (onControl(e) || !this.hit(e.clientX, e.clientY)) return false;
      e.preventDefault();
      // Open on press: click-through can resume before Windows sends contextmenu.
      this.onMenu?.();
      return true;
    };
    window.addEventListener('contextmenu', (e) => {
      if (menuFromPress) { menuFromPress = false; e.preventDefault(); return; }
      openMenu(e);
    });
    window.addEventListener('mousedown', (e) => {
      if (e.button === 2) { menuFromPress = openMenu(e); return; }
      if (e.button !== 0 || onControl(e) || !this.hit(e.clientX, e.clientY)) return;
      // thrown: you can catch her on the fly, or pick her up off the floor
      const thrown = this.stance === 'fly' || this.stance === 'down';
      if (this.stowing || (this.busy && !thrown)) return;
      this.pressed = true;
      down = { x: e.clientX, y: e.clientY, pos: { ...this.pos }, at: this.spritePoint(e.clientX, e.clientY) };
      this.track = [{ x: e.screenX, y: e.screenY, t: performance.now() }];
      if (thrown) this.pickUp(down);
    });
    window.addEventListener('mousemove', (e) => {
      this.mouse = { x: e.clientX, y: e.clientY }; // a window she's in watches it
      if (down) {
        if (e.isTrusted && !(e.buttons & 1) && !this.dragCrossing) { this.cancelGrab(); return; }
        const now = performance.now();
        const screenDx = e.screenX - (this.track.at(-1)?.x ?? e.screenX);
        this.track.push({ x: e.screenX, y: e.screenY, t: now });
        while (this.track.length > 2 && now - this.track[0].t > 160) this.track.shift();
        if (this.dragCrossing) return; // her window is moving to the other screen
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (!this.dragging && Math.hypot(dx, dy) > 5 && !this.busy) this.pickUp(down);
        if (this.dragging) {
          // Move the held pose across the shared edge.
          const side = e.clientX >= this.view.w - 2 ? 1 : e.clientX <= 1 ? -1 : 0;
          if (side && side * screenDx > 0 && this.canCross?.(side, e.clientY)) {
            this.dragCross(side, e.clientY, down);
            return;
          }
          // Preserve every velocity sample while coalescing layout work to one display frame.
          this.pendingDragPoint = { x: e.clientX, y: e.clientY, down, dx, dy };
          this.dragPositionPending = true;
        }
        return;
      }
      this.stroke(e.clientX, e.clientY);
      this.notice(e.clientX, e.clientY);
    });
    const release = (cancel = false) => {
      if (!down) return;
      if (this.dragCrossing) { if (!cancel) down.releaseOnArrival = () => release(); return; }
      this.pressed = false;
      this.applyPendingDrag();
      const wasDragging = this.dragging;
      down = null;
      this.dragging = false;
      if (!wasDragging) {
        if (!cancel) this.onClick?.();
        return;
      }
      // Respect the chosen spot for a while, then resume idle wandering.
      this.placedUntil = performance.now() + rand(90000, 150000);
      const v = this.pointerSpeed();
      // let go while the pointer was still moving fast: she flies off with it
      if (!cancel && Math.hypot(v.x, v.y) >= THROW_MIN && !reducedMotion.matches) {
        this.throwHer(v.x, v.y); // the panel stays away until she's back to herself
        return;
      }
      this.setStance('stand');
      this.drop();
    };
    this.cancelGrab = () => release(true);
    window.addEventListener('mouseup', e => { if (!e || e.button === 0) release(); });
    window.addEventListener('blur', this.cancelGrab);
    window.addEventListener('pointercancel', this.cancelGrab);
  }

  // Keep the held pose and grip as the native overlay moves to the next screen.
  async dragCross(side, y, down) {
    this.dragCrossing = true;
    this.pendingDragPoint = null;
    this.root.hidden = true;
    try {
      const there = await this.onCross?.(side, { x: side > 0 ? this.view.w : 0, y }, { held: true });
      if (!there) return;
      const x = there.cursor?.x ?? (side > 0 ? 0 : this.view.w - 1);
      const nextY = there.cursor?.y ?? there.y;
      const at = this.held?.at || down.at;
      const s = this.scale;
      if (this.held?.fromRest) this.positionCarry(x, nextY);
      else this.pos = { x: x - (at.x - SPRITE.feet.x) * s * this.facing, y: nextY - (at.y - SPRITE.feet.y) * s };
      Object.assign(down, { x, y: nextY, pos: { ...this.pos } });
      this.place();
      if (!reducedMotion.matches) {
        const edge = side > 0 ? 0 : this.view.w;
        this.fx.infect(edge - side * 14, there.y, { h: 260 * s + 60, dir: side, leaving: false, clean: true });
        this.fx.strike(edge + side * 36, there.y, { reach: 120 * s + 40, count: 3, cross: 1, life: 300, inward: true });
        this.voice.play('teleport-in');
      }
    } catch (error) {
      console.warn('Capri could not cross to the next display:', error);
    } finally {
      this.root.hidden = this.hidden;
      this.dragCrossing = false;
      down.releaseOnArrival?.();
    }
  }
  // How fast the pointer holding her was going just now (px/s): none if it had stopped.
  pointerSpeed(now = performance.now()) {
    const pts = this.track.filter((p) => now - p.t < 80);
    if (pts.length < 2 || now - pts.at(-1).t > 60) return { x: 0, y: 0 };
    const a = pts[0], b = pts.at(-1);
    const dt = Math.max(0.012, (b.t - a.t) / 1000);
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  }

  // Always upright, including catches and grabs below the hips.
  // The horizontal drawing has no matching handhold on the upright cel.
  // Near the floor move the pivot down the torso and planted leg instead of losing the pointer.
  positionCarry(x, y) {
    const s = this.scale;
    const gy = clamp(SPRITE.feet.y - (this.floor-y)/s, SPRITE.head.y, 411);
    const gx = gy < 216 ? 124 : gy < 266 ? 124 - (gy-216)*.29 : 109.5 + (gy-266)*.062;
    this.held.at = {x:gx, y:gy};
    this.pos = {x:x-(gx-SPRITE.feet.x)*s*this.facing, y:Math.min(this.floor,y+(SPRITE.feet.y-gy)*s)};
  }

  pickUp(down) {
    const was = this.stance;
    const fromRest = was === 'sit' || !!this.restFig;
    const origin = fromRest && !reducedMotion.matches ? this.head() : null;
    if (origin && this.restFig) {
      // The old drawing owns only its exit frames. Never let a late callback reset a new grab.
      const fig = this.restFig;
      this.restFig = null;
      this.restFlash(fig).finally(() => fig.stop());
    }
    this.unpet();
    this.wake();
    this.sprite?.prepare('carry');
    this.prepareFlight();
    if (this.rapidStars) this.rapidStars.life = 0;
    this.throwId += 1; // whatever was going on after a throw is over
    this.flight = null;
    this.squash = null;
    this.override = null;
    this.busy = false;
    this.dragging = true;
    this.manuallyPlaced = true;
    this.heldAt = performance.now();
    this.lastActivity = this.heldAt;
    this.heldLongSaid = false;
    this.heldDizzySaid = false;
    this.rapidMoveSince = 0;
    this.rapidMoveUntil = 0;
    this.rapidStars = null;
    this.endAct(false);
    const at = fromRest ? {...SPRITE.head} : { x: clamp(down.at.x, 24, SPRITE.width - 24), y: clamp(down.at.y, 24, SPRITE.height - 24) };
    this.held = { at, fromRest, teleport: !!origin, velocity: 0, last: this.heldAt };
    this.setStance('held');
    this.spin = 0;
    // the point you hold stays right under the pointer, whatever she does around it
    const s = this.scale;
    this.pos = { x: down.x - (at.x - SPRITE.feet.x) * s * this.facing, y: down.y - (at.y - SPRITE.feet.y) * s };
    if (fromRest) this.positionCarry(down.x, down.y);
    down.pos = { ...this.pos };
    Object.assign(this.p, { glitch: 0, split: 0, silAmount: 0 });
    if (origin) {
      const held = this.held;
      let end = {x:down.x, y:down.y};
      const follow = () => {
        if (this.held === held) end = this.screenPoint(held.at.x, held.at.y);
        return end;
      };
      this.fx.travel(origin, end, {follow, life:5*ON_ONES, reach:38*s+12, sharp:true, width:5});
      this.fx.strike(end.x, end.y, {follow, life:6*ON_ONES, reach:80*s, count:2, inward:true, width:.65});
    }
    this.drawFrame();
    // A catch can interrupt a throw before its landing resumes the panel.
    if (was === 'fly') this.onTeleport?.('end');
    this.voice.play(origin ? 'teleport-in' : 'tick');
    this.place();
  }

  // A damped pendulum with a dead zone for mouse noise. Even at high
  // speed the drawing remains upright and the grab point stays fixed.
  swing(now) {
    const h = this.held;
    if (!h || reducedMotion.matches) { this.spin = 0; return; }
    const dt = clamp((now - h.last) / 1000, 0, .05);
    h.last = now;
    const vx = this.pointerSpeed(now).x;
    const target = clamp(Math.sign(vx) * Math.max(0, Math.abs(vx) - 65) * .012, -17, 17);
    h.velocity += (target - this.spin) * 145 * dt;
    h.velocity *= Math.exp(-14 * dt);
    this.spin = clamp(this.spin + h.velocity * dt, -19, 19);
    if (!target && Math.abs(this.spin) < .04 && Math.abs(h.velocity) < .5) this.spin = h.velocity = 0;
  }

  // A direction on screen in the frame of her drawing (turned and mirrored like it).
  inFrame(x, y) {
    const a = -this.spin * DEG;
    return [(x * Math.cos(a) - y * Math.sin(a)) * this.facing, x * Math.sin(a) + y * Math.cos(a)];
  }

  // ---------- thrown ----------

  prepareFlight() {
    this.spinHulls ??= new Map();
    for (const name of ['spin']) {
      this.sprite.prepare(name).then(ready => {
        if (!ready || this.spinHulls.has(name)) return;
        const image = this.sprite.textures.get(name)?.image;
        if (!image) return;
        const alpha = this.buildAlphaMap(image, CEL[name], spinBounds);
        this.hitMaps.set(name, alpha);
        this.spinHulls.set(name, buildHull(alpha, spinBounds));
      });
    }
  }

  // Only release starts a tumble. The point that was grabbed has no
  // effect on the direction of the throw.
  throwHer(vx, vy) {
    if (reducedMotion.matches || this.stowed || this.dormant) {
      this.setStance('stand');
      this.onTeleport?.('end');
      this.drop();
      return;
    }
    const s = this.scale;
    const speed = Math.hypot(vx, vy);
    if (speed > THROW_MAX) {
      vx *= THROW_MAX / speed;
      vy *= THROW_MAX / speed;
    }
    // where her middle is right now (held, she turns on where you held her)
    const c = this.screenPoint(MID.x, MID.y);
    this.onTeleport?.('start');
    this.throwId += 1;
    this.busy = true;
    this.setStance('fly');
    // Decide at release, not at the apex where vertical speed crosses zero.
    const tossUp = vy < 0 && Math.abs(vx) <= -vy * .5;
    const tumble = !tossUp && speed >= SPIN_MIN && Math.abs(vx) >= SPIN_MIN * .75;
    const along = clamp(this.spin, -19, 19);
    const dir = Math.abs(vx) > 120 ? Math.sign(vx) : this.facing;
    const w = tumble ? dir * clamp(920 + (speed - SPIN_MIN) * .12, 920, 1260)
      : clamp(vx * .19, -370, 370);
    // A sideways flick from floor level needs clearance for the first turn.
    if (tumble && Math.abs(vx) > Math.abs(vy) * 2 && this.floor - this.pos.y < 95 * s) {
      vy = Math.min(vy, -560);
    }
    this.flight = {
      kind: 'throw', id: this.throwId, c, v: { x: vx, y: vy }, a: along, w,
      tumble, cel: tumble ? 'spin' : 'stand', arc: 0,
      last: performance.now(), freezeUntil: 0, release: 2, frame: 0, hits: 0, hard: 0,
    };
    this.spin = along;
    this.setMid(c);
    this.voice.play('throw', { power: Math.min(1, Math.hypot(vx, vy) / THROW_MAX) });
    this.place();
  }

  // Flying: her trail and her mane follow where she's going, in her own (turned, mirrored) frame.
  flyPose(pose) {
    const f = this.flight;
    if (!f) return;
    if (f.tumble) {
      pose.hair = 3.2 * Math.sin(f.arc * DEG + .4) - clamp(f.v.x / 550, -3, 3) * this.facing;
      pose.mane = .065;
      pose.head = 0;
      return;
    }
    const speed = Math.hypot(f.v.x, f.v.y);
    if (speed < 1) return;
    const [ux, uy] = this.inFrame(f.v.x / speed, f.v.y / speed);
    const k = Math.min(1, speed / 2400);
    pose.hair = clamp(-ux * 9 * k, -8, 8);
    pose.mane = Math.max(pose.mane, 0.28 + 0.4 * k);
    if (f.kind === 'throw') {
      pose.armL = -.23 + .18 * uy;
      pose.armR = .31 - .18 * uy;
      pose.kickL = .1 - .14 * ux;
      pose.kickR = .1 + .14 * ux;
      if (f.release > 0) Object.assign(pose, { sy: 1.09, sx: .95 });
    }
  }

  // One drawing of her flight: gravity, a little air, her spin; then whatever she runs into.
  updateFly(now) {
    const f = this.flight;
    if (!f || f.crossing) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - f.last) / 1000));
    f.last = now;
    if (f.floorHit) {
      const t = clamp((now - f.floorHit.start) / 260, 0, 1);
      if (t >= 1) return this.landOnFeet(f);
      const rise = ease.inOut(clamp((t - .36) / .64, 0, 1));
      f.a = this.spin = f.floorHit.angle * (1 - rise);
      f.c.y = this.view.floor - 2 - this.reachAt(f.a).maxY - 24 * this.scale * Math.sin(Math.PI * rise);
      this.setMid(f.c);
      return;
    }
    if (now < f.freezeUntil) {
      this.place(); // the hit stop: stuck to what she hit for a few drawings
      return;
    }
    f.frame += 1;
    if (f.release > 0) f.release -= 1;
    const { w } = this.view;
    const ground = this.view.floor - 2;
    const before = this.reachAt(f.a);
    const prev = { ...f.c };
    f.v.y += (f.kind === 'leap' ? LEAP_GRAVITY : THROW_GRAVITY) * dt;
    f.v.x *= Math.pow(0.8, dt);
    if (f.tumble) {
      f.w *= Math.exp(-.32 * dt);
      f.arc += Math.abs(f.w) * dt;
      f.cel = 'spin';
    } else if (f.kind === 'throw') {
      const bank = clamp(f.v.x * .026, -36, 36) * clamp(1 - f.v.y / 1150, 0, 1);
      f.w += (bank - f.a) * 145 * dt;
      f.w *= Math.exp(-13 * dt);
    }
    f.a += f.w * dt;
    f.c.x += f.v.x * dt;
    f.c.y += f.v.y * dt;
    const r = this.reachAt(f.a);

    // the sides of the screen: through to the next screen if there's one there, else she hits them
    for (const side of [-1, 1]) {
      const out = side < 0 ? f.c.x + r.minX < 0 : f.c.x + r.maxX > w;
      if (!out || Math.sign(f.v.x) !== side) continue;
      if (this.canCross?.(side, f.c.y)) {
        if (side < 0 ? f.c.x + r.maxX < -6 : f.c.x + r.minX > w + 6) {
          this.crossOver(side);
          return;
        }
        continue;
      }
      f.c.x = side < 0 ? -r.minX : w - r.maxX;
      this.impact({ x: -side, y: 0 }, Math.abs(f.v.x), { x: side < 0 ? 0 : w, y: f.c.y });
      f.v.x = -f.v.x * 0.42;
      f.v.y *= 0.85;
      f.w = -f.w * 0.55 + rand(-90, 90);
    }

    // the top of the screen
    if (f.c.y + r.minY < 0 && f.v.y < 0) {
      f.c.y = -r.minY;
      this.impact({ x: 0, y: 1 }, -f.v.y, { x: f.c.x, y: 0 });
      f.v.y = -f.v.y * 0.35;
      f.w *= 0.7;
    }
    // the top edge of a window, on her way down
    if (f.v.y > 0) {
      const win = this.ledgeUnder(prev.y + before.maxY, f.c.y + r.maxY, f.c.x);
      if (win && this.onLedge(f, win, r)) return;
    }
    if (f.c.y + r.maxY >= ground) {
      f.c.y = ground - r.maxY;
      if ((!f.tumble || f.v.y >= 0) && this.onFloor(f, r)) return;
    }
    this.spin = f.a;
    this.setMid(f.c);
  }

  // She hits something at `speed` px/s, at screen point `at`, `n` pointing away from what she hit:
  // the harder, the longer she sticks to it (the hit stop), the flatter she gets against it, the
  // bigger the shockwave and the cracks it leaves. A window she hits shakes under her.
  impact(n, speed, at, win = null) {
    const f = this.flight;
    const s = this.scale;
    const hard = clamp((speed - 250) / 2300, 0, 1);
    const now = performance.now();
    f.hits += 1;
    f.hard = Math.max(f.hard, hard);
    const hold = Math.round(lerp(1, 4, hard)); // drawings she stays stuck to it
    if (hard > 0.12) f.freezeUntil = now + hold * ON_ONES;
    const mid = this.flat(MID.x, MID.y);
    this.squash = { n, k: lerp(0.84, 0.56, hard), t: now, hold, rel: { x: at.x - mid.x, y: at.y - mid.y } };
    this.voice.play('crash', { power: hard });
    this.fx.ring(at.x, at.y, { size: lerp(0.18, 0.7, hard) });
    this.fx.burst(at.x, at.y, { count: Math.round(lerp(5, 20, hard)), power: lerp(0.3, 0.95, hard), spread: 30 });
    const rect = win ? () => this.windows.wins.find((o) => o.id === win.id) || null : null;
    const covers = win ? () => this.coversOf(win.id) : null;
    if (win) this.fx.jolt(rect, { covers, power: Math.max(0.3, hard) });
    if (hard > 0.62) this.fx.lines(mid.x, mid.y, { inner: 110 * s + 50, life: 360 });
    if (hard > 0.3) this.flash(hard > 0.65 ? [INK, RED] : [INK]);
    const p = this.p;
    p.glitchSeed = Math.random() * 100;
    p.glitch = 0.2 + hard * 0.45;
    p.split = 2 + hard * 6;
    tween(p, { glitch: 0, split: 0 }, 300, ease.out);
  }

  // Flattened against what she just hit, on screen (whichever way she's turned), around where she
  // hit it: held while the hit stop lasts, then back through an overshoot, a drawing each.
  squashNow() {
    const q = this.squash;
    if (!q) return null;
    const frame = Math.floor((performance.now() - q.t) / ON_ONES);
    const k = frame < q.hold ? q.k : [1 + (1 - q.k) * 0.5, 0.95, 1.02][frame - q.hold];
    if (k === undefined) {
      this.squash = null;
      return null;
    }
    const across = 1 + (1 - k) * 0.6;
    const mid = this.flat(MID.x, MID.y);
    const at = { x: mid.x + q.rel.x, y: mid.y + q.rel.y };
    return Math.abs(q.n.x) > Math.abs(q.n.y) ? { x: k, y: across, at } : { x: across, y: k, at };
  }

  // Coming down on the floor: on her feet if she's upright, a bounce if she comes down hard, else
  // a soft sideways landing on the floor. True when she's done flying.
  onFloor(f, r) {
    const n = norm(f.a);
    const at = { x: f.c.x + r.low, y: this.view.floor - 2 };
    if (f.tumble && Math.abs(n) >= 30) {
      f.cel = 'spin';
      f.floorHit = { start: f.last, angle: n };
      this.spin = n;
      this.setMid(f.c);
      this.impact({ x: 0, y: -1 }, f.v.y, at);
      f.v.x *= .55;
      return true;
    }
    if (Math.abs(n) < 30 || Math.abs(f.v.x) > 250) {
      this.landOnFeet(f);
      return true;
    }
    if (f.v.y > 420) {
      this.impact({ x: 0, y: -1 }, f.v.y, at);
      f.v.y = -f.v.y * 0.36;
      f.v.x *= 0.72;
      f.w = f.w * 0.5 - f.v.x * 0.12;
      return false;
    }
    this.landOnFeet(f);
    return true;
  }

  // The window ledge she's coming down onto this drawing (her lowest point went from fromY to toY), if any.
  ledgeUnder(fromY, toY, x) {
    for (const win of this.windows.wins) {
      if (!this.canSit(win) || fromY > win.y + 2 || toY < win.y) continue;
      if (x < win.x + 30 || x > win.x + win.w - 30 || this.covered(win, x)) continue;
      return win;
    }
    return null;
  }

  // Coming down on a window ledge: she catches it and sits there if she's about upright or slow
  // enough, else she bounces off it and it shakes. True when she's done flying.
  onLedge(f, win, r) {
    const n = norm(f.a);
    if (Math.abs(n) < 45 || f.v.y < 600) {
      this.catchLedge(f, win);
      return true;
    }
    f.c.y = win.y - r.maxY;
    this.impact({ x: 0, y: -1 }, f.v.y, { x: f.c.x + r.low, y: win.y }, win);
    f.v.y = -f.v.y * 0.38;
    f.v.x *= 0.8;
    f.w = f.w * 0.6 + rand(-120, 120);
    return false;
  }

  catchLedge(f, win) {
    this.flight = this.squash = null;
    const dx = clamp(f.c.x - win.x, 50, win.w - 60);
    this.pos = this.seat(win, dx);
    this.setStance('sit', { perch: { id: win.id, dx } });
    this.voice.play('land');
    this.fx.burst(this.pos.x, win.y, { count: 8, power: 0.4, spread: 40 });
    this.place();
    this.perform('plop');
    this.settle();
    if (f.kind === 'throw') this.onThrown?.({ how: 'ledge', hard: f.hard, hits: f.hits });
  }

  landOnFeet(f) {
    this.flight = this.squash = null;
    this.setStance('stand');
    const margin = 90 * this.scale;
    this.pos = { x: clamp(f.c.x, margin, this.view.w - margin), y: this.floor };
    const hard = clamp((f.v.y - 250) / 2300, 0, 1);
    if (!f.floorHit) this.voice.play(hard > .3 ? 'crash' : 'land', { power: hard * .7 });
    if (hard > .55) this.fx.ring(this.pos.x, this.pos.y, { size: .22 + hard * .13 });
    this.beginBrake(f.kind === 'throw' ? f.v.x : 0, f.v.y, performance.now());
    this.settle();
    this.onThrown?.({ how: f.kind === 'leap' ? 'leap' : 'feet', hard: f.hard, hits: f.hits });
  }

  // Braking never takes ownership of input. The first new grab cancels it.
  beginBrake(vx, vy, now) {
    if (reducedMotion.matches) return;
    if (this.rapidStars) this.recoverOnFloor(now);
    const s = this.scale;
    const power = clamp(Math.hypot(vx, vy) / 1350, .28, 1);
    const x = this.pos.x;
    const duration = Math.abs(vx) > 220 ? 180 + power * 195 : 95;
    const distance = Math.abs(vx) > 220 ? clamp(vx * duration / 2500, -235 * s, 235 * s) : 0;
    const margin = 90 * s;
    const dx = distance ? clamp(x + distance, margin, this.view.w - margin) - x : 0;
    this.braking = { x, dx, dir: Math.sign(dx), power, start: now, duration };
  }

  advanceBrake(now) {
    const b = this.braking;
    const t = clamp((now - b.start) / b.duration, 0, 1);
    this.pos.x = b.x + b.dx * t * (2 - t);
    if (now >= b.start + b.duration + 260) this.braking = null;
  }

  // ---------- other screens ----------

  // Through the edge of her screen to the next one (thrown, or jumping over): her window moves
  // there (onCross), and she comes in through the matching edge, going on the same way.
  async crossOver(side) {
    const f = this.flight;
    f.crossing = true;
    this.root.hidden = true; // past the edge: nothing of her left here while her window moves
    this.fx.clear();
    const there = this.onCross ? await this.onCross(side, { ...f.c }).catch(() => null) : null;
    if (this.flight !== f) return;
    this.root.hidden = this.hidden;
    const r = this.reachAt(f.a);
    f.crossing = false;
    f.last = performance.now();
    if (!there) {
      // nowhere to go after all: back in through the edge she left by
      f.c.x = side > 0 ? this.view.w - r.maxX : -r.minX;
      f.v.x = -f.v.x * 0.4;
      return;
    }
    // just outside the edge she comes in by, on the other screen
    f.c = { x: side > 0 ? -r.maxX - 4 : this.view.w - r.minX + 4, y: clamp(there.y, 80, this.view.floor - 80) };
    this.fx.infect(side > 0 ? -14 : this.view.w + 14, f.c.y, { h: 260 * this.scale + 60, dir: side, leaving: false, clean: true });
    this.voice.play('teleport-in');
    this.setMid(f.c);
    this.place();
  }

  // Over to the screen next to this one, through their shared edge (`side`: -1 left, 1 right): she
  // turns to it, crouches, and jumps, leading with her arm. She goes through the edge like a throw
  // would (canCross / onCross), and lands on her feet over there.
  async leapTo(side, { throughY } = {}) {
    if (this.busy || this.stowed || this.dormant || this.hidden || this.dragging || reducedMotion.matches) return false;
    if (this.stance !== 'stand' && this.stance !== 'sit') return false;
    this.busy = true;
    this.wake();
    this.onTeleport?.('start');
    this.stopPointing();
    this.endAct(false);
    this.facing = side > 0 ? -1 : 1;
    await this.perform('crouch', side);
    const s = this.scale;
    const c = this.flat(MID.x, MID.y);
    const dist = Math.max(80, side > 0 ? this.view.w - c.x : c.x) + 160 * s;
    const T = clamp(dist / 1700, 0.32, 0.85); // seconds to the edge
    const through = Number.isFinite(throughY) ? clamp(throughY, 80, this.view.floor - 80) : clamp(c.y - 140, 120, c.y);
    this.throwId += 1;
    this.flight = {
      kind: 'leap', id: this.throwId, c, v: { x: (side * dist) / T, y: (through - c.y - 0.5 * LEAP_GRAVITY * T * T) / T },
      a: side * 10, w: 0, last: performance.now(), freezeUntil: 0, release: 1, frame: 0, hits: 0, hard: 0,
    };
    this.setStance('fly', { dir: side });
    this.spin = side * 10;
    this.setMid(c);
    this.voice.play('rise');
    this.fx.burst(this.pos.x, this.pos.y, { count: 10, power: 0.5, spread: 50 * s });
    this.place();
    return true;
  }

  // Land on the side opposite the pointer, facing inward.
  arriveAtEdge(cursor, chip = null) {
    const right = cursor?.inside && cursor.x < this.view.w / 2;
    const to = this.spot(right ? 'post' : 'chip');
    const face = right ? 1 : -1;
    const edge = {x:right ? this.view.w : 0, y:to.y - 340*this.scale};
    return this.arrive(to, {face, fromHead:chip ?? edge, trail:true});
  }

  async jumpScreen(go) {
    if (this.stowed) {
      await go(); // put away: her biochip just goes along with her window
      return;
    }
    if (this.dormant) await this.rouse();
    for (let i = 0; (this.busy || this.dragging) && i < 40; i++) await sleep(100);
    if (this.busy || this.dragging) return null;
    this.busy = true;
    let completed = false;
    try {
      this.wake();
      this.onTeleport?.('start');
      const start = this.head();
      const edge = start.x < this.view.w/2 ? 0 : this.view.w;
      const exit = {x:start.x + clamp(edge-start.x,-240*this.scale,240*this.scale), y:start.y-60*this.scale};
      const origin = await this.vanish({toward:exit});
      if (origin && !reducedMotion.matches) {
        this.fx.travel(origin, exit, {life:5*ON_ONES, reach:50*this.scale+20, sharp:true});
        await sleep(4*ON_ONES);
      }
      this.root.hidden = true;
      this.fx.clear();
      this.setStance('stand');
      const cursor = await go().catch(() => null);
      this.root.hidden = this.hidden;
      await this.arriveAtEdge(cursor);
      await this.settle();
      completed = true;
      return cursor;
    } finally {
      this.root.hidden = this.hidden;
      this.busy = false;
      if (!completed) this.onTeleport?.('end');
    }
  }

  // ---------- your PC (pc.js) ----------

  // Is she out and free to act, with nothing else going on?
  get free() {
    return !this.busy && !this.stowed && !this.dormant && !this.hidden && !this.dragging && !this.act
      && (this.stance === 'stand' || this.stance === 'sit');
  }

  // The battery running out: she sags and flickers, fading, then holds on.
  async drain() {
    if (!this.free) return false;
    this.perform('drained');
    if (reducedMotion.matches) return true;
    const p = this.p;
    for (const [alpha, ms] of [[0.45, 120], [1, 90], [0.3, 160], [0.85, 110], [0.5, 140], [1, 0]]) {
      p.alpha = alpha;
      p.glitchSeed = Math.random() * 100;
      p.glitch = alpha < 0.6 ? 0.25 : 0;
      await sleep(ms);
    }
    p.glitch = 0;
    return true;
  }

  // Plugged back in: the power rushes into her, her specks light up, a hop.
  recharge() {
    if (this.stowed || this.dormant || this.hidden) return;
    const h = this.head();
    if (!reducedMotion.matches) {
      this.fx.burst(h.x, h.y + 60 * this.scale, { count: 16, inward: true, power: 0.6, spread: 140 * this.scale });
      tween(this.p, { sparkle: 1.9 }, 300, ease.out).then(() => tween(this.p, { sparkle: 1 }, 700, ease.inOut));
    }
    this.voice.play('rise');
    if (this.free) this.perform('hop');
  }

  // A USB stick plugged in: she dives down into it (by the clock, where Windows shows it), has a
  // look around in there, and comes back out to her spot.
  async visit(at) {
    if (!this.free || reducedMotion.matches) return false;
    this.busy = true;
    this.wake();
    this.onTeleport?.('start');
    await this.perform('dive');
    const head = await this.vanish({ beam: false });
    this.fx.streak(head.x, head.y, at.x, at.y);
    this.fx.burst(at.x, at.y, { count: 12, inward: true, power: 0.5, spread: 30 });
    this.fx.ring(at.x, at.y, { size: 0.3 });
    this.voice.play('bolt');
    for (let i = 0; i < 3; i++) {
      await sleep(650);
      this.fx.crackle(at, { life: 380, radius: 40, count: 2 }); // her, rummaging in there
    }
    await sleep(300);
    const to = this.spot('post');
    const toHead = this.head(to);
    this.fx.ring(at.x, at.y, { size: 0.35 });
    this.fx.burst(at.x, at.y, { count: 12, power: 0.6, spread: 30 });
    this.fx.streak(at.x, at.y, toHead.x, toHead.y);
    await sleep(60);
    await this.arrive(to);
    await this.settle();
    return true;
  }

  // Let go of her: onto a ledge if her hips are right at one, otherwise she falls.
  recoveryStrike() {
    const half = 209 * this.scale;
    this.fx.strike(this.pos.x, this.floor - half, {
      reach: half + 30, count: 3, cross: 1, life: 320, inward: true, cone: .25,
    });
    this.voice.play('teleport-in');
  }

  recoverOnFloor(now) {
    const stars = this.rapidStars;
    if (!stars || reducedMotion.matches || now >= stars.born + stars.life) return;
    const distance = this.floor - this.pos.y;
    const travel = distance > 30 ? clamp(distance * .2, 110, 220) : 0;
    if (travel) {
      this.fx.travel(this.head(), { x: this.pos.x, y: this.floor - 209 * this.scale },
        { life: travel, reach: 50 * this.scale + 20, sharp: true });
    }
    this.pos.y = this.floor;
    const start = now + travel;
    stars.life = start + 3200 - stars.born;
    this.recovery = { start, shake: start + 3200, returnAt: start + 3620, arrived: !travel };
    if (!travel) this.recoveryStrike();
  }

  drop() {
    const s = this.scale;
    const hip = this.pos.y - (SPRITE.feet.y - SPRITE.hip) * s;
    for (const win of this.windows.wins) {
      if (!this.canSit(win) || Math.abs(hip - win.y) > 26) continue;
      if (this.pos.x < win.x + 40 || this.pos.x > win.x + win.w - 40 || this.covered(win, this.pos.x)) continue;
      const dx = this.pos.x - win.x;
      this.pos = this.seat(win, dx);
      this.setStance('sit', { perch: { id: win.id, dx } });
      this.perform('plop');
      this.voice.play('land');
      return;
    }
    if (this.rapidStars && (this.pos.y >= this.floor - 2 || this.landing().stance === 'stand')) {
      this.recoverOnFloor(performance.now());
    }
    if (this.pos.y < this.floor - 2) this.fall();
  }

  // Your pointer stroking her mane (no button down), back and forth a few times running: she
  // leans into it and purrs, her specks glowing (onPet 'start', then 'end' once the strokes stop).
  // Too long nonstop and she's had enough ('enough'): not again for a while.
  stroke(x, y) {
    const now = performance.now();
    const s = this.scale;
    const free = !this.busy && !this.dragging && !this.hidden && !this.stowed && !this.dormant
      && !SPUN.has(this.stance) && this.stance !== 'fall' && now >= this.petRefuseUntil;
    const head = this.head();
    const onMane = y <= head.y + 30 * s
      && (!this.restFig || (Math.abs(x - head.x) <= 100 * s && y >= head.top));
    if (!free || !onMane || !this.hit(x, y)) return;
    const pet = this.pet;
    if (!pet) {
      this.pet = { x, dir: 0, run: 0, turns: 0, last: now, since: 0, purred: 0, end: 0 };
      return;
    }
    const dx = x - pet.x;
    pet.x = x;
    if (!dx) return;
    if (now - pet.last > PET_GAP + 300) {
      pet.turns = pet.run = pet.dir = 0;
      pet.last = now;
      pet.since = 0;
    }
    if (Math.sign(dx) === pet.dir || !pet.dir) {
      pet.dir = Math.sign(dx);
      pet.run += Math.abs(dx);
      if (pet.since && !reducedMotion.matches) {
        this.petFlutter = { time: now, strength: clamp(dx / s, -5, 5) };
      }
      return;
    }
    // a turn: it counts if that stroke was long enough, and a stroke soon after the last one
    if (pet.run >= STROKE * s) {
      pet.turns = now - pet.last <= PET_GAP ? pet.turns + 1 : 1;
      pet.last = now;
    }
    pet.dir = Math.sign(dx);
    pet.run = Math.abs(dx);
    if (pet.turns < 3) return;
    if (!reducedMotion.matches) {
      this.petFlutter = { time: now, strength: clamp(dx / s, -5, 5) };
    }
    clearTimeout(pet.end);
    pet.end = setTimeout(() => this.unpet(), PET_GAP + 300);
    if (!pet.since) {
      pet.since = now;
      tween(this.p, { sparkle: 1.7 }, 400, ease.out);
      this.onPet?.('start');
    } else if (now - pet.since > PET_ENOUGH) {
      this.petRefuseUntil = now + 30000;
      this.unpet();
      this.onPet?.('enough');
      return;
    }
    if (now - pet.purred > 1500) {
      pet.purred = now;
      this.voice.play('purr');
    }
    if (!this.restFig && this.act?.player.name !== 'petted') this.perform('petted', x < this.pos.x ? -1 : 1);
  }

  // The strokes stopped (or she's had enough): her specks back to normal.
  unpet() {
    const pet = this.pet;
    this.pet = null;
    this.petFlutter = null;
    if (!pet?.since) return;
    clearTimeout(pet.end);
    tween(this.p, { sparkle: 1 }, 600, ease.inOut);
    this.onPet?.('end');
  }

  // When the pointer comes close she turns around to face it and cocks her head;
  // if she's peeking, she's shy and ducks away.
  notice(x, y) {
    if (this.pet?.since || this.busy || this.hidden || this.lounge || this.braking || this.dragging || this.stance === 'fall') return;
    const h = this.head();
    if (Math.hypot(x - h.x, y - h.y) > 230) return;
    const now = performance.now();
    if (this.mode === 'sleep') this.wake();
    if (now < this.nextNotice) return;
    this.nextNotice = now + 15000;
    if (this.stance === 'peek') {
      this.unpeek({ shy: true });
      return;
    }
    const wanted = x < this.pos.x ? 1 : -1;
    if (wanted !== this.facing && this.stance === 'stand') {
      this.perform('turn');
      return;
    }
    if (this.mode !== 'idle') return;
    // now and then she's a little menace about it
    if (Math.random() < 0.3 && this.zap(x, y)) return;
    this.perform('curious', x < h.x ? -1 : 1);
  }
}

// p turned by `a` radians around o, the way CSS rotate() turns things (clockwise on screen).
function turnAround(p, o, a) {
  const c = Math.cos(a), s = Math.sin(a), dx = p.x - o.x, dy = p.y - o.y;
  return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c };
}

// An angle in degrees, brought back between -180 and 180.
function norm(deg) {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

// Her outline at rest (the alpha map), as a convex hull around her middle, in sprite px: how far
// she reaches in any direction once she's turned (reachAt). Her mane is most of it.
const spinBounds = (() => {
  const [x, y, w, h] = CEL.spin.rect;
  const left = Math.floor(x), top = Math.floor(y);
  return [left, top, Math.ceil(x + w) - left, Math.ceil(y + h) - top];
})();

function inSilhouette(mask, pixel) {
  return (mask[pixel >>> 3] & (1 << (pixel & 7))) !== 0;
}

function buildHull(alpha, [left, top, w, h] = [0, 0, SPRITE.width, SPRITE.height]) {
  const pts = [];
  for (let y = 0; y < h; y += 3) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) {
      if (inSilhouette(alpha, y * w + x)) {
        if (a < 0) a = x;
        b = x;
      }
    }
    if (a >= 0) pts.push([a + left - MID.x, y + top - MID.y], [b + left - MID.x, y + top - MID.y]);
  }
  // Andrew's monotone chain
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}
