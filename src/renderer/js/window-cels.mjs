const sequences = {};

const counts={open: 4, hit: 5, entry: 6, exit: 6, window_glitch: 6};
let idle;
export function loadWindowCels(names=Object.keys(counts)) {
  clearTimeout(idle);
  idle=setTimeout(()=>{ for(const name of Object.keys(sequences)) delete sequences[name]; },30000);
  idle.unref?.();
  for (const name of names) {
    if (sequences[name]) continue;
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
  ctx.save();
  ctx.beginPath();
  ctx.rect(x,y,w,h);
  ctx.clip();
  for (const c of it.covers()) {
    ctx.beginPath();
    ctx.rect(x,y,w,h);
    ctx.rect(c.x,c.y,c.w,c.h);
    ctx.clip('evenodd');
  }
  ctx.globalAlpha *= Math.min(1, Math.max(0, (1-t)*4));
  if (it.type === 'windowOpen') {
    const reveal=Math.min(1,Math.max(0,(t-.36)/.64));
    ctx.beginPath();
    ctx.rect(x,y,w,h*(1-reveal*reveal));
    ctx.clip();
    ctx.globalAlpha *= 1-reveal;
    ctx.fillStyle='#100719';
    ctx.fillRect(x,y,w,h);
    draw('open', [2,3,2,1,2,1,0][frame], x,y,w,h);
  } else if (it.type === 'windowClose') {
    // The real surface is already gone. Collapse just its red afterimage.
    const height=h*(1-t)*(1-t);
    ctx.globalAlpha *= .7*(1-t);
    draw('open', [2,3,2,1,0][frame], x, y+(h-height)/2, w, height);
    draw('hit',frame,x,y+(h-height)/2,w,height);
  } else if (it.type === 'jolt') {
    ctx.globalAlpha *= .65 + .35 * it.power;
    draw('hit', frame, x,y,w,h);
  } else {
    const {angle,kind,u,v} = it.contact;
    const span = Math.min(480, Math.abs(Math.sin(angle)) > .5 ? w : h);
    if (it.background) {
      ctx.save();
      ctx.globalAlpha *= .7;
      draw('open', [1,2,3,2,1,0][frame], x,y,w,h);
      draw('window_glitch', frame, x,y,w,h);
      ctx.restore();
    }
    ctx.translate(x+w*u,y+h*v);
    ctx.rotate(angle);
    // Both strips point into the window. Exit artwork is anchored on its right.
    if (kind === 'exit') ctx.scale(-1,1);
    const width = span * 512/720;
    draw(kind, frame, kind === 'exit' ? -width : 0,-span/2,width,span);
  }
  ctx.restore();
}
