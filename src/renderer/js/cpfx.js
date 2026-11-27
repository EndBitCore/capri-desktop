// Her Mainframe as Cyberpunk 2077's settings, the living part: the sounds of the menu (made here, with Web Audio:
// no files), its glitches (the screen lagging and tearing now and then), headings decoding out of noise, rows
// rising in one after another, the ◄ value ► selectors with their pips, the bars filling, and the open/close.

import { FxLayer } from './fx.js';

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* no storage */ } },
};
const rnd = (a, b) => a + Math.random() * (b - a);
// her menu's "Animations" (like Windows / full / reduced) rules this window too: set from the Mainframe's state
let motion = 'auto';
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => motion === 'reduced' || (motion === 'auto' && systemMotion.matches);
export function setMotion(m) {
  motion = ['full', 'reduced'].includes(m) ? m : 'auto';
  document.documentElement.dataset.motion = calm() ? 'reduced' : 'full';
  schedule();
}
systemMotion.addEventListener?.('change', () => setMotion(motion));

// Use the same drawing cadence as Capri, including her anime mode.
let menuFps = 60;
const actionLayers=new Set();
export const fpsValue = value => value === 'anime' ? 24 : value === '30' ? 30 : 60;
function quantize() {
  for (const animation of document.getAnimations()) {
    if(animation.constructor.name==='CSSTransition'||animation.animationName?.startsWith('native-switch-')||animation.effect?.target?.closest?.('.effort-panel'))continue;
    const effect=animation.effect, duration=effect?.getComputedTiming().duration;
    if (Number.isFinite(duration) && duration>0) effect.updateTiming({easing:`steps(${Math.max(1,Math.round(duration*menuFps/1000))},end)`});
  }
}
export function setFps(value) {
  const next=fpsValue(value);if(next===menuFps && document.documentElement.dataset.menuFps)return;
  menuFps=next;document.documentElement.dataset.menuFps=String(next);
  document.documentElement.style.setProperty('--menu-fps',String(next));
  document.documentElement.style.setProperty('--menu-short-frames',String(Math.max(1,Math.round(next*.12))));
  document.documentElement.style.setProperty('--menu-hover-frames',String(Math.max(1,Math.round(next*.16))));
  if(closeLayer)closeLayer.maxFps=next;
  for(const layer of actionLayers)layer.maxFps=next;
  quantize();
}
// Bounded effect for a completed action. It never performs the action itself.
export function strikeElement(target,{remove=false}={}) {
  if(!target?.isConnected || calm() || document.hidden)return Promise.resolve();
  const rect=target.getBoundingClientRect();
  const canvas=document.createElement('canvas');canvas.className='cp-action-canvas';canvas.setAttribute('aria-hidden','true');document.body.append(canvas);
  const fx=new FxLayer(canvas);actionLayers.add(fx);fx.maxFps=menuFps;fx.resize(innerWidth,innerHeight);
  const at={x:Math.min(innerWidth-12,Math.max(12,rect.x+rect.width*.55)),y:Math.min(innerHeight-12,Math.max(12,rect.y+rect.height*.5))};
  fx.bolt({x:Math.max(8,at.x-160),y:Math.max(0,at.y-180)},at,{life:320,forks:3,width:3});
  fx.crackle(at,{life:330,radius:55,count:4});sfx.select();
  const animation=target.animate(remove?[{opacity:1,transform:'translateX(0)',filter:'brightness(1)'},{offset:.35,opacity:.8,transform:'translateX(8px)',filter:'brightness(1.6)'},{opacity:0,transform:'translateX(35px) scaleY(.15)',filter:'brightness(.7)'}]:[{filter:'brightness(1)'},{filter:'brightness(1.35)'},{filter:'brightness(1)'}],{duration:remove?430:260,easing:`steps(${Math.round(menuFps*(remove ? .43 : .26))},end)`});
  return new Promise(resolve=>setTimeout(()=>{animation.cancel();fx.items=[];actionLayers.delete(fx);canvas.remove();resolve();},remove?460:300));
}

