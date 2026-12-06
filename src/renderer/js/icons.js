// Original angular HUD glyphs. UI symbols use one monochrome vector language
// instead of platform-dependent colour emoji.
export const GLYPHS = {
  send: 'M3 3L22 12L3 21L7 12Z M7 12H22',
  sendUp: 'M12 21V3 M4 11L12 3L20 11',
  stop: 'M4 4H20V20H4Z',
  settings: 'M10 3H14L15 6L18 7L20.5 5.5L22 8.5L20 11V13L22 15.5L20.5 18.5L18 17L15 18L14 21H10L9 18L6 17L3.5 18.5L2 15.5L4 13V11L2 8.5L3.5 5.5L6 7L9 6Z M15.5 12A3.5 3.5 0 1 0 8.5 12A3.5 3.5 0 1 0 15.5 12',
  play: 'M7 3L21 12L7 21Z',
  pause: 'M7 4V20 M17 4V20',
  previous: 'M4 4V20 M20 4L7 12L20 20Z',
  next: 'M20 4V20 M4 4L17 12L4 20Z',
  heart: 'M12 21L3 12C-2 5 7-1 12 6C17-1 26 5 21 12Z',
  minimize: 'M5 17H19',
  maximize: 'M5 5H19V19H5Z',
  close: 'M5 5L19 19 M19 5L5 19',
  download: 'M12 2V15 M6 9L12 15L18 9 M3 17V22H21V17',
  power: 'M12 2V12 M6 5A9 9 0 1 0 18 5',
  menu: 'M3 5H21 M3 12H17 M3 19H13',
  newchat: 'M5 2H15L21 8V22H5Z M15 2V8H21 M9 14H17 M13 10V18',
  copy: 'M8 8H21V21H8Z M16 4V2H2V16H4',
  edit: 'M4 20L5 15L16 4L20 8L9 19Z M14 6L18 10',
  speaker: 'M2 9H6L12 4V20L6 15H2Z M15.5 8.5Q18.5 12 15.5 15.5 M18 6Q22.5 12 18 18',
  folder: 'M3 7V4H10L13 7H21V20H3Z M3 10H21',
  file: 'M5 3H14L20 9V21H5Z M14 3V9H20 M8 13H16 M8 17H14',
  image: 'M3 3H18L21 6V21H3Z M4 18L10 11L14 15L17 12L21 17 M7 7H9',
  video: 'M3 4H17V20H3Z M17 9L22 6V18L17 15 M7 8L13 12L7 16Z',
  audio: 'M4 17V9L8 4H16L20 9V17 M4 12H8V20H4Z M16 12H20V20H16Z',
  pdf: 'M5 3H14L20 9V21H5Z M8 12V17 M8 12H11V14H8 M14 12V17H17',
  sheet: 'M4 3H17L21 7V21H4Z M4 9H21 M4 15H21 M10 9V21 M16 9V21',
  slides: 'M3 4H21V17H3Z M12 17V22 M7 22H17 M8 8L16 12L8 15Z',
  text: 'M5 3H16L20 7V21H5Z M8 8H13 M8 12H17 M8 16H15',
  code: 'M8 6L2 12L8 18 M16 6L22 12L16 18 M14 3L10 21',
  archive: 'M4 3H20V21H4Z M10 3V7H14V11H10V15H14V19 M8 7H4 M20 7H16',
  program: 'M6 6H18V18H6Z M9 9H15V15H9Z M9 2V6 M15 2V6 M9 18V22 M15 18V22 M2 9H6 M2 15H6 M18 9H22 M18 15H22',
  link: 'M10 7L13 4H20V11L17 14 M14 17L11 20H4V13L7 10 M8 16L16 8',
  project: 'M12 2L22 8V17L12 23L2 17V8Z M2 8L12 14L22 8 M12 14V23 M7 5L17 11',
  trash: 'M3 6H21 M9 6V3H15V6 M5 6L7 21H17L19 6 M10 10V17 M14 10V17',
  search: 'M4 3H13L17 7V13L13 17H7L3 13V7Z M15 15L22 22',
  attach: 'M8 17L17 8L14 5L4 15V19L8 23H12L22 13V7L16 1H12L2 11 M8 17L14 11',
  plus: 'M12 4V20 M4 12H20',
  open: 'M14 3H22V11 M22 3L11 14 M10 5H3V21H19V14',
  font: 'M3 20L10 3H14L21 20 M6 14H18 M2 21H8 M16 21H22',
  magnet: 'M4 3V13L8 19H16L20 13V3H15V12L13 14H11L9 12V3Z M4 8H9 M15 8H20',
  warning: 'M10 3H14L23 20H1Z M12 8V14 M12 17V18',
};
export function icon(name, doc = document) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'cp-icon');
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', GLYPHS[name] || GLYPHS.file); svg.append(path);
  return svg;
}
export function applyIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) el.replaceChildren(icon(el.dataset.icon, el.ownerDocument));
}
