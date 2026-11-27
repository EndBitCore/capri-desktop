export const DEFAULT_THEME = 'capri';

export const THEMES = [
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

export const THEME_IDS = THEMES.map((t) => t.id);

export function resolveTheme(theme) {
  return THEME_IDS.includes(theme) ? theme : DEFAULT_THEME;
}

export function themeOptions(lang = 'ru') {
  const key = lang === 'ru' ? 'ru' : 'en';
  return THEMES.map((t) => [t.id, t.label[key] || t.label.en]);
}

export function applyTheme(theme, root = document.documentElement) {
  const id = resolveTheme(theme);
  if (root) root.dataset.theme = id;
  return id;
}
