// Her Mainframe as Cyberpunk 2077's settings, the living part: the sounds of the menu (made here, with Web Audio:
// no files), its glitches (the screen lagging and tearing now and then), headings decoding out of noise, rows
// rising in one after another, the ◄ value ► selectors with their pips, the bars filling, and the open/close.

import { interfaceAudio, typingFeedback } from './sound-palette.mjs';
import { FxLayer } from './fx.js';
import { fpsValue } from './frame-rate.mjs';
import { enhanceDropdown, refreshOpenDropdown } from './dropdown.mjs';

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
  const next = calm() ? 'reduced' : 'full';
  if (document.documentElement.dataset.motion !== next) document.documentElement.dataset.motion = next;
  schedule();
}
systemMotion.addEventListener?.('change', () => setMotion(motion));

// The character's frame rate controls particle effects, not interactive transitions.
let menuFps = 60;
const actionLayers=new Set();
function quantize() {
  if (isCapriTheme()) return;
  for (const animation of document.getAnimations()) {
    if(animation.id==='capri-window-expand')continue;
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
  }
  set(on) { this.on = Boolean(on); store.set('mf-sfx', this.on); if (on) this.select(); }
  setWindow(on) { this.windowOn = Boolean(on); store.set('mf-window-sfx', this.windowOn); }
  configure(settings) { interfaceAudio.configure(settings); }
  hover() { if (this.on) interfaceAudio.play('hover'); }
  click() { if (this.on) interfaceAudio.play('click'); }
  select() { if (this.on) interfaceAudio.play('select'); }
  toggle(on) { if (this.on) interfaceAudio.play(on ? 'toggle-on' : 'toggle-off'); }
  step(dir = 1) { if (this.on) interfaceAudio.play(dir > 0 ? 'toggle-on' : 'toggle-off'); }
  tick() { if (this.on) interfaceAudio.play('tick'); }
  timerStep() { if (this.on) interfaceAudio.play('timer-step'); }
  tab() { if (this.on) interfaceAudio.play('tab'); }
  windowTone(opening, volume) { if (this.windowOn && volume > 0) interfaceAudio.play(opening ? 'open' : 'close', { power: volume }); }
  open() { if (this.windowOn) interfaceAudio.play('open'); }
  close() { if (this.windowOn) interfaceAudio.play('close'); }
  glitch() { /* Visual idle glitches stay quiet; they do not represent a user action. */ }
  deny() { if (this.on) interfaceAudio.play('error'); }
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

// Shared native-settings range. Keep the original input and its save handler intact.
function enhanceRange(input) {
  if(input.closest('.native-range'))return;
  const row=input.closest('.field,.switch,.row')||input.parentElement;
  const label=row.querySelector('span,b')?.textContent||input.dataset.key||'Значение';
  if(!input.getAttribute('aria-label'))input.setAttribute('aria-label',label);
  const box=document.createElement('div');box.className='native-range';
  input.replaceWith(box);
  const value=document.createElement('output');value.className='native-range-value';value.setAttribute('aria-hidden','true');
  box.append(input,value);
  const level = box.parentElement.querySelector(':scope > #gate-level');
  if (level) {
    const overlay = document.createElement('div');
    overlay.className = 'native-range-level';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.append(level);
    box.append(overlay);
  }
  input.addEventListener('input',()=>fillRange(input));
}
// the bar of a range: filled up to its value
function fillRange(r) {
  const min = Number(r.min || 0), max = Number(r.max || 100);
  const box=r.closest('.native-range');if(box){const source=r.closest('.field, fieldset')?.querySelector('output:not(.native-range-value)');box.querySelector('output').textContent=source?.textContent||r.value;box.classList.toggle('is-disabled',r.disabled);box.querySelectorAll('button').forEach(b=>b.disabled=r.disabled);}
  r.style.setProperty('--fill', `${((Number(r.value) - min) / (max - min || 1)) * 100}%`);
  if (box) box.style.setProperty('--fill', r.style.getPropertyValue('--fill'));
}

let picked = null; // a choice just clicked: it lights up when it comes back drawn anew

// After each drawing of the page: the selectors, the bars, the choice just picked.
export function enhance(root = document) {
  root.querySelectorAll('select').forEach(select => enhanceDropdown(select, sfx));
  root.querySelectorAll('input[type=range]:not([data-native-skip])').forEach(input=>{if(document.body.classList.contains('native-settings'))enhanceRange(input);fillRange(input);});
  refreshOpenDropdown();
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
  if (document.body.classList.contains('native-settings')) {
    const selector = 'select:not(.capri-select-source), input[type=range]:not([data-native-skip],.native-range input)';
    new MutationObserver(records => {
      const added = new Set();
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches(selector)) added.add(node);
        node.querySelectorAll(selector).forEach(control => added.add(control));
      }
      for (const control of added) {
        if (!frame.contains(control)) continue;
        if (control.matches('select')) enhanceDropdown(control, sfx);
        else { enhanceRange(control); fillRange(control); }
      }
    }).observe(frame, { childList: true, subtree: true });
  }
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
    if (t.closest('.timer-dial-step, .cp-arr, .tabs, .switch, select, #file-search-open, #browser-open, #explorer-close, #browser-close, #close, #x')) return; // their own sounds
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
  typingFeedback(frame, () => sfx.on);
  document.addEventListener('visibilitychange', schedule);
  schedule();
}