// ---------------- sounds ----------------

class Sfx {
  constructor() {
    this.on = store.get('mf-sfx', true);
    this.windowOn = store.get('mf-window-sfx', true);
    this.ctx = null;
    this.last = {};
  }

  set(on) { this.on = on; store.set('mf-sfx', on); if (on) this.select(); }
  setWindow(on) { this.windowOn = Boolean(on); store.set('mf-window-sfx', this.windowOn); }

  ac() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        // a little glue: a compressor so stacked blips never clip, then the master level
        this.comp = this.ctx.createDynamicsCompressor();
        this.comp.threshold.value = -18;
        this.comp.ratio.value = 6;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.55;
        this.comp.connect(this.master).connect(this.ctx.destination);
        const n = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, n, n);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      } catch { this.ctx = null; return null; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  // not the same sound twice within `ms` (hovering fast over many rows)
  gate(name, ms) {
    const now = performance.now();
    if (now - (this.last[name] || 0) < ms) return false;
    this.last[name] = now;
    return true;
  }

  tone({ type = 'square', f0 = 1000, f1 = f0, dur = 0.05, vol = 0.08, at = 0, attack = 0.003, filter = 0 }) {
    const ctx = this.ac();
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = o.connect(g);
    if (filter) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = filter;
      out = out.connect(lp);
    }
    out.connect(this.comp);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise({ dur = 0.05, vol = 0.06, f0 = 3000, f1 = f0, q = 1.2, at = 0, type = 'bandpass' }) {
    const ctx = this.ac();
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = type;
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.comp);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // the menu's sounds
  hover() {
    if (!this.on || !this.gate('hover', 45)) return;
    this.tone({ type: 'square', f0: 2350, f1: 2650, dur: 0.028, vol: 0.022, filter: 5000 });
    this.noise({ dur: 0.018, vol: 0.018, f0: 7000, q: 0.8 });
  }
  click() {
    if (!this.on || !this.gate('interaction', 90)) return;
    this.tone({ type: 'square', f0: 1500, f1: 720, dur: 0.055, vol: 0.06, filter: 4200 });
    this.tone({ type: 'sine', f0: 2900, dur: 0.035, vol: 0.04, at: 0.025 });
  }
  select() {
    if (!this.on || !this.gate('interaction', 90)) return;
    this.tone({ type: 'square', f0: 1250, dur: 0.035, vol: 0.05, filter: 4000 });
    this.tone({ type: 'square', f0: 1870, dur: 0.05, vol: 0.05, at: 0.045, filter: 4000 });
  }
  toggle(on) {
    if (!this.on || !this.gate('interaction', 90)) return;
    if (on) {
      this.tone({ type: 'sine', f0: 520, f1: 1350, dur: 0.09, vol: 0.07 });
      this.tone({ type: 'square', f0: 1900, dur: 0.04, vol: 0.035, at: 0.07, filter: 5000 });
    } else {
      this.tone({ type: 'sine', f0: 1150, f1: 430, dur: 0.1, vol: 0.07 });
      this.noise({ dur: 0.03, vol: 0.03, f0: 2500, at: 0.06 });
    }
  }
  step(dir = 1) {
    if (!this.on || !this.gate('interaction', 90)) return;
    this.tone({ type: 'triangle', f0: dir > 0 ? 1600 : 1300, f1: dir > 0 ? 2100 : 950, dur: 0.045, vol: 0.06 });
    this.noise({ dur: 0.02, vol: 0.02, f0: 5000 });
  }
  tick() {
    if (!this.on || !this.gate('interaction', 70)) return;
    this.tone({ type: 'square', f0: 3100, dur: 0.012, vol: 0.03, filter: 6000 });
  }
  tab() {
    if (!this.on) return;
    this.noise({ dur: 0.14, vol: 0.07, f0: 4200, f1: 700, q: 2.5 });
    this.tone({ type: 'sawtooth', f0: 210, f1: 95, dur: 0.11, vol: 0.035, filter: 1400 });
    this.tone({ type: 'square', f0: 2100, dur: 0.035, vol: 0.04, at: 0.1, filter: 5000 });
  }
  windowTone(opening, volume) {
    if (!this.windowOn || volume <= 0) return;
    const key = opening ? 'window-open' : 'window-close';
    if (performance.now() - (this.last[key] ?? -Infinity) < 160) return;
    this.last[key] = performance.now();
    const [first, second] = opening ? [349.23, 440] : [392, 311.13];
    this.tone({type:'sine', f0:first, dur:.18, attack:.025, vol:.09*volume});
    this.tone({type:'sine', f0:second, at:.045, dur:.21, attack:.032, vol:.0624*volume});
  }

  open() {
    if (!this.windowOn || !this.gate('open', 500)) return;
    this.tone({ type: 'sawtooth', f0: 90, f1: 760, dur: .26, vol: .08, attack: .008, filter: 2600 });
    [0, .075, .15, .23].forEach(at => this.noise({ dur: .028, vol: .07, f0: 3200, f1: 900, q: 2, at }));
    this.tone({ type: 'square', f0: 1450, f1: 2200, dur: .045, vol: .045, at: .27, filter: 4500 });
    this.tone({ type: 'sine', f0: 1100, dur: .17, vol: .055, at: .32 });
  }
  close() {
    if (!this.windowOn || !this.gate('close', 400)) return;
    this.tone({ type: 'sawtooth', f0: 680, f1: 55, dur: .49, vol: .08, filter: 2200 });
    [0, .11, .26, .39].forEach((at, i) => this.noise({ dur: .035, vol: .08, f0: 4200 - i * 650, f1: 450, q: 2.5, at }));
    this.tone({ type: 'square', f0: 1800, f1: 180, dur: .065, vol: .045, at: .44, filter: 3600 });
  }
  glitch() {
    if (!this.on) return;
    const n = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) this.noise({ dur: rnd(0.008, 0.035), vol: rnd(0.015, 0.035), f0: rnd(800, 8000), q: rnd(2, 8), at: rnd(0, 0.2) });
    if (Math.random() < 0.5) this.tone({ type: 'square', f0: 58, dur: 0.07, vol: 0.02, at: rnd(0, 0.1), filter: 900 });
  }
  deny() {
    if (!this.on) return;
    this.tone({ type: 'square', f0: 240, dur: 0.06, vol: 0.05, filter: 1800 });
    this.tone({ type: 'square', f0: 180, dur: 0.08, vol: 0.05, at: 0.08, filter: 1800 });
  }
}

