import { STRETCH_REST } from './rest-poses.js';
import { matchKOPalette } from './sprite-style.js';

async function ledgeImage(name) {
  const image = new Image();
  image.src = new URL('../../../assets/capri/ledge/' + name, import.meta.url).href;
  await image.decode();
  return image;
}

export async function loadRestArt() {
  const [ko, faces, yawn, long, knees, sheet] = await Promise.all(STRETCH_REST.files.map(ledgeImage));
  const graded = image => {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    matchKOPalette(ctx);
    return canvas;
  };
  const art = {ko:graded(ko), faces:graded(faces), yawn:graded(yawn),
    long:graded(long), knees:graded(knees)};
  // Assemble complete cels once. Register the whole visor by its corners;
  // no rectangular cutout, seam or second eye is drawn during playback.
  const closed = (base, draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = base.width;
    canvas.height = base.height;
    const c = canvas.getContext('2d');
    c.drawImage(base, 0, 0);
    c.save();
    draw(c);
    c.restore();
    return canvas;
  };
  art.koClosed = closed(art.ko, c => {
    c.translate(946,477);
    c.clip(new Path2D('M4 13 L22 2 L54 10 L96 64 L51 84 L13 41 Z'));
    c.drawImage(art.faces,0,168,100,84,0,0,100,84);
  });
  for (const [name, dx, dy, scale] of [['long',26,5,1], ['knees',38,-15,.96]]) {
    art[name+'Closed'] = closed(art[name], c => {
      c.translate(407 + dx, 374 + dy);
      c.scale(scale,scale);
      c.translate(-407,-374);
      c.clip(new Path2D('M373 400 L407 369 L451 398 L420 436 Z'));
      c.drawImage(art.yawn,0,0);
    });
  }
  art.stretch = sheet;
  return art;
}

function joint(ctx, image, clip, x, y, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.translate(-x, -y);
  ctx.clip(clip);
  ctx.drawImage(image, 0, 0);
  ctx.restore();
}

// Keep the new silhouette in every expression. The three 100x84 tiles
// contain only the original bite, open mouth and closed eyes.
export function drawKO(ctx, art, tick, blink, mouth) {
  const ko = blink ? art.koClosed : art.ko, faces = art.faces;
  ctx.save();
  ctx.translate(1530, 18);
  ctx.scale(-1, 1);
  const shin = new Path2D('M170 160 H620 V440 L538 515 L475 581 L404 510 L170 509 Z');
  const body = new Path2D();
  body.rect(0, 0, ko.width, ko.height);
  body.addPath(shin);
  ctx.save();
  ctx.clip(body, 'evenodd');
  ctx.drawImage(ko, 0, 0);
  ctx.restore();
  const swing = tick * Math.PI / 26;
  // Leave a few source pixels of overlap at the knee at either extreme.
  shin.addPath(new Path2D('M405 506 L475 567 L530 507 L542 516 L475 589 Z'));
  joint(ctx, ko, shin, 469, 569, .056 * Math.sin(swing) + .008 * Math.sin(2 * swing));

  ctx.translate(946, 477);
  if (mouth) {
    ctx.clip(new Path2D('M4 35 L10 35 L41 80 L25 79 L4 65 Z'));
    ctx.drawImage(faces, 0, mouth === 1 ? 84 : 0, 100, 84, 0, 0, 100, 84);
  }
  ctx.restore();
}

// Anchor just before the first lightning shard. Shearing keeps the entire
// join fixed while the heels and both trails follow the same motion.
const LEG_START = 902;
function swingLegs(ctx, image, slope) {
  const width = image.width - LEG_START;
  ctx.save();
  ctx.translate(LEG_START, 0);
  ctx.transform(1, slope, 0, 1, 0, 0);
  ctx.drawImage(image, LEG_START, 0, width, image.height, 0, 0, width, image.height);
  ctx.restore();
}

export function drawReach(ctx, art, lift) {
  const {w,h} = STRETCH_REST;
  ctx.drawImage(art.stretch, (lift - 1) * w, 0, w, h, 0, 0, w, h);
}

export function drawReclined(ctx, art, pose, tick, blink, mouth) {
  const bent = pose === 'knees';
  const image = art[blink ? pose+'Closed' : pose];
  ctx.save();
  ctx.translate(bent ? 28 : 39, bent ? 12 : -18);
  ctx.scale(1.15, 1.15);
  ctx.drawImage(image, 0, 0, LEG_START + 1, image.height, 0, 0, LEG_START + 1, image.height);
  swingLegs(ctx, image, Math.sin(tick * Math.PI / 26) * (bent ? .012 : .026));
  if (mouth) {
    ctx.translate(bent ? 33 : 25, bent ? -17 : 5);
    ctx.fillStyle = '#0c0018';
    ctx.fillRect(435, 410, 33, 22);
    ctx.fillStyle = '#fff9fb';
    ctx.fill(new Path2D(mouth === 1
      ? 'M437 426 L447 419 L451 421 L456 412 L466 413 L455 430 L445 427 Z'
      : 'M437 427 L446 422 L452 424 L456 414 L465 413 L458 417 L454 428 L446 425 L438 429 Z'));
  }
  ctx.restore();
}
