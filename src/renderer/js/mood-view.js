export const MOODS = {
  calm: ['Спокойствие', [56, 205, 199]], angry: ['Злость', [245, 32, 65]],
  joy: ['Радость', [255, 198, 43]], laugh: ['Веселье', [255, 141, 49]],
  tease: ['Игривость', [230, 62, 168]], curious: ['Любопытство', [109, 157, 255]],
  surprise: ['Удивление', [202, 238, 84]], excited: ['Азарт', [255, 95, 41]],
  shy: ['Смущение', [185, 107, 232]], sad: ['Грусть', [73, 82, 209]],
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export class MoodView {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.current = { calm: 1 }; this.target = { calm: 1 }; this.active = false; this.raf = 0; this.last = 0;
    this.motion = true; this.pointer = { x: 0, y: 0 }; this.phase = 0;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    canvas.onpointermove = event => { const r = canvas.getBoundingClientRect(); this.pointer = { x: (event.clientX - r.left) / r.width - .5, y: (event.clientY - r.top) / r.height - .5 }; };
    canvas.onpointerleave = () => { this.pointer = { x: 0, y: 0 }; };
  }
  update(state) {
    this.target = Object.fromEntries((state?.mix || [{ kind: 'calm', weight: 1 }]).filter(m => MOODS[m.kind]).map(m => [m.kind, m.weight]));
    if (!this.motion || this.reduced.matches) { this.current = { ...this.target }; this.draw(); }
  }
  setActive(on) { this.active = on; cancelAnimationFrame(this.raf); if (on) { this.draw(); this.tick(); } }
  setMotion(on) { this.motion = on; this.setActive(this.active); }
  tick() {
    if (!this.active || !this.motion || this.reduced.matches) return;
    this.raf = requestAnimationFrame(now => {
      if (now - this.last >= 1000 / 12) {
        const dt = Math.min(.15, (now - (this.last || now)) / 1000); this.last = now; this.phase += dt;
        for (const kind of Object.keys(MOODS)) this.current[kind] = (this.current[kind] || 0) + ((this.target[kind] || 0) - (this.current[kind] || 0)) * .07;
        this.draw();
      }
      this.tick();
    });
  }
  draw() {
    const { width: w, height: h } = this.canvas, time = this.phase;
    const image = this.ctx.createImageData(w, h), pixels = image.data;
    const mix = Object.entries(this.current).filter(([, weight]) => weight > .002).map(([kind, weight]) => {
      const index = Object.keys(MOODS).indexOf(kind);
      return { weight, color: MOODS[kind][1], cx: Math.sin(time * .43 + index * 2.3) * .35, cy: Math.cos(time * .39 + index * 1.7) * .22 };
    });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = (x / w - .5) * 2.7 - this.pointer.x * .1, py = (y / h - .5) * 2.1 - this.pointer.y * .1;
      let field = 0, mass = 0, r = 0, g = 0, b = 0;
      mix.forEach(({ weight, color, cx, cy }) => {
        const dx = px - cx, dy = py - cy;
        const body = Math.exp(-(dx * dx * 2.8 + dy * dy * 2.1));
        const ripple = .82 + Math.sin(px * 8 + time * .8 + Math.sin(py * 7 - time * .6)) * .16;
        const value = body * ripple * weight;
        r += color[0] * value; g += color[1] * value; b += color[2] * value;
        mass += value; field += value * 2.9;
      });
      const dither = BAYER[(y % 4) * 4 + x % 4] / 16;
      const ink = Math.max(0, Math.min(1, (field - .19) * 2.2));
      const lit = ink > dither * .8;
      const brightness = .55 + Math.min(1, field) * .4;
      const offset = (y * w + x) * 4;
      pixels[offset] = lit ? Math.round(r / Math.max(.001, mass) * brightness / 16) * 16 : 7;
      pixels[offset + 1] = lit ? Math.round(g / Math.max(.001, mass) * brightness / 16) * 16 : 15;
      pixels[offset + 2] = lit ? Math.round(b / Math.max(.001, mass) * brightness / 16) * 16 : 24;
      pixels[offset + 3] = 255;
    }
    this.ctx.putImageData(image, 0, 0);
  }
}