export const sfx = new Sfx();

// ---------------- decoding text ----------------

const GLYPHS = 'ABCDEFGHJKLMNPRSTUVXYZ0123456789#$%&@<>/\\[]{}=+*?ЖЯФЭЮБДЛИ';
const decoding = new WeakMap();
const isCapriTheme = () => document.documentElement.dataset.theme === 'capri';

// Its words come out of noise, left to right, a few glyphs flickering ahead of them.
export function decode(el, { dur = 420, delay = 0 } = {}) {
  if (!el || calm() || isCapriTheme()) return;
  const prev = decoding.get(el);
  const final = prev && el.textContent === prev.wrote ? prev.final : el.textContent;
  if (!final.trim()) return;
  if (prev) cancelAnimationFrame(prev.raf);
  const job = { raf: 0, wrote: null, final, last:-Infinity };
  decoding.set(el, job);
  const start = performance.now() + delay;
  const len = final.length;
  const frame = (now) => {
    // rewritten from outside meanwhile (her state changed): leave it be
    if (job.wrote !== null && el.textContent !== job.wrote) { decoding.delete(el); return; }
    const k = Math.max(0, (now - start) / dur);
    if (k >= 1) { el.textContent = final; decoding.delete(el); return; }
    if(now-job.last<1000/menuFps-1){job.raf=requestAnimationFrame(frame);return;}job.last=now;
    let out = '';
    for (let i = 0; i < len; i++) {
      const ch = final[i];
      const at = (i / len) * 0.75;
      if (ch === ' ' || k > at + 0.25) out += ch;
      else if (k > at) out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      else out += now < start ? ch.replace(/\S/, ' ') : (Math.random() < 0.3 ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : ' ');
    }
    el.textContent = out;
    job.wrote = out;
    job.raf = requestAnimationFrame(frame);
  };
  job.raf = requestAnimationFrame(frame);
}

