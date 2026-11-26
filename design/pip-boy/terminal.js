const choice = (title, values, initial, hint = '') => ({ title, values, initial, hint, kind: 'choice' });
const toggle = (title, initial, hint = '') => ({ ...choice(title, ['ВЫКЛ', 'ВКЛ'], initial ? 'ВКЛ' : 'ВЫКЛ', hint), binary: true });
const action = (title, label, hint, run) => ({ title, label, hint, run, kind: 'action' });
const textField = (title, initial, hint, placeholder) => ({ title, initial, hint, placeholder, kind: 'text' });
const shortcut = (title, initial) => ({ title, initial, kind: 'shortcut' });
const range = (title, initial, hint, enabled) => ({ title, initial, hint, enabled, kind: 'range' });

const catalog = [
  { title: 'Система', sections: [
    { title: 'Мозг и ответы', tab: 'Мозг', items: [
      action('API-ключи и модели', 'Открыть', 'Провайдер и подключение модели.', openApi),
      choice('Устройство', ['Авто', 'Видеокарта', 'Видеокарта + процессор', 'Процессор'], 'Авто'),
      choice('Скорость и нагрузка', ['Low', 'Medium', 'High', 'Extra', 'Max'], 'Medium'),
      choice('Ответы Капри', ['Кратко', 'Обычно', 'Подробно'], 'Обычно'),
    ] },
    { title: 'Настройки LLM', tab: 'LLM', items: [
      toggle('Использовать температуру', true, 'Передавать температуру в запросе к модели.'),
      range('Температура', 0.85, 'Выше — разнообразнее формулировки.', 0),
      toggle('Использовать штраф', false, 'Передавать штраф за повторы в запросе к модели.'),
      range('Штраф за повтор', 0.30, 'Выше — меньше повторов.', 2),
    ] },
    { title: 'Экран', items: [
      choice('Видит экран', ['Никогда', 'Когда на него указывают', 'Всегда'], 'Когда на него указывают'),
      choice('Комментарии к экрану', ['Нет', 'В играх', 'Всегда'], 'В играх'),
      action('Просмотр экрана', 'Посмотри сейчас', 'Разовый снимок экрана.', showDemoStatus),
    ] },
    { title: 'Клавиши', items: [
      shortcut('Показать / скрыть', 'Ctrl+Alt+C'),
      shortcut('Открыть чат', 'Ctrl+Alt+Space'),
      shortcut('Диктовка', 'Ctrl+Alt+D'),
    ] },
  ] },
  { title: 'Капри', sections: [
    { title: 'Внешний вид', tab: 'Облик', items: [
      { ...choice('Тема оформления', ['Capri', 'Pip-Boy', 'Frutiger Aero'], 'Pip-Boy', 'Оформление интерфейса и образ Капри меняются вместе.'), previewOnly: true, rowLabel: 'Тема' },
      choice('Размер Капри', ['Маленькая', 'Средняя', 'Большая'], 'Средняя'),
      choice('Частота кадров', ['30 кадров', '60 кадров', 'Аниме (12/24)'], '60 кадров'),
      choice('Анимации', ['Как в Windows', 'Полные', 'Меньше'], 'Как в Windows'),
      toggle('Звуки меню', true),
      toggle('Звуки окон', false, 'Звуки при открытии и закрытии окна.'),
      choice('Где отдыхает', ['В углу', 'На панели задач'], 'В углу'),
      { ...toggle('Оптика CRT', true, 'Кривизна изображения, свечение и блик на стекле.'), optics: true },
      action('Заставка Капри', 'Показать заставку', '', showDemoStatus),
    ] },
    { title: 'Слух', items: [
      choice('Режим микрофона', ['Выкл', 'В чате', '«Эй, Капри»', 'Живой разговор'], 'В чате'),
      choice('Модель слуха', ['Авто', 'Parakeet v3'], 'Авто'),
      action('Микрофон', 'Тест', 'Проверка микрофона перед запуском голосового режима.', showDemoStatus),
    ] },
    { title: 'Поведение', items: [
      toggle('Гулять', true, 'Ходит сама по себе.'),
      toggle('Озорство', false, 'Может перехватывать обычные окна.'),
      toggle('Ревновать', false),
    ] },
    { title: 'Пользователь', tab: 'Профиль', items: [
      textField('Звать меня', '', 'Имя, которое Капри использует в обращении.', 'Введите имя'),
      choice('Язык', ['Авто', 'Русский', 'English'], 'Русский'),
    ] },
  ] },
  { title: 'Действия', sections: [
    { title: 'Действия', tab: 'Доступ', items: [
      toggle('Управлять ПК', false, 'Приложения, файлы, документы и другие действия.'),
      toggle('Меньше подтверждений', false, 'Повседневные действия требуют меньше подтверждений.'),
    ] },
    { title: 'Скиллы', items: [
      action('Новый скилл', 'Создать', '', showDemoStatus),
      action('Импорт', 'Загрузить SKILL.md', '', showDemoStatus),
      action('Папка скиллов', 'Открыть', '', showDemoStatus),
    ] },
    { title: 'Плагины', items: [
      action('Новый плагин', 'Создать', '', showDemoStatus),
      action('Импорт плагина', 'Загрузить', '', showDemoStatus),
      action('Папка плагинов', 'Открыть', '', showDemoStatus),
    ] },
  ] },
  { title: 'Данные', sections: [
    { title: 'Загрузки', items: [
      action('Система', 'Открыть', 'Установленные системные компоненты.', showDemoStatus),
      action('Мозг', 'Открыть', 'Локальные модели для ответов.', showDemoStatus),
      action('Слух', 'Открыть', 'Загрузки моделей распознавания речи.', showDemoStatus),
    ] },
    { title: 'Все настройки', items: [] },
  ] },
];

