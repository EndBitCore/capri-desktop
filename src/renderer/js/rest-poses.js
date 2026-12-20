// The ledge is y=594 in KO, y=532 in the stretch. Keep the hip on that
// line and the hair about 205 logical pixels tall in all three drawings.
export const STRETCH_REST = {
  w: 1584, h: 924, anchor: 612, unit: 3.52, head: { x: -251, y: -75 },
  reachHead: { x: -251, y: -161 },
  files: ['ko0.webp', 'ko-faces.png', 'rest-yawn.png', 'rest-long.png', 'rest-knees.png', 'rest-stretch.png'],
};
export const LEDGE_POSES = {
  stretch: STRETCH_REST,
  long: { ...STRETCH_REST, head: STRETCH_REST.reachHead },
  knees: { ...STRETCH_REST, head: STRETCH_REST.reachHead },
};
export const REST_CYCLE = Object.keys(LEDGE_POSES);

// Shoulder and wrist move on separate drawings. Hold the yawn longer than the lift.
export function stretchFrame(frame) {
  if (frame < 0 || frame >= 26) return 0;
  // Half a timeline unit per drawing. Hold the final cel for 24 drawings.
  if (frame >= 7 && frame < 19) return 3;
  return frame >= 4 && frame < 22 ? 2 : 1;
}