// ---------------- rows rising in ----------------

const ROWS = 'section > h2, section > h3, .field, .switch, .radio, .row, .cp-range, .hint, .now, .sub, .grid2, .chatlog, .chatbar, textarea';

// The rows of `page` come in one after another: a flicker, a small slide, settling smoothly; its headings decode.
export function rise(page, { step = 26, max = 22 } = {}) {
  if (!page || calm() || isCapriTheme()) return;
  const rows = [...page.querySelectorAll(ROWS)].filter((r) => r.offsetParent !== null && !r.closest('.cp-rise-skip'));
  rows.forEach((r, i) => {
    r.classList.remove('cp-rise');
    r.style.setProperty('--i', String(Math.min(i, max)));
  });
  void page.offsetWidth;
  rows.forEach((r) => {
    r.classList.add('cp-rise');
    r.addEventListener('animationend', function done(e) { if (e.animationName === 'cp-rise') { r.classList.remove('cp-rise'); r.removeEventListener('animationend', done); } });
  });
  quantize();
  page.querySelectorAll('section > h2').forEach((h, i) => decode(h, { dur: 380, delay: i * step * 3 }));
}

// ---------------- the window ----------------

let frameEl = null;
let glitchTimer = 0;
// ("Glitches" left the settings: always on, they stop with Animations › Reduced)
export const glitches = { on: true, set(on) { this.on = on; schedule(); } };

// A burst of the screen failing: a few bands of it torn sideways and inverted, the colours split, a lag of a
// frame or two, and its crackle.
export function burst(power = 1) {
  if (!frameEl || calm() || isCapriTheme()) return;
  const layer = frameEl.querySelector('.cp-noise');
  const bands = [];
  const n = Math.round(rnd(2, 5) * power);
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i');
    const h = rnd(2, 26);
    b.style.top = `${rnd(0, 100)}%`;
    b.style.height = `${h}px`;
    b.style.setProperty('--dx', `${rnd(-30, 30).toFixed(0)}px`);
    b.className = pickOne(['inv', 'cy', 'rd', 'inv']);
    bands.push(b);
  }
  layer.replaceChildren(...bands);
  frameEl.classList.remove('cp-glitching');
  void frameEl.offsetWidth;
  frameEl.classList.add('cp-glitching');
  sfx.glitch();quantize();
  setTimeout(() => { frameEl.classList.remove('cp-glitching'); layer.replaceChildren(); }, 260);
}
const pickOne = (l) => l[Math.floor(Math.random() * l.length)];

function schedule() {
  clearTimeout(glitchTimer);
  if (!glitches.on || calm() || isCapriTheme() || document.hidden) return;
  glitchTimer = setTimeout(() => {
    if (!document.hidden && document.hasFocus() && !isCapriTheme()) burst(Math.random() < 0.2 ? 1.6 : 1);
    schedule();
  }, rnd(5000, 12000));
}

