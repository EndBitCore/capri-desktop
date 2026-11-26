// The supplied strip has 60 complete 372x250 drawings. The ledge passes
// through her elbows and hips; her hands and lower legs hang below it.
export const LEDGE_REST = {
  w: 372, h: 250, frames: 59, unit: 0.95, anchor: 130, // (v84) 59: the 60th drawing was the first one again, a stutter at every loop
  head: { x: -54, y: -40 },
};

// Every one of her drawings is tinted the same way (tintLedgePixels) and speckled the same way (fx.drawLedgeRest): her
// crimson from the sheet becomes the pink of her main model, with its sparkles, so no pose of hers looks different.
// (v86) her one way of lying there (two drawings of it: fx.lying `view`); the second ledge pose and her sitting drawing
// are gone
export const LEDGE_POSES = { ledge: LEDGE_REST };

// (v83) her blink sheets (laydown_blink*.png, 8 drawings) were drawn over idle frames 28–35: played there, in step
export const BLINK_AT = 28;
export const BLINK_FRAMES = 8;

export const LEDGE_GLITCH = { w: 440, h: 250, frames: 10, frameMs: 1000 / 24 };

// The entry strip plays once after the lightning's two impact frames.
export function ledgeFrame(now, entered, still, glitchReady, layout = LEDGE_REST) {
  if (still || entered == null) return { glitch: false, frame: 0 };
  const elapsed = Math.max(0, now - entered);
  const entry = layout.entry || LEDGE_GLITCH;
  const duration = glitchReady ? entry.frames * entry.frameMs : 0;
  if (now < entered + duration) return { glitch: true, frame: Math.floor(elapsed / entry.frameMs) };
  return { glitch: false, frame: Math.floor(Math.max(0, now - (entered + duration)) / (1000 / (layout.fps || 12))) % layout.frames };
}

// Only her crimson changes: green eyes, violet edges, ink and white stay intact.
export function tintLedgePixels(pixels) {
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    if (!pixels[i + 3] || r < 140 || r - g < 90 || r - b < 60) continue;
    pixels[i + 1] = Math.round(g * 0.4 + r * (24 / 255) * 0.6);
    pixels[i + 2] = Math.round(b * 0.4 + r * (105 / 255) * 0.6);
  }
  return pixels;
}