const sectionIndex = catalog.flatMap((group, groupIndex) => group.sections.map((section, index) => ({ section, groupIndex, index })));
const allSettings = catalog[3].sections[1];
allSettings.items = sectionIndex.filter(entry => entry.section !== allSettings).map(({ section, groupIndex, index }) =>
  action(section.title, 'Перейти', '', () => openSection(groupIndex, index, 0, 'row')));

const terminal = document.querySelector('.terminal');
const primary = document.querySelector('#primary');
const secondary = document.querySelector('#secondary');
const rows = document.querySelector('#rows');
const inspector = document.querySelector('#inspector');
const status = document.querySelector('#announcement');
const modal = document.querySelector('#modal');
const modalPanel = document.querySelector('#modal-panel');
const modalBackground = [...document.querySelectorAll('.workspace-view'), document.querySelector('.readouts'), document.querySelector('#tuning-dial')];
const rememberedSections = new Map();
const rememberedRows = new WeakMap();
const values = new WeakMap();
let groupIndex = 1;
let sectionIndexInGroup = 0;
let rowIndex = 0;
let modalOpener;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeButton(text, className, handler) {
  const button = node('button', className, text);
  button.type = 'button';
  button.addEventListener('click', handler);
  return button;
}

const currentSection = () => catalog[groupIndex].sections[sectionIndexInGroup];
const currentSetting = () => currentSection().items[rowIndex];
const getValue = setting => values.get(setting) ?? setting.initial;
const formatNumber = number => Number(number).toFixed(2).replace('.', ',');

function readValue(setting) {
  if (setting.kind === 'action') return '›';
  if (setting.kind === 'range') return formatNumber(getValue(setting));
  return getValue(setting) || '—';
}

function updateValue(setting, value) {
  values.set(setting, value);
  rows.children[rowIndex].lastElementChild.textContent = readValue(setting);
  if (setting.optics) terminal.dataset.optics = value === 'ВКЛ' ? 'on' : 'off';
  status.textContent = setting.title + ' · ' + readValue(setting);
}

