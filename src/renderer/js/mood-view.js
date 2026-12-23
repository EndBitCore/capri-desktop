export const MOODS = {
  calm: ['Спокойствие', [38, 217, 199]], angry: ['Злость', [242, 38, 75]],
  joy: ['Радость', [247, 193, 35]], laugh: ['Веселье', [242, 125, 36]],
  tease: ['Игривость', [242, 50, 154]], curious: ['Любопытство', [74, 139, 255]],
  surprise: ['Удивление', [178, 242, 50]], excited: ['Азарт', [242, 85, 44]],
  shy: ['Смущение', [167, 107, 242]], sad: ['Грусть', [124, 146, 242]],
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export class MoodView {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.current = { calm: 1 }; this.target = { calm: 1 }; this.active = false; this.raf = 0; this.last = 0;
    this.motion = true; this.pointer = { x: 0, y: 0 }; this.phase = 0;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced.addEventListener('change', () => {
      if (this.reduced.matches) this.current = { ...this.target };
      this.setActive(this.active);
    });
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
    const mix = Object.entries(this.current).filter(([, weight]) => weight > .002)
      .map(([kind, weight], index) => ({ weight, color: MOODS[kind][1], phase: index * 2.4 + time * .6 }));
    const pointer = this.motion && !this.reduced.matches ? this.pointer : { x: 0, y: 0 };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / 36 - pointer.x * .08;
      const dy = (y - h / 2) / 16.5 - pointer.y * .08;
      const angle = Math.atan2(dy, dx);
      const distance = Math.hypot(dx, dy)
        + .12 * Math.sin(angle * 3 + time * 1.4)
        + .07 * Math.cos(angle * 5 - time * 1.9);
      const dither = (BAYER[(y & 3) * 4 + (x & 3)] + .5) / 16;
      const edge = 1 - Math.min(1, Math.max(0, (distance - .52) / .58));
      const offset = (y * w + x) * 4;
      if (edge > dither && mix.length) {
        let total = 0, r = 0, g = 0, b = 0;
        for (const { weight, color, phase } of mix) {
          const amount = weight * (.65 + .55 * Math.cos(angle - phase));
          total += amount;
          r += color[0] * amount; g += color[1] * amount; b += color[2] * amount;
        }
        const shade = distance > .72 ? .58 : distance > .50 ? .8 : distance < .24 ? 1.14 : 1;
        pixels[offset] = r / total * shade;
        pixels[offset + 1] = g / total * shade;
        pixels[offset + 2] = b / total * shade;
      } else {
        pixels[offset] = 7; pixels[offset + 1] = 10; pixels[offset + 2] = 15;
      }
      pixels[offset + 3] = 255;
    }
    this.ctx.putImageData(image, 0, 0);
  }
}
