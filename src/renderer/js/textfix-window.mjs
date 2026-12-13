import { windowArrival } from './window-effects.mjs';
import { calm } from './cpfx.js';

export function translatorArrival(frame) {
  const sections = calm() ? [] : [...frame.querySelectorAll('.capri-topbar, .lang-bar, .panes-grid, .window-actions, .history-panel')].map((section, index) => section.animate([
    { opacity: 0, transform: 'translateY(6px)' },
    { opacity: 1, transform: 'none' },
  ], { duration: 260, delay: 200 + index * 45, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
  const cancel = windowArrival(frame, { fromCenter: true });
  return () => { cancel(); sections.forEach(animation => animation.cancel()); };
}

export function translatorExit(frame, done) {
  frame.classList.add('cp-pre');
  done();
  return () => {};
}