function openSection(group, section, row, focus) {
  groupIndex = group;
  sectionIndexInGroup = section ?? rememberedSections.get(group) ?? 0;
  rowIndex = row ?? rememberedRows.get(currentSection()) ?? 0;
  rememberedSections.set(group, sectionIndexInGroup);
  rememberedRows.set(currentSection(), rowIndex);
  renderNavigation();
  renderRows();
  renderInspector();
  rows.scrollTop = 0;
  const target = { primary: primary.children[groupIndex], secondary: secondary.children[sectionIndexInGroup], row: rows.children[rowIndex] }[focus];
  if (target) target.focus();
  rows.children[rowIndex].scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function navigationButton(title, active, handler) {
  const button = makeButton(title, '', handler);
  button.tabIndex = active ? 0 : -1;
  if (active) button.setAttribute('aria-current', 'page');
  return button;
}

function renderNavigation() {
  primary.replaceChildren(...catalog.map((group, index) =>
    navigationButton(group.title, groupIndex === index, () => openSection(index, undefined, undefined, 'primary'))));
  secondary.replaceChildren(...catalog[groupIndex].sections.map((section, index) =>
    navigationButton(section.tab ?? section.title, sectionIndexInGroup === index, () => openSection(groupIndex, index, undefined, 'secondary'))));
}

function renderRows() {
  rows.replaceChildren(...currentSection().items.map((setting, index) => {
    const button = makeButton('', 'row', event => {
      selectRow(index);
      if (event.detail === 0) focusEditor();
    });
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(rowIndex === index));
    button.tabIndex = rowIndex === index ? 0 : -1;
    button.append(node('span', 'row-label', setting.rowLabel ?? setting.title), node('span', 'row-value', readValue(setting)));
    return button;
  }));
}

function selectRow(index, keyboard = false) {
  const previous = rows.children[rowIndex];
  previous.setAttribute('aria-selected', 'false');
  previous.tabIndex = -1;
  rowIndex = index;
  const button = rows.children[rowIndex];
  button.setAttribute('aria-selected', 'true');
  button.tabIndex = 0;
  rememberedRows.set(currentSection(), rowIndex);
  renderInspector();
  if (keyboard) {
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: 'nearest' });
  }
}

function renderInspector() {
  const setting = currentSetting();
  inspector.replaceChildren(node('h1', '', setting.title));
  inspector.scrollTop = 0;
  if (setting.kind === 'choice') renderChoices(setting);
  if (setting.kind === 'range') renderRange(setting);
  if (setting.kind === 'text') renderTextField(setting);
  if (setting.kind === 'shortcut') renderShortcut(setting);
  if (setting.kind === 'action') inspector.append(makeButton(setting.label, 'action positive', setting.run));
  if (setting.hint) inspector.append(node('p', '', setting.hint));
}

function renderChoices(setting) {
  inspector.append(choiceGroup(setting, value => updateValue(setting, value)));
}

function choiceGroup(setting, onChange) {
  const choices = node('div', setting.binary ? 'choices binary' : 'choices');
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', setting.title);
  setting.values.forEach(value => {
    const button = makeButton(value, 'choice', () => {
      onChange(value);
      for (const option of choices.children) option.setAttribute('aria-pressed', String(option === button));
    });
    const current = value === getValue(setting);
    button.prepend(consolePrompt());
    button.setAttribute('aria-pressed', String(current));
    button.disabled = Boolean(setting.previewOnly && !current);
    if (button.disabled) button.title = 'В макете доступна тема Pip-Boy';
    choices.append(button);
  });
  return choices;
}

function renderRange(setting) {
  const wrap = node('label', 'range-field');
  const scale = node('span', 'range-scale');
  const input = node('input');
  input.type = 'range';
  input.min = '0';
  input.max = '2';
  input.step = '0.01';
  input.value = getValue(setting);
  input.disabled = getValue(currentSection().items[setting.enabled]) !== 'ВКЛ';
  input.setAttribute('aria-label', setting.title);
  const output = node('output');
  function renderPosition() {
    const fraction = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
    scale.style.setProperty('--position', `${fraction * 100}%`);
    output.value = formatNumber(input.value);
  }
  renderPosition();
  input.addEventListener('input', () => {
    renderPosition();
    updateValue(setting, Number(input.value));
  });
  scale.append(input);
  wrap.append(scale, output);
  inspector.append(wrap);
}

