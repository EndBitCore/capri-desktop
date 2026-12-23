export function fpsValue(value) {
  if (value === 'anime') return 20;
  const rate = Number(value);
  return [6, 20, 30, 60].includes(rate) ? rate : 60;
}
