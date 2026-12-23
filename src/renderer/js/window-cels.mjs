const sequences = {};

let contacts;
export async function loadWindowProcessor() {
  const response = await fetch(new URL('../../main/windows.wasm', import.meta.url));
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
  contacts = contactScanner(instance.exports);
}

// Keep one view over the Rust scratch buffer. No IPC during a drag.
export function contactScanner(core) {
  const limit = core.window_limit();
  const rows = new Float64Array(core.memory.buffer, core.window_buffer(), limit * 5);
  return (wins, from, to, visit) => {
    if (wins.length > limit) return scanFallback(wins, from, to, visit);
    for (let i=0; i<wins.length; i++) {
      const {x,y,w,h} = wins[i], offset = i*5;
      rows[offset]=x;
      rows[offset+1]=y;
      rows[offset+2]=w;
      rows[offset+3]=h;
    }
    core.bolt_contacts(wins.length, from.x, from.y, to.x, to.y);
    for (let i=0; i<wins.length; i++) {
      const mask = rows[i*5+4];
      if (mask & 1) visit(wins[i], 'entry');
      if (mask & 2) visit(wins[i], 'exit');
    }
  };
}

function scanFallback(wins, from, to, visit) {
  for (let i=0; i<wins.length; i++) {
    const win=wins[i];
    for (const hit of crossings(win,from,to)) {
      const x=win.x+hit.u*win.w, y=win.y+hit.v*win.h;
      if (!wins.some((c,j)=>j<i && x>=c.x && x<=c.x+c.w && y>=c.y && y<=c.y+c.h)) {
        visit(win,hit.kind);
      }
    }
  }
}

export function scanContacts(wins, from, to, visit) {
  (contacts ?? scanFallback)(wins, from, to, visit);
}

const counts={open: 4, hit: 5, window_glitch: 6};
let idle;
export function loadWindowCels(names=Object.keys(counts)) {
  clearTimeout(idle);
  idle=setTimeout(()=>{ for(const name of Object.keys(sequences)) delete sequences[name]; },30000);
  idle.unref?.();
  for (const name of names) {
    if (!counts[name] || sequences[name]) continue;
    const count=counts[name];
    sequences[name] = Array.from({length: count}, (_, i) => {
      const image = new Image();
      image.src = new URL(`../../../assets/capri/window-fx/${name}-${i + 1}.png`, import.meta.url).href;
      return image;
    });
  }
  return sequences;
}

// Intersect the actual path, including a complete traversal between two pointer events.
export function crossings(r, a, b) {
  let start = -Infinity, end = Infinity, entry, exit;
  for (const [axis, size, low, high] of [['x','w',0,Math.PI], ['y','h',Math.PI/2,-Math.PI/2]]) {
    const delta = b[axis] - a[axis], offset = r[axis] - a[axis];
    if (!delta) {
      if (offset >= 0 || offset + r[size] <= 0) return [];
      continue;
    }
    const p = offset / delta, q = (offset + r[size]) / delta;
    if (Math.min(p,q) > start) { start = Math.min(p,q); entry = delta > 0 ? low : high; }
    if (Math.max(p,q) < end) { end = Math.max(p,q); exit = delta > 0 ? high : low; }
  }
  if (end <= start) return [];
  return [[start,entry,'entry'], [end,exit,'exit']]
    .filter(([t]) => t > 0 && t <= 1)
    .map(([t,angle,kind]) => ({kind, angle,
      u: (a.x + (b.x-a.x)*t - r.x)/r.w, v: (a.y + (b.y-a.y)*t - r.y)/r.h}));
}

export function drawWindowCel(ctx, it, t) {
  const r = it.rect();
  if (!r) { it.life = 0; return; }
  const {x,y,w,h} = r;
  const frame = Math.floor(Math.max(0,t) * it.frames);
  const draw = (name, i, ...bounds) => {
    const image = sequences[name]?.[i];
    if (image?.naturalWidth) ctx.drawImage(image, ...bounds);
  };
  const covers = it.covers();
  for (const c of covers) {
    if (c.x <= x && c.y <= y && c.x+c.w >= x+w && c.y+c.h >= y+h) return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x,y,w,h);
  ctx.clip();
  for (const c of covers) {
    if (c.x >= x+w || c.y >= y+h || c.x+c.w <= x || c.y+c.h <= y) continue;
    ctx.beginPath();
    ctx.rect(x,y,w,h);
    ctx.rect(c.x,c.y,c.w,c.h);
    ctx.clip('evenodd');
  }
  ctx.globalAlpha *= Math.min(1, Math.max(0, (1-t)*4));
  if (it.type === 'windowOpen' || it.type === 'windowClose') {
    // Native windows provide a visible rectangle and occluders, not a DOM surface.
    ctx.globalAlpha *= it.type === 'windowOpen' ? .9*(1-t)**2 : .8*Math.sin(Math.PI*t);
    ctx.fillStyle = '#ff2850';
    ctx.fillRect(x,y,w,h);
  } else if (it.type === 'jolt') {
    ctx.globalAlpha *= .65 + .35 * it.power;
    draw('hit', frame, x,y,w,h);
  } else if (it.background) {
    ctx.globalAlpha *= .7;
    if (it.type === 'miniInterference') {
      // Reuse each held cel while the bolt continues at the display frame rate.
      // Bound the intermediate texture even for large or high-DPI windows.
      const images = [sequences.open?.[[1,2,3,2,1,0][frame]], sequences.window_glitch?.[frame]];
      const ready = images.map(image => Boolean(image?.naturalWidth));
      const scale = Math.min(1, 960 / w, 540 / h);
      const width = Math.max(1, Math.ceil(w * scale)), height = Math.max(1, Math.ceil(h * scale));
      const surface = it.surface ||= document.createElement('canvas');
      if (surface.width !== width || surface.height !== height || it.surfaceFrame !== frame ||
          ready.some((value, i) => value !== it.surfaceReady?.[i])) {
        surface.width = width;
        surface.height = height;
        const paint = surface.getContext('2d');
        images.forEach((image, i) => { if (ready[i]) paint.drawImage(image, 0, 0, width, height); });
        it.surfaceFrame = frame;
        it.surfaceReady = ready;
      }
      ctx.drawImage(surface, x,y,w,h);
    } else {
      draw('open', [1,2,3,2,1,0][frame], x,y,w,h);
      draw('window_glitch', frame, x,y,w,h);
    }
  }
  ctx.restore();
}