function renderTextField(setting) {
  const field = node('label', 'terminal-entry-row');
  const input = node('input', 'value-input terminal-entry');
  input.setAttribute('aria-label', setting.title);
  input.value = getValue(setting);
  input.placeholder = setting.placeholder;
  input.maxLength = 40;
  input.addEventListener('change', () => updateValue(setting, input.value.trim()));
  field.append(consolePrompt(), input);
  inspector.append(field);
}

function consolePrompt() {
  const prompt = node('span', 'console-prompt', '›');
  prompt.setAttribute('aria-hidden', 'true');
  return prompt;
}

function renderShortcut(setting) {
  let recording = false;
  const hint = node('p');
  hint.id = 'shortcut-hint';
  hint.setAttribute('role', 'status');
  const button = makeButton('', 'shortcut', () => { recording = true; refresh(); });
  button.setAttribute('aria-describedby', hint.id);
  const prompt = consolePrompt();

  function refresh() {
    if (recording) {
      button.replaceChildren(prompt, node('span', 'recording-label', 'Нажмите клавиши…'));
      button.setAttribute('aria-label', `Запись сочетания «${setting.title}». Нажмите клавиши.`);
      hint.textContent = 'Esc — отмена.';
      return;
    }
    const keys = getValue(setting);
    button.replaceChildren(prompt, node('span', 'shortcut-value', keys));
    button.setAttribute('aria-label', `Изменить сочетание «${setting.title}» · ${keys.replaceAll('+', ' + ')}`);
    hint.textContent = 'Enter — изменить.';
  }

  button.addEventListener('blur', () => {
    if (!recording) return;
    recording = false;
    refresh();
  });
  button.addEventListener('keydown', event => {
    if (!recording || (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey)) return;
    event.preventDefault();
    event.stopPropagation();
    const modifiers = [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && 'Win'].filter(Boolean);
    if (event.key === 'Escape' && !modifiers.length) {
      recording = false;
      refresh();
      return;
    }
    if (['Alt', 'Control', 'Meta', 'Shift'].includes(event.key)) return;
    const key = event.code.replace(/^(Key|Digit|Arrow)(?=.)/, '');
    const functionKey = /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key);
    if (!functionKey && !/^[A-Z0-9]$/.test(key) && !['Space', 'Tab', 'Enter', 'Escape', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'Backspace'].includes(key)) {
      hint.textContent = 'Клавиша недоступна. Попробуйте другую.';
      return;
    }
    if (!functionKey && !modifiers.length) {
      hint.textContent = 'Добавьте Ctrl, Alt, Shift или Win.';
      return;
    }
    updateValue(setting, [...modifiers, key].join('+'));
    recording = false;
    refresh();
  });

  refresh();
  inspector.append(button, hint);
}

function focusEditor() {
  const control = inspector.querySelector('.choice[aria-pressed="true"]:enabled, input:enabled, .shortcut:enabled, .action:enabled');
  control?.focus();
}

rows.addEventListener('keydown', event => {
  const offset = { ArrowUp: -1, ArrowDown: 1 }[event.key];
  if (offset) {
    event.preventDefault();
    const next = Math.min(Math.max(0, rowIndex + offset), rows.children.length - 1);
    selectRow(next, true);
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault();
    focusEditor();
  }
});

inspector.addEventListener('keydown', event => {
  const binary = event.target.closest('.binary');
  if (binary && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    const adjacent = event.key === 'ArrowLeft' ? event.target.previousElementSibling : event.target.nextElementSibling;
    if (adjacent) {
      event.preventDefault();
      adjacent.focus();
      return;
    }
  }
  if (event.key === 'ArrowLeft' && !(event.target instanceof HTMLInputElement)) {
    event.preventDefault();
    rows.children[rowIndex].focus();
  }
  if (['ArrowUp', 'ArrowDown'].includes(event.key) && event.target.matches('.choice')) {
    const options = [...inspector.querySelectorAll('.choice:enabled')];
    const next = options.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
    event.preventDefault();
    options[Math.min(Math.max(0, next), options.length - 1)]?.focus();
  }
});