export function capriStrike(hostEl = frameEl) {
  if (!hostEl || calm()) return;
  const fx = document.createElement('div');
  fx.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:20;';
  const slash = document.createElement('i');
  slash.style.cssText = 'position:absolute;left:-10%;right:-10%;top:46%;height:3px;background:linear-gradient(90deg,transparent,#26FF7A,#F51657,transparent);box-shadow:0 0 18px #F51657;animation:capri-strike-slash 380ms cubic-bezier(.16,1,.3,1) forwards;';
  fx.append(slash);
  for (let i = 0; i < 6; i++) {
    const sh = document.createElement('i');
    const sx = ((i % 2 ? 1 : -1) * (18 + i * 9)) + 'px';
    const sy = ((i % 3 - 1) * (14 + i * 6)) + 'px';
    const sr = ((i - 2.5) * 28) + 'deg';
    sh.style.cssText = `position:absolute;left:${38 + i * 4}%;top:${42 + (i % 3) * 6}%;width:8px;height:4px;background:${i % 2 ? '#26FF7A' : '#F51657'};--sx:${sx};--sy:${sy};--sr:${sr};animation:capri-shard-pop 420ms cubic-bezier(.16,1,.3,1) forwards;`;
    fx.append(sh);
  }
  hostEl.append(fx);
  setTimeout(() => fx.remove(), 460);
}

// The window opening: it snaps open from a line across its middle (in jerks, then smoothly), a scan runs down, the
// rows rise in.
let closeTimer = null;
let closeFx = null;
let closeLayer = null;
let closeEnd = null;
export function boot(page,playSound=()=>sfx.open()) {
  clearTimeout(closeTimer); closeTimer = null;
  if (closeEnd && frameEl) frameEl.removeEventListener('animationend', closeEnd);
  closeEnd = null;
  if (closeLayer) { closeLayer.items = []; closeLayer = null; }
  closeFx?.remove(); closeFx = null;
  if (!frameEl) return;
  frameEl.classList.remove('cp-pre'); // (v102) folded away until now (mainframe.html / shut)
  playSound();
  if (calm()) return;
  if (isCapriTheme()) {
    capriStrike(frameEl);
    setTimeout(() => rise(page, { step: 22 }), 80);
    return;
  }
  frameEl.classList.remove('cp-boot', 'cp-closing');
  void frameEl.offsetWidth;
  frameEl.classList.add('cp-boot');quantize();
  setTimeout(() => frameEl.classList.remove('cp-boot'), 700);
  setTimeout(() => rise(page, { step: 22 }), 160);
  decode(frameEl.querySelector('.bar-top h1'), { dur: 520 });
}

// The window closing: it collapses to a line, then `done`.
export function shut(done,playSound=()=>sfx.close()) {
  if (closeTimer) return;
  playSound();
  if (!frameEl || calm()) { frameEl?.classList.add('cp-pre'); done(); return; }
  closeFx = document.createElement('div'); closeFx.className = 'cp-infection-exit'; closeFx.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  closeFx.append(canvas); frameEl.append(closeFx);
  const fx = new FxLayer(canvas);fx.maxFps=menuFps; closeLayer = fx;
  const w = frameEl.clientWidth, h = frameEl.clientHeight;
  fx.resize(w, h);
  // The very same flat crimson renderer used for Capri's teleport and possessed windows.
  const red = fx.possess(() => ({ x: 5, y: 5, w: w - 10, h: h - 10 }), { covers: () => [] });
  const strike = (delay, from, to) => setTimeout(() => {
    if (closeLayer !== fx) return;
    fx.bolt(from, to, { life: 230, forks: 3, width: 5 });
    fx.crackle(to, { life: 200, radius: 65, count: 3 });
  }, delay);
  strike(35, { x: 0, y: h * .23 }, { x: w * .72, y: h * .64 });
  strike(145, { x: w, y: h * .7 }, { x: w * .22, y: h * .32 });
  strike(285, { x: w * .44, y: 0 }, { x: w * .62, y: h });
  setTimeout(() => { if (closeLayer === fx) red.leave(); }, 270);
  frameEl.classList.remove('cp-boot');
  frameEl.classList.add('cp-closing');
  // (v102) it stays folded away after (cp-pre): shown again, it never flashes its last picture before opening
  let finished = false;
  const finish = () => {
    if (finished) return; finished = true;
    clearTimeout(closeTimer); closeTimer = null;
    if (closeEnd) frameEl.removeEventListener('animationend', closeEnd);
    closeEnd = null;
    frameEl.classList.add('cp-pre'); fx.items = []; closeLayer = null;
    closeFx?.remove(); closeFx = null;
    done(); frameEl.classList.remove('cp-closing');
  };
  closeEnd = event => { if (event.target === frameEl && ['cp-tv-close', 'cp-flat-close', 'cp-close'].includes(event.animationName)) finish(); };
  frameEl.addEventListener('animationend', closeEnd);
  quantize();
  closeTimer = setTimeout(finish, 700);
}

