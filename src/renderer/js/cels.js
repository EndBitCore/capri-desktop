export const DEFAULT_SCALE = .8;

/** A cel is positioned by landmarks, never by the pixel size of the canvas.
 * The face strip in each WebP is packed by tools/build-sprite.py. */
function cel(width, height, x, y, scale = 418 / 1438, faceY = 144, unit = 1) {
  return {
    rect: [124 - x * scale, faceY - y * scale, width * scale, height * scale],
    face: [x - 72 * unit, y - 52 * unit, 144 * unit, 120 * unit],
    width, height, faceY,
  };
}

// The two flight drawings already include the face. Register them at
// the visor so the change of expression doesn't move the rotation axis.
const spinScale = 418 / 1248;
const hands = cel(692, 1438, 360, 494, 274 / (1434 - 494));
// The extra transparent margins accommodate the lean and the raised hair.
const danceScale = hands.rect[3] / hands.height;
const danceCel = {
  folder: 'dances',
  width: 1100, height: 1502, fixed: true, faceY: hands.faceY,
  rect: [120 - 550 * danceScale, hands.rect[1] - 64 * danceScale, 1100 * danceScale, 1502 * danceScale],
};
const strikeKey = { ...danceCel, width: 952, height: 1300 };
// The supplied breakdowns have the same registration at a smaller source size.
// Scale them uniformly at draw time and keep their original texture resolution.
const strikeBreakdown = {
  ...strikeKey, width: 864, height: 1179,
  rect: [danceCel.rect[0], danceCel.rect[1], danceCel.rect[2], danceCel.rect[2] * 1179 / 864],
};
// Vertical translation in key-cel pixels to match the supporting boot to strike-1.
const strikeFootOffsets = [-4, 0, 2, -13, -12, 1, 1, 1, 2, 1, 1, 1, 2, 2, 2, 2, 1, -3, 1, 2, 1];
const strikeCels = strikeFootOffsets.map((footOffset, index) => {
  const art = index < 5 ? strikeKey : strikeBreakdown;
  const [x, y, w, h] = art.rect;
  return [`strike-${index}`, {
    ...art,
    rect: [x, y + footOffset * strikeKey.rect[3] / strikeKey.height, w, h],
  }];
});

// Full-resolution atlas: horizontal origin, crop interval, vertical origin.
// Keep the pink toe planted at row 1509 (1504 in the raised drawing).
export const STRETCH_FRAMES = [
  [0, 0, 860, 0], [878, 860, 1840, 0], [1776, 1840, 2688, -5],
];
const stretchScale = 418 / 1510;
export const CEL = {
  'stretch-standing': {
    width: 2688, height: 1512, faceY: 144, fixed: true,
    rect: [124 - 476 * stretchScale, 0, 2688 * stretchScale, 1512 * stretchScale],
  },
  ...Object.fromEntries(strikeCels),
  'dance-01': danceCel,
  'dance-02': danceCel,
  'dance-03': danceCel,
  'dance-04': danceCel,
  'dance-05': danceCel,
  'dance-06': danceCel,
  'dance-07': danceCel,
  'dance-08': danceCel,
  'dance-09': danceCel,
  'dance-10': danceCel,
  'dance-11': danceCel,
  spin: {
    width: 832, height: 1248, fixed: true, faceY: 144,
    rect: [124 - 433 * spinScale, 144 - 431 * spinScale, 832 * spinScale, 418],
  },
  carry: cel(832, 1248, 416, 434, 274 / (1221 - 434), 144),
  stand: cel(878, 1438, 450, 496),
  hands,
  think: cel(878, 1438, 350, 491),
  wave1: cel(692, 1438, 350, 496),
  wave2: cel(692, 1438, 348, 496),
  nice: cel(672, 1438, 348, 496),
  relaxed: cel(832, 1248, 436, 431, 274 / (1245 - 431)),
  fold: cel(692, 1438, 357, 487, 274 / (1408 - 487)),
  // The palms are on row 795. Anchor them to the window at sprite y=232.
  seat: cel(832, 1248, 427, 471, .321, 232 - (795 - 471) * .321),
  edge: cel(1024, 1024, 748, 522, .302, 144, 2),
  top: cel(1024, 1024, 507, 741, .195, 144, 2),
  afk: { width: 692, height: 1438, rect: [124 - 346 * 418 / 1346, -10 * 418 / 1346, 692 * 418 / 1346, 1438 * 418 / 1346] },
};