function onNavigationKey(event, count, current, activate) {
  const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!offset && event.key !== 'ArrowDown') return;
  event.preventDefault();
  if (offset) activate((current + count + offset) % count);
  else if (event.currentTarget === primary) secondary.children[sectionIndexInGroup]?.focus();
  else rows.children[rowIndex]?.focus();
}

primary.addEventListener('keydown', event => onNavigationKey(event, catalog.length, groupIndex,
  index => openSection(index, undefined, undefined, 'primary')));
secondary.addEventListener('keydown', event => onNavigationKey(event, catalog[groupIndex].sections.length, sectionIndexInGroup,
  index => openSection(groupIndex, index, undefined, 'secondary')));

function showDemoStatus() {
  let notice = inspector.querySelector('.demo-notice');
  if (!notice) {
    notice = node('p', 'demo-notice');
    notice.setAttribute('role', 'status');
    inspector.append(notice);
  }
  notice.textContent = 'Демонстрационное действие.';
}

function showModal(title, content, focus) {
  modalOpener = document.activeElement;
  const heading = node('h2', '', title);
  heading.id = 'modal-title';
  const header = node('div', 'modal-head');
  const close = makeButton('×', 'modal-close', closeModal);
  close.setAttribute('aria-label', 'Закрыть окно');
  header.append(heading, close);
  modalPanel.replaceChildren(header, content);
  modal.hidden = false;
  modalBackground.forEach(element => { element.inert = true; });
  (focus ?? modalPanel).focus();
}

function closeModal() {
  modal.hidden = true;
  modalBackground.forEach(element => { element.inert = false; });
  modalPanel.replaceChildren();
  modalOpener?.focus();
}

function labeledInput(label, type = 'text', placeholder = '') {
  const wrapper = node('label', '', label);
  const input = node('input', 'value-input');
  input.type = type;
  input.placeholder = placeholder;
  input.autocomplete = 'off';
  wrapper.append(input);
  return { wrapper, input };
}

function openApi() {
  const body = node('div');
  const service = node('label', '', 'Сервис ключа');
  const provider = node('select', 'value-input');
  provider.append(node('option', '', 'По умолчанию'), node('option', '', 'Свой сервер'));
  service.append(provider);
  const address = labeledInput('Адрес сервера', 'url', 'https://example.com/v1');
  address.wrapper.hidden = true;
  provider.addEventListener('change', () => { address.wrapper.hidden = provider.selectedIndex !== 1; });
  const key = labeledInput('API-ключ', 'password', 'Тестовое значение');
  const feedback = node('p', 'modal-status');
  feedback.setAttribute('role', 'status');
  feedback.hidden = true;
  const actions = node('div', 'modal-actions');
  actions.append(makeButton('Отмена', 'action', closeModal), makeButton('Подключить', 'action positive', () => {
    const valid = Boolean(key.input.value.trim());
    feedback.hidden = false;
    feedback.classList.toggle('error', !valid);
    key.input.setAttribute('aria-invalid', String(!valid));
    feedback.textContent = valid ? 'Образец состояния · подключено.' : 'Введите тестовое значение.';
    if (!valid) key.input.focus();
  }));
  body.append(service, address.wrapper, key.wrapper, actions, feedback);
  showModal('API-ключи и модели', body, provider);
}

