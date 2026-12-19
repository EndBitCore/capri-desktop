// Logical sprite pixels. Always offset in screen space, even when mirrored.
export const RIM_OFF = { x: 1.65, y: 1.5 };
export const RIM_ALPHA = .86;
export const RIM_COLOR = '#9425ed';

// Match the ink, crimson and phosphor of ko0. Leave alpha, teeth, pupils
// and highlights intact. Run on decoded stills or a changed 440x250 cel.
export function matchKOPalette(ctx) {
  const { width, height } = ctx.canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  const p = pixels.data;
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const r = p[i], g = p[i + 1], b = p[i + 2];
    if (r > 175 && g < 58 && b < 125) {
      p[i] = 242; p[i + 1] = 0; p[i + 2] = 65;
    } else if (g > 168 && r < 80 && b < 155) {
      p[i] = 1; p[i + 1] = 250; p[i + 2] = 105;
    } else if (r < 30 && g < 18 && b < 44) {
      p[i] = 12; p[i + 1] = 0; p[i + 2] = 24;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