// Fingertips of the non-rigged drawings, in logical sprite coordinates.
export const HANDS = {
  seat: [[72, 232], [171, 232]],
  hands: [[104, 215], [116, 218]],
  think: [[121, 160], [95, 200]],
  wave1: [[35, 125], [136, 218]],
  wave2: [[53, 96], [136, 218]],
  nice: [[62, 143], [136, 218]],
  relaxed: [[103, 207], [125, 213]],
  fold: [[108, 199], [122, 209]],
};

// Mouth offsets from the visor and pupil-to-pupil vectors in the supplied art.
// In particular the two edge poses have larger, differently tilted visors.
const JAW = {
  stand: [7, 31, 52, -19], hands: [6, 35, 50, -18], think: [2, 36, 52, -22],
  wave1: [5, 32, 51, -19], wave2: [5, 32, 52, -19], nice: [7, 31, 52, -19],
  relaxed: [6, 27, 43, -17], fold: [9, 33, 51, -20], seat: [7, 30, 47, -18],
  carry: [7, 25, 42, -18], edge: [26, 37, 59, -48], top: [16, 58, 92, -39],
};
let eyesReady;
async function speechSheet(name, image) {
  if (!CEL[name].face) return image;
  if (!eyesReady) {
    const eyes = new Image();
    eyes.src = new URL('../../../assets/capri/pose-eyes.png', import.meta.url).href;
    eyesReady = eyes.decode().then(() => eyes);
  }
  const eyes = await eyesReady;
  const { width, face: [, , w, h] } = CEL[name];
  const [mx, my, dx, dy] = JAW[name];
  const a = (52 * dx - 19 * dy) / (52 ** 2 + 19 ** 2);
  const b = (19 * dx + 52 * dy) / (52 ** 2 + 19 ** 2);
  const sheet = document.createElement('canvas');
  sheet.width = image.width;
  sheet.height = Math.max(image.height, 9 * h);
  const ctx = sheet.getContext('2d');
  ctx.drawImage(image, 0, 0);
  // Append a small bite for each of the three eye states, once per decode.
  // Compress only the authored white teeth, keeping the jaw and eyes still.
  for (let row = 0; row < 3; row++) {
    const x = width + 16, y = (6 + row) * h;
    ctx.drawImage(image, x, row * 2 * h, w, h, x, y, w, h);
    ctx.save();
    ctx.setTransform(a, b, -b, a, x + w / 2 + mx, y + 52 * w / 144 + my);
    ctx.fillStyle = '#0c0018';
    ctx.fill(new Path2D('M-25 2 L21 -13 L23 -6 L3 13 L-19 11 L-24 8 Z'));
    ctx.transform(1, -.14, 0, .56, -3, 1);
    ctx.drawImage(eyes, (row === 2 ? 4 : 3) * 112 + 43, 76, 29, 20, -14, -10, 29, 20);
    ctx.restore();
  }
  return sheet;
}

// Images are shared by the desktop and portrait contexts. A missing optional
// drawing leaves the standing rig available, including during GPU recovery.
const images = new Map();
export function celUrl(name) {
  if (name === 'stretch-standing') return new URL('../../../assets/capri/poses/stretch-standing.png', import.meta.url);
  const folder = CEL[name]?.folder ?? 'poses';
  return new URL(`../../../assets/capri/${folder}/${name}.webp`, import.meta.url);
}