function openSearch() {
  const body = node('div');
  const field = labeledInput('Параметр или раздел', 'search');
  const results = node('div', 'search-results');
  const searchEntries = sectionIndex.filter(entry => entry.section !== allSettings).flatMap(({ section, groupIndex, index }) => [
    { title: section.title, groupIndex, index, row: 0 },
    ...section.items.map((setting, row) => ({ title: section.title + ' / ' + setting.title, groupIndex, index, row })),
  ]);
  function find() {
    const query = field.input.value.toLocaleLowerCase('ru').trim();
    const matches = query ? searchEntries.filter(entry => entry.title.toLocaleLowerCase('ru').includes(query)).slice(0, 8) : [];
    results.replaceChildren(...matches.map(entry => makeButton(entry.title, 'action', () => {
      closeModal();
      navigateWorkspace('settings');
      openSection(entry.groupIndex, entry.index, entry.row, 'row');
    })));
    if (query && !matches.length) results.append(node('p', 'modal-status', 'Совпадений нет.'));
  }
  field.input.addEventListener('input', find);
  field.input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      results.querySelector('button')?.focus();
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      results.querySelector('button')?.click();
    }
  });
  body.append(field.wrapper, results);
  showModal('Поиск настроек', body, field.input);
}

document.querySelector('#search-open').addEventListener('click', openSearch);
document.addEventListener('keydown', event => {
  if (modal.hidden) {
    if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.target.matches('input, textarea, select')) {
      event.preventDefault();
      openSearch();
    }
    return;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    closeModal();
  }
  if (event.key === 'Tab') {
    const controls = [...modalPanel.querySelectorAll('button:enabled, input:enabled, select:enabled')].filter(control => control.offsetParent);
    if (event.shiftKey && document.activeElement === controls[0]) {
      event.preventDefault();
      controls.at(-1)?.focus();
    } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
      event.preventDefault();
      controls[0]?.focus();
    }
  }
});

function prepareGlass() {
  const canvas = document.createElement('canvas');
  const width = canvas.width = 532;
  const height = canvas.height = 400;
  const context = canvas.getContext('2d');
  const texture = context.createImageData(width, height);
  let seed = 96381;
  const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;

  function noiseGrid(columns, lines) {
    const grid = Float32Array.from({ length: columns * lines }, noise);
    return (x, y) => {
      const u = x * (columns - 1);
      const v = y * (lines - 1);
      const i = Math.floor(u);
      const j = Math.floor(v);
      const t = u - i;
      const s = v - j;
      const offset = j * columns + i;
      return (grid[offset] * (1 - t) + grid[offset + 1] * t) * (1 - s) +
        (grid[offset + columns] * (1 - t) + grid[offset + columns + 1] * t) * s;
    };
  }

  const cloud = noiseGrid(16, 12);
  const freckles = noiseGrid(106, 83);
  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const pixel = (y * width + x) * 4;
      const wear = Math.exp(-((u - .18) ** 2 / .05 + (v - .29) ** 2 / .16)) +
        .48 * Math.exp(-((u - .81) ** 2 / .025 + (v - .74) ** 2 / .05));
      const cluster = Math.max(0, cloud(u, v) - .37) * Math.max(0, freckles(u, v) - .26);
      texture.data[pixel] = 156;
      texture.data[pixel + 1] = 158;
      texture.data[pixel + 2] = 133;
      texture.data[pixel + 3] = wear * cluster * (41 + noise() * 109) + (noise() > .991 ? 4 + wear * 25 : 0);
    }
  }
  context.putImageData(texture, 0, 0);
  for (let mark = 0; mark < 19; mark++) {
    const edge = mark % 3 !== 0;
    const x = width * (edge ? .035 + noise() * .2 : .75 + noise() * .2);
    const y = height * (.07 + noise() * .86);
    const length = 3 + noise() * 30;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + length * .48, y - length * .14, x + length, y - length * .22);
    context.lineWidth = .35 + noise() * .45;
    context.strokeStyle = 'rgba(201,203,174,' + (.038 + noise() * .09) + ')';
    context.stroke();
  }
  document.querySelector('.glass-wear').style.backgroundImage = 'url(' + canvas.toDataURL() + ')';
}

const housing = document.querySelector('.housing');
housing.decode().then(() => { terminal.dataset.housing = 'ready'; }).catch(() => { terminal.dataset.housing = 'fallback'; });
prepareGlass();
openSection(groupIndex);
