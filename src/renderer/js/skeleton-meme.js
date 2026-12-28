import { CEL } from './cels.js';

const FRAME_WIDTH = 192;
const FRAME_HEIGHT = 216;
const RUN_MS = 1250;
const DANCE_EYES = [[525, 580], [529, 581], [545, 584], [572, 590], [574, 593],
  [549, 584], [518, 583], [507, 588], [484, 598], [481, 601], [503, 590]];
const STRIKE_EYES = [[458, 497], [447, 521], [477, 494], [435, 493], [437, 515],
  [405, 495], [405, 474], [405, 473], [405, 474], [405, 473], [405, 495],
  [405, 495], [405, 474], [405, 474], [405, 495], [405, 495], [405, 473],
  [423, 447], [405, 474], [405, 474], [405, 474]];

function eyeAnchor(capri, head) {
  if (capri.restFig) return head;
  const pose = capri.displayPose ?? capri.p;
  const name = capri.sprite.current ?? pose.cel;
  const match = /^(dance|strike)-(\d+)$/.exec(name);
  const frame = match && (match[1] === 'dance' ? DANCE_EYES[Number(match[2]) - 1] : STRIKE_EYES[Number(match[2])]);
  const cel = CEL[name];
  if (!cel) return head;
  const [left, top, width, height] = cel.rect;
  let x = frame ? left + frame[0] * width / cel.width : 124;
  let y = frame ? top + frame[1] * height / cel.height : cel.faceY - 1.5;
  y -= pose.danceHop ?? 0;
  const tilt = pose.head ?? 0;
  const dx = x - 122;
  const dy = y - 162;
  x = 122 + dx * Math.cos(tilt) - dy * Math.sin(tilt);
  y = 162 + dx * Math.sin(tilt) + dy * Math.cos(tilt);
  return capri.screenPoint(x, y);
}

function loadArt(file) {
  const image = new Image();
  image.src = new URL(`../../../assets/capri/meme/${file}`, import.meta.url).href;
  return image.decode().then(() => image);
}

export function skeletonMeme(canvas, capri) {
  const ctx = canvas.getContext('2d');
  let animation = 0;
  let generation = 0;
  let assets;

  return async (enabled) => {
    const request = ++generation;
    cancelAnimationFrame(animation);
    canvas.hidden = true;
    if (!enabled) {
      capri.memeEyes = false;
      return;
    }

    assets ??= Promise.all([loadArt('skeleton-run.webp'), loadArt('side-eyes.webp')])
      .catch(error => { assets = null; throw error; });
    const [runner, eyes] = await assets;
    if (request !== generation) return;
    canvas.hidden = false;
    const start = performance.now();
    let passedCapri = false;

    function draw(now) {
      if (request !== generation) return;
      const width = innerWidth;
      const height = innerHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const age = now - start;
      const head = capri.head();
      if (age < RUN_MS) {
        const h = Math.max(100, Math.min(196, height * .21));
        const w = h * FRAME_WIDTH / FRAME_HEIGHT;
        const x = -w + (width + w) * age / RUN_MS;
        if (x + w / 2 >= head.x) passedCapri = true;
        const y = Math.min(capri.floor, height) - h;
        const frame = Math.floor(age * .036) % 48;
        ctx.drawImage(runner, frame % 8 * FRAME_WIDTH, Math.floor(frame / 8) * FRAME_HEIGHT,
          FRAME_WIDTH, FRAME_HEIGHT, x, y, w, h);
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#171321';
        ctx.lineWidth = 3;
        ctx.fillStyle = '#fff';
        ctx.strokeText('Shutterstock', x + w / 2, y + h * .75);
        ctx.fillText('Shutterstock', x + w / 2, y + h * .75);
      } else {
        passedCapri = true;
      }
      if (passedCapri) capri.memeEyes = true;
      if (passedCapri && !capri.hidden && !capri.root.hidden && (capri.displayPose?.alpha ?? capri.p.alpha) > .5) {
        // Match the visor's eye spacing and keep both pupils level.
        const w = 30 * capri.scale;
        const h = 15 * capri.scale;
        ctx.save();
        const anchor = eyeAnchor(capri, head);
        ctx.translate(anchor.x, anchor.y);
        ctx.scale(-1, 1); // The source looks left. The runner exits to screen right.
        ctx.drawImage(eyes, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
      animation = requestAnimationFrame(draw);
    }

    animation = requestAnimationFrame(draw);
  };
}