export function loadCel(name) {
  if (!images.has(name)) {
    const image = new Image();
    image.src = celUrl(name).href;
    if (images.size >= 3) {
      const oldest = [...images.keys()].find(key => key !== 'stand');
      images.delete(oldest);
    }
    images.set(name, image.decode().then(() => speechSheet(name, image)).catch(error => {
      if (name === 'stand') throw error;
      console.warn('Capri could not decode', name, error);
      return null;
    }));
  }
  return images.get(name);
}

// Every syllable passes through the small bite in both directions.
const MOUTH_BEATS = [.5, 1, .5, 0, .5, 1, 1, .5, 0, 0, .5, 1, .5, 0];
export function mouthFrame(elapsed) {
  return MOUTH_BEATS[Math.floor(Math.max(0, elapsed) * .012) % MOUTH_BEATS.length];
}
const ACT_CELS = {
  curious: 'relaxed', look: 'hands', glare: 'hands', huff: 'fold',
  drained: 'relaxed',
};

export function bodyCel(c, action, now, reduced) {
  if (!reduced && c.stance === 'fly' && c.flight?.kind === 'throw') return c.flight.tumble ? 'spin' : 'stand';
  if (!reduced && c.stance === 'held' && c.held) {
    return 'carry';
  }
  if (!reduced && c.stance === 'stand' && c.recovery) {
    if (now < c.recovery.start) return 'carry';
    return 'stand';
  }
  if (c.stance === 'held' || c.braking) return 'stand';
  if (c.stance === 'peek') return c.peekSide === 'top' ? 'top' : 'edge';
  if (c.stance === 'sit' && !c.p.crouch) return 'seat';
  if (c.stance !== 'stand' || c.pointing || c.override || c.dragging) return 'stand';
  if (c.pet?.since || action === 'petted') return 'relaxed';
  if (c.mode === 'sleep') return 'afk';
  // Physical actions need independent arms, even during a reply.
  if (action && action !== 'talk' && !ACT_CELS[action]) return 'stand';
  if (c.thinking && !c.speaking) return 'think';
  if (action && ACT_CELS[action]) return ACT_CELS[action];
  if (!reduced && now < c.waveUntil) return Math.floor((c.waveUntil - now) / (4000 / 12)) % 2 ? 'wave2' : 'wave1';
  if (c.speaking) {
    if (c.mood === 'laugh') return 'nice';
    if (c.mood === 'aside') return 'think';
    return c.mood === 'smug' ? 'hands' : 'fold';
  }
  if (c.mode === 'work') return 'hands';
  if (c.mode === 'alert') return 'relaxed';
  return 'stand';
}

// Three pairs in the strip: watching, blink, sly. The second cel of each
// pair speaks, so blinking never interrupts a syllable or resets the pose.
export function faceCel(c, action, now, reduced) {
  if (c.mode === 'sleep') {
    c.talkSince = c.biteUntil = null;
    c.mouth = 0;
    return 2;
  }
  if (!c.nextBlink || now > c.nextBlink + 120) c.nextBlink = now + 2500 + Math.random() * 3200;
  const blink = !reduced && (now >= c.nextBlink || (action === 'curious' && [2, 6].includes(c.act?.index)));
  const sly = action === 'glare' || action === 'huff' || action === 'zap' ||
    c.mood === 'smug' || c.mood === 'many' || c.mood === 'laugh';
  const talking = c.speaking || action === 'talk';
  const eyes = blink ? 2 : sly ? 4 : 0;
  const smile = action === 'victory' || action === 'petted' || now < c.waveUntil ||
    c.mood === 'grin' || c.mood === 'wide' || c.mood === 'laugh';
  if (talking) c.talkSince ??= now;
  else c.talkSince = null;
  const target = talking ? (reduced ? 1 : mouthFrame(now - c.talkSince)) : Number(smile);
  // A line can end on the wide drawing. Close via the bite even if speech
  // stops between two syllables, or a reaction changes her smile.
  if (!reduced && Math.abs(target - c.mouth) === 1) c.biteUntil = now + 1000 / 12;
  c.mouth = !reduced && now < c.biteUntil ? .5 : target;
  return eyes + c.mouth;
}
