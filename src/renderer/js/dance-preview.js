import { DEFAULT_SCALE, loadCel } from './cels.js';
import { SpriteRenderer } from './sprite.js';
import { NEUTRAL } from './acting.js';

const STEPS = [
  ['dance-01', 'dance-01'],
  ['dance-02', 'dance-07'],
  ['dance-03', 'dance-08'],
  ['dance-04', 'dance-09'],
  ['dance-05', 'dance-10'],
  ['dance-06', 'dance-11'],
];
export const danceDrawings = [...new Set(STEPS.flat())];

// Hold the fully extended fist briefly before lowering it into the knee accent.
const strikeSteps = [
  [[0, 9], [.09, 5], [.22, 4], [.46, 5], [.57, 8], [.66, 19], [.81, 8], [.91, 9]],
  [[0, 9], [.09, 6], [.22, 2], [.46, 6], [.57, 7], [.66, 18], [.81, 7], [.91, 9]],
];
export const strikeDrawings = [...new Set(strikeSteps.flat().map(([, index]) => index))]
  .map(index => `strike-${index}`);
export const strikeCycleMs = 1400;

// Beat fractions keep the same holds when the tempo changes.
const TIMING = {
  24: [[0, 0], [.24, 1], [.39, 2], [.58, 4], [.83, 5], [.93, 1]],
  30: [[0, 0], [.19, 1], [.31, 2], [.44, 3], [.59, 4], [.81, 5], [.93, 1]],
  60: [[0, 0], [.15, 1], [.26, 2], [.39, 3], [.54, 4], [.79, 5], [.9, 2], [.95, 1]],
};

function hop(phase, start, end, height) {
  if (phase <= start || phase >= end) return 0;
  return height * Math.sin(Math.PI * (phase - start) / (end - start)) ** 2;
}

export function dancePose(beats, fps = 30, dance = 1) {
  const phase = beats % 1;
  if (dance === 2) {
    const side = Math.floor(beats) % 2;
    const [, drawing] = strikeSteps[side].findLast(([start]) => phase >= start);
    return {
      cel: `strike-${drawing}`,
      danceHop: 0,
    };
  }
  const [, step] = (TIMING[fps] || TIMING[30]).findLast(([start]) => phase >= start);
  return {
    cel: STEPS[step][Math.floor(beats) % 2],
    danceHop: hop(phase, .10, .54, 3.5) + hop(phase, .77, 1, 1.5),
  };
}

export async function createDancePreview(canvas) {
  const stand = await loadCel('stand');
  if (!stand) throw new Error('Standing cel unavailable');
  const sprite = new SpriteRenderer(canvas, stand, { textureLimit: danceDrawings.length + 1 });
  const ready = await Promise.all(danceDrawings.map(cel => sprite.prepare(cel)));
  if (ready.some(loaded => !loaded)) throw new Error('Dance cel unavailable');
  sprite.resize(DEFAULT_SCALE);
  return (beats, density, fps) => {
    if (sprite.gl.isContextLost()) return;
    const pose = dancePose(beats, fps);
    if (!sprite.textures.has(pose.cel)) {
      sprite.prepare(pose.cel);
      return;
    }
    sprite.draw({
      ...NEUTRAL,
      ...pose,
      alpha: 1,
      sit: 0,
      seed: beats * 6,
      sparkle: density > 0 ? 1 : 0,
      glitterDensity: density,
      split: 0,
      silAmount: 0,
      glitch: 0,
      glitchSeed: 0,
      collapse: 0,
      dissolve: 0,
      sil: [0, 0, 0],
      misreg: [0, 0],
    });
  };
}