// ---------------- controls ----------------

// Every <select>, as the game's ◄ value ► with pips under it (when it has few choices): the arrows step through
// its choices, the value slides in from that side.
function enhanceSelect(sel) {
  let box = sel.parentElement;
  if (!box.classList.contains('cp-sel')) {
    box = document.createElement('div');
    box.className = 'cp-sel';
    sel.replaceWith(box);
    const arrow = (dir) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `cp-arr ${dir < 0 ? 'l' : 'r'}`;
      b.tabIndex = -1;
      b.setAttribute('aria-hidden', 'true');
      b.onclick = (e) => {
        e.stopPropagation();
        const n = sel.options.length;
        if (sel.disabled || n < 2) { sfx.deny(); return; }
        sel.selectedIndex = (sel.selectedIndex + dir + n) % n;
        slide(box, dir);
        sfx.step(dir);
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        pips(box, sel);
      };
      return b;
    };
    const p = document.createElement('div');
    p.className = 'cp-pips';
    p.setAttribute('aria-hidden', 'true');
    box.append(arrow(-1), sel, arrow(1), p);
    sel.addEventListener('change', () => pips(box, sel));
    sel.addEventListener('mousedown', () => sfx.click());
  }
  // its hidden/disabled state follows the select's
  box.classList.toggle('is-off', sel.disabled);
  box.style.display = sel.hidden ? 'none' : '';
  pips(box, sel);
}
function pips(box, sel) {
  const p = box.querySelector('.cp-pips');
  const n = sel.options.length;
  if (n < 2 || n > 8) { p.replaceChildren(); box.classList.remove('has-pips'); return; }
  box.classList.add('has-pips');
  if (p.children.length !== n) p.replaceChildren(...Array.from({ length: n }, () => document.createElement('i')));
  [...p.children].forEach((i, k) => i.classList.toggle('on', k === sel.selectedIndex));
}
function slide(box, dir) {
  if (calm()) return;
  box.style.setProperty('--sdir', String(dir));
  box.classList.remove('cp-slide');
  void box.offsetWidth;
  box.classList.add('cp-slide');quantize();
}

// Shared native-settings range. Keep the original input and its save handler intact.
function enhanceRange(input) {
  if(input.closest('.native-range'))return;
  const row=input.closest('.field,.switch,.row')||input.parentElement;
  const label=row.querySelector('span,b')?.textContent||input.dataset.key||'Значение';
  if(!input.getAttribute('aria-label'))input.setAttribute('aria-label',label);
  const box=document.createElement('div');box.className='native-range';
  input.replaceWith(box);
  const value=document.createElement('output');value.className='native-range-value';value.setAttribute('aria-hidden','true');
  const step=direction=>{const button=document.createElement('button');button.type='button';button.className='native-range-step';button.textContent=direction<0?'◁':'▷';button.setAttribute('aria-label',(direction<0?'Уменьшить: ':'Увеличить: ')+label);button.onclick=event=>{event.preventDefault();if(input.disabled)return;direction<0?input.stepDown():input.stepUp();input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};return button;};
  box.append(step(-1),input,value,step(1));
  input.addEventListener('input',()=>fillRange(input));
}
// the bar of a range: filled up to its value
function fillRange(r) {
  const min = Number(r.min || 0), max = Number(r.max || 100);
  const box=r.closest('.native-range');if(box){const source=r.closest('.field, fieldset')?.querySelector('output:not(.native-range-value)');box.querySelector('output').textContent=source?.textContent||r.value;box.classList.toggle('is-disabled',r.disabled);box.querySelectorAll('button').forEach(b=>b.disabled=r.disabled);}
  r.style.setProperty('--fill', `${((Number(r.value) - min) / (max - min || 1)) * 100}%`);
}

