import { setDeckFrameRate } from './netrunner-motion.js';
// One CSS-driven visual system; timers and synthetic status indicators are unnecessary.
export function applyNetrunner(m) {
  const root = document.documentElement;
  setDeckFrameRate(m.theme === 'netrunner' ? m.fps : '60');
  root.dataset.theme = m.theme === 'netrunner' ? 'netrunner' : 'nightcity';
  root.dataset.settingsStyle = root.dataset.theme;
  root.dataset.nrIntensity = m.nrIntensity ?? 'medium';
  root.dataset.nrGlitch = m.nrGlitch ?? 'rare';
  root.dataset.nrBackground = String(m.nrBackground !== false);
  root.dataset.nrQuiet = String(m.motion === 'reduced' || m.nrSaver === true || m.nrIntensity === 'off');
  root.style.setProperty('--nr-neon', (m.nrNeon ?? 55) / 100);
  root.style.setProperty('--nr-scan', (m.nrScan ?? 12) / 100);
}
