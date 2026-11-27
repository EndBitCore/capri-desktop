'use strict';

const DEFAULT_THEME = 'capri';

const THEMES = [
  {
    id: 'capri',
    label: { ru: 'Капри (Основная)', en: 'Capri (Default)' },
    bg: '#0E0916',
    accent: '#F51657',
  },
  {
    id: 'nightcity',
    label: { ru: 'Night City (Киберпанк)', en: 'Night City (Cyberpunk)' },
    bg: '#110e18',
    accent: '#ff5d55',
  },
];

const THEME_IDS = THEMES.map((t) => t.id);

function resolveTheme(value) {
  return THEME_IDS.includes(value) ? value : DEFAULT_THEME;
}

function themeBg(value, fallback = '#0E0916') {
  const id = resolveTheme(value);
  return THEMES.find((t) => t.id === id)?.bg || fallback;
}

module.exports = { DEFAULT_THEME, THEMES, THEME_IDS, resolveTheme, themeBg };
