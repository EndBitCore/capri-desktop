// Generate the pixel-like bends of a discharge in a fixed 1000-unit space.
export function dischargeShape(length, branches = 1, random = Math.random) {
  const span = Math.max(20, length);
  const segments = Math.min(12, Math.max(3, Math.round(span / 64)));
  const unit = 1000 / span;
  const amplitude = Math.min(145, 75 * unit);
  const range = (low, high) => low + (high - low) * random();
  const pts = [[0, 0, 1]];
  const cum = [0];
  const initialSide = random() < 0.5 ? -1 : 1;

  function append(x, y, width) {
    const [prevX, prevY] = pts.at(-1);
    pts.push([x, y, width]);
    cum.push(cum.at(-1) + Math.hypot(x - prevX, y - prevY));
  }

  for (let index = 1; index < segments; index++) {
    const position = index / segments;
    const x = (index + range(-0.2, 0.15)) * 1000 / segments;
    const side = index % 2 ? initialSide : -initialSide;
    const taper = 0.55 + 0.45 * Math.sin(Math.PI * position);
    const y = side * amplitude * taper * range(0.35, 1);
    append(x, y, range(0.72, 1.32));
    if (index % 3 === 1) {
      append(x + 170 / segments, y * 0.8, range(0.66, 1.1));
    }
  }
  append(1000, 0, 1);
  const len = cum.at(-1);

  function fork(index, side, reach) {
    const [x, y] = pts[index];
    return {
      at: cum[index] / len,
      pts: [
        [x, y],
        [x + reach * 0.38, y + side * reach * 0.3],
        [x + reach * 0.58, y + side * reach * 0.68],
        [x + reach, y + side * reach * 0.83],
      ],
    };
  }

  const hairs = [fork(pts.length - 1, initialSide, range(12, 24) * unit)];
  for (let index = 0; index < Math.min(branches, 4); index++) {
    const joint = 1 + Math.floor((index + 1) * (pts.length - 2) / (Math.min(branches, 4) + 1));
    hairs.push(fork(joint, pts[joint][1] > 0 ? 1 : -1, range(14, 31) * unit));
  }
  return {
    pts, cum, len, hairs,
    ph: pts.map(() => range(0, 2 * Math.PI)),
    sp: pts.map(() => range(0.01, 0.02)),
  };
}
