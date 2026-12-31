import { tr, localizePage, setUiLang } from './tool-ui-i18n.mjs';
localizePage();
import { windowArrival, sharpExit } from './window-effects.mjs';
import { setMotion } from './cpfx.js';

const host = window.textResult;
const panel = document.getElementById('result');
const title = document.getElementById('result-title');
const status = document.getElementById('result-status');
const languages = document.getElementById('result-languages');
const stats = document.getElementById('result-stats');
const copy = document.getElementById('result-copy');
let copyTimer;
const labels = { translate:'Перевод', proofread:'Исправить', fix:'Исправить', improve:'Улучшить текст', reply:'Черновик ответа', rephrase:'Перефразировать', natural:'Естественно', formal:'По-деловому', short:'Кратко', expand:'Больше', layout:'Автоматическая раскладка' };
let closing = false;

host.onShow(({ text, mode, lang, sourceLang, motion, error, uiLang }) => {
  if (uiLang) setUiLang(uiLang);
  const closeButton = document.getElementById('result-close');
  closeButton.title = tr('Закрыть');
  closeButton.setAttribute('aria-label', tr('Закрыть'));
  document.getElementById('result-text').setAttribute('aria-label', tr('Результат обработки'));
  copy.textContent = tr('Копировать');
  setMotion(motion);
  title.textContent = tr(labels[mode] || 'Результат').toUpperCase();
  languages.textContent = mode === 'translate' && lang ? `${(sourceLang || 'AUTO').toUpperCase()} → ${lang.toUpperCase()}` : '';
  const words = [...new Intl.Segmenter('ru', {granularity:'word'}).segment(text)].filter(item => item.isWordLike).length;
  stats.textContent = error ? '' : `${words} ${tr('СЛОВ')} · ${Array.from(text).length} ${tr('СИМВ.')}`;
  copy.hidden = Boolean(error);
  document.getElementById('result-text').textContent = text;
  status.textContent = '';
  panel.hidden = false;
  windowArrival(panel, { sound: false });
});
function close() {
  if (closing) return;
  closing = true;
  sharpExit(panel, () => host.close(), { sound: false });
}
document.getElementById('result-close').onclick = close;
host.onShut?.(close);
copy.onclick = async () => {
  const ok = await host.copy().catch(() => false);
  status.textContent = ok ? tr('Скопировано') : tr('Не удалось скопировать');
  copy.textContent = ok ? tr('Скопировано') : tr('Ошибка');
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copy.textContent = tr('Копировать'); }, 1800);
};
document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