let picked = null; // a choice just clicked: it lights up when it comes back drawn anew

// After each drawing of the page: the selectors, the bars, the choice just picked.
export function enhance(root = document) {
  root.querySelectorAll('select').forEach(enhanceSelect);
  root.querySelectorAll('input[type=range]:not([data-native-skip])').forEach(input=>{if(document.body.classList.contains('native-settings'))enhanceRange(input);fillRange(input);});
  if (picked) {
    const list = picked.list.id ? document.getElementById(picked.list.id) : null;
    const row = list?.querySelectorAll('.radio')[picked.i];
    if (row) flick(row, 'cp-pick');
    picked = null;
  }
}

function flick(el, cls) {
  if (calm() || isCapriTheme()) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });quantize();
}

const HOVERABLE = '.field, .switch, .radio, button, .tabs button, .cp-sel, .filecard';

// Sounds and small flickers for the whole window, by delegation (its rows are drawn anew all the time).
export function install(frame) {
  frameEl = frame;
  if(document.body.classList.contains('native-settings')){let queued=false;new MutationObserver(records=>{if(queued||!records.some(record=>[...record.addedNodes].some(node=>node.nodeType===1&&(node.matches('input[type=range],select')||node.querySelector?.('input[type=range],select')))))return;queued=true;requestAnimationFrame(()=>{queued=false;enhance(frame);});}).observe(frame,{childList:true,subtree:true});}
  if (!frame.querySelector('.cp-noise')) {
    const noise = document.createElement('div');
    noise.className = 'cp-noise';
    noise.setAttribute('aria-hidden', 'true');
    const crt = document.createElement('div');
    crt.className = 'cp-crt';
    crt.setAttribute('aria-hidden', 'true');
    frame.append(noise, crt);
  }
  let over = null;
  frame.addEventListener('pointerover', (e) => {
    const t = e.target.closest(HOVERABLE);
    if (!t || t === over || !frame.contains(t)) return;
    over = t;
    if (t.matches(':disabled')) return;
    sfx.hover();
    if (t.matches('.field, .switch, .radio')) flick(t, 'cp-hit');
  });
  frame.addEventListener('pointerleave', () => { over = null; });
  frame.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('.cp-arr, .tabs, .switch, select, #file-search-open, #browser-open, #explorer-close, #browser-close, #close, #x')) return; // their own sounds
    const radio = t.closest('.radio');
    if (radio && !t.closest('button')) {
      if (radio.classList.contains('on')) return;
      sfx.select();
      const list = radio.parentElement;
      picked = { list, i: [...list.children].indexOf(radio) };
      return;
    }
    const b = t.closest('button');
    if (b && !b.disabled) {
      if (b.classList.contains('danger')) sfx.deny(); else sfx.click();
      flick(b, 'cp-press');
    }
  });
  frame.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('.switch input')) { sfx.toggle(t.checked); flick(t.closest('.switch'), 'cp-flip'); }
    else if (t.matches('select')) sfx.select();
    else if (t.matches('input[type=range]')&&!t.closest('.radio-frame')) sfx.select();
  });
  frame.addEventListener('input', (e) => {
    if (e.target.matches('input[type=range]')) { fillRange(e.target); if(!e.target.closest('.radio-frame'))sfx.tick(); }
  });
  frame.addEventListener('focusin', (e) => { if (e.target.matches('input[type=text], textarea')) sfx.hover(); });
  frame.addEventListener('keydown', (e) => {
    if (e.target.matches('input[type=text], textarea') && e.key.length === 1 && Math.random() < 0.5) sfx.tick();
  });
  document.addEventListener('visibilitychange', schedule);
  schedule();
}
