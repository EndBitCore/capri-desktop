import { FxLayer } from './fx.js';
import { Voice } from './voice.js';

const canvas = document.getElementById('red');
const fx = new FxLayer(canvas);
const resize = () => fx.resize(innerWidth, innerHeight);
resize();
window.addEventListener('resize', resize);
let started = false;
window.exitScreen.onStart(async ({ startAt, still, sound = 0 }) => {
  if (started) return;
  started = true;
  const wait = ms => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
  try {
    await wait(startAt - Date.now());
    // (v95) she wasn't on screen to make the sound (main.js): this red makes it, on one screen only
    if (sound > 0) { try { const v = new Voice(); v.configure({ volume: sound }); v.play('bolt'); v.play('possess'); } catch { /* silent then */ } }
    if (still) {
      canvas.style.background = '#ff1446';
      canvas.style.transition = 'opacity 300ms linear';
      await wait(1050);
      canvas.style.opacity = '0';
      await wait(320);
    } else {
      const red = fx.possess(() => ({ x: 0, y: 0, w: innerWidth, h: innerHeight }), { covers: () => [] });
      await wait(1050);
      red.leave();
      await wait(320);
    }
  } finally { window.exitScreen.done(); }
});
window.exitScreen.ready();
