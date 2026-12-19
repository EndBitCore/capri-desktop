import { STRETCH_REST } from './rest-poses.js';
import { matchKOPalette } from './sprite-style.js';

async function ledgeImage(name) {
  const image = new Image();
  image.src = new URL('../../../assets/capri/ledge/' + name, import.meta.url).href;
  await image.decode();
  return image;
}

export async function loadRestArt() {
  const [ko, faces, reach, yawn, long, knees] = await Promise.all(STRETCH_REST.files.map(ledgeImage));
  const graded = image => {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    matchKOPalette(ctx);
    return canvas;
  };
  return { ko, faces: graded(faces), reach: graded(reach), yawn: graded(yawn), long: graded(long), knees: graded(knees) };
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
export function drawKO(ctx, { ko, faces }, tick, blink, mouth) {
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
  if (blink) {
    ctx.save();
    ctx.clip(new Path2D('M11 17 L20 7 L32 8 L48 19 L32 35 L31 38 L60 38 L79 66 L69 75 L51 79 L33 52 Z'));
    ctx.drawImage(faces, 0, 168, 100, 84, 0, 0, 100, 84);
    ctx.restore();
  }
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

export function drawReach(ctx, art, tick, lift) {
  const closed = lift > 1;
  const image = closed ? art.yawn : art.reach;
  ctx.save();
  ctx.translate(44, 0);
  ctx.scale(1.15, 1.15);
  // The artist's closed-eye cel is displaced (-4, +14) from the open one.
  if (closed) ctx.translate(4, -14);
  const hand = new Path2D('M220 0 H462 V174 L395 192 L373 140 L220 142 Z');
  const wrist = new Path2D('M0 546 L214 514 L224 550 L118 650 L0 650 Z');
  const body = new Path2D();
  body.rect(0, 0, LEG_START + 1, image.height);
  if (lift < 3) { body.addPath(wrist); body.addPath(hand); }
  ctx.save();
  ctx.clip(body, 'evenodd');
  ctx.drawImage(image, 0, 0);
  ctx.restore();
  swingLegs(ctx, image, .029 * Math.sin(tick * Math.PI / 23));
  if (lift < 3) {
    joint(ctx, image, wrist, 215, 535, lift === 1 ? .46 : .23);
    joint(ctx, image, hand, 404, 175, lift === 1 ? .33 : .16);
  }
  if (closed) {
    // Two drawings of the same lightning-shaped lip, opening along the wave.
    ctx.fillStyle = '#0c0018';
    ctx.fillRect(436, 410, 31, 21);
    ctx.fillStyle = '#fff9fb';
    ctx.fill(new Path2D(lift === 2
      ? 'M437 427 L446 422 L452 424 L456 414 L465 413 L464 415 L458 417 L454 428 L446 425 L438 429 Z'
      : 'M437 426 L444 420 L450 421 L454 412 L465 413 L460 416 L454 429 L445 425 L438 429 Z'));
  }
  ctx.restore();
}

// Align hips to the ledge and register the artist's closed eye to each visor.
export function drawReclined(ctx, art, pose, tick, blink, mouth) {
  const bent = pose === 'knees';
  const image = art[pose];
  ctx.save();
  ctx.translate(bent ? 28 : 39, bent ? 12 : -18);
  ctx.scale(1.15, 1.15);
  ctx.drawImage(image, 0, 0, LEG_START + 1, image.height, 0, 0, LEG_START + 1, image.height);
  swingLegs(ctx, image, Math.sin(tick * Math.PI / 26) * (bent ? .012 : .026));
  if (blink) {
    ctx.drawImage(art.yawn, 389, 393, 38, 27, bent ? 427 : 417, bent ? 377 : 397, 38, 27);
  }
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
