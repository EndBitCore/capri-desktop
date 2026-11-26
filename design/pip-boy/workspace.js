const workspaceViews = [...document.querySelectorAll('.workspace-view')];
const workspaceLinks = [...document.querySelectorAll('[data-route]')];
const workspaceKeys = document.querySelector('#workspace-keys');
const tuningDial = document.querySelector('#tuning-dial');
let activeWorkspace;

function showWorkspace(name) {
  const view = workspaceViews.find(candidate => candidate.dataset.view === name) ?? workspaceViews[0];
  if (view === activeWorkspace) return;
  activeWorkspace = view;
  workspaceViews.forEach(candidate => { candidate.hidden = candidate !== view; });
  workspaceLinks.forEach(link => {
    if (link.dataset.route === view.dataset.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  workspaceKeys.hidden = view.dataset.view !== 'settings';
  if (view.dataset.view === 'settings') openSection(groupIndex);
  if (view.dataset.view === 'home') renderHome();
  if (view.dataset.view === 'chat') renderDialogue();
}

function navigateWorkspace(name) {
  if (window.location.hash !== '#' + name) window.location.hash = name;
  showWorkspace(name);
}

window.addEventListener('hashchange', () => showWorkspace(window.location.hash.slice(1)));
workspaceLinks.forEach(link => {
  link.addEventListener('click', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    navigateWorkspace(link.dataset.route);
    activeWorkspace.querySelector('.primary [aria-current]')?.focus();
  });
});
tuningDial.addEventListener('click', () => {
  const tabs = [...activeWorkspace.querySelectorAll('.primary button')];
  const current = tabs.findIndex(button => button.hasAttribute('aria-current'));
  tabs[(current + 1) % tabs.length]?.click();
  tuningDial.focus({ preventScroll: true });
});

const homeTabs = document.querySelector('#home-tabs');
const homeList = document.querySelector('#home-list');
const homeDetail = document.querySelector('#home-detail');
const modelSource = choice('Источник модели', ['Локальный', 'Через API'], 'Локальный');
const model = choice('Модель', ['Qwen 2.5', 'Llama 3.2'], 'Qwen 2.5');
const microphone = choice('Микрофон', ['По умолчанию', 'Гарнитура'], 'По умолчанию');
const voiceEnabled = toggle('Голос Капри', true);
const hearingMode = catalog[1].sections[1].items[0];
const screenMode = catalog[0].sections[2].items[0];
const homePages = ['Мозг', 'Слух', 'Голос', 'Экран', 'Капри'];
let homePage = 4;
let avatarVisible = true;

function homeOptions(setting, refresh) {
  const group = node('fieldset', 'home-group');
  group.append(node('legend', '', setting.title), choiceGroup(setting, value => {
    values.set(setting, value);
    if (refresh) renderHomeDetail();
  }));
  return group;
}

function showHomePage(index) {
  homePage = index;
  renderHome();
  homeTabs.children[index].focus();
}

homeTabs.addEventListener('keydown', event => {
  const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!offset) return;
  event.preventDefault();
  showHomePage((homePage + homePages.length + offset) % homePages.length);
});

function renderHome() {
  homeTabs.replaceChildren(...homePages.map((title, index) => navigationButton(title, index === homePage, () => showHomePage(index))));
  const title = homePage === 4 ? 'Сводка' : homePages[homePage];
  homeList.replaceChildren(node('h1', '', title));
  if (homePage === 0) homeList.append(homeOptions(modelSource, true), homeOptions(model, true));
  if (homePage === 1) homeList.append(homeOptions(hearingMode), homeOptions(microphone));
  if (homePage === 2) homeList.append(homeOptions(voiceEnabled, true));
  if (homePage === 3) homeList.append(homeOptions(screenMode));
  if (homePage === 4) {
    const readoutsList = node('dl', 'system-readouts');
    const readoutsEntries = [
      ['Мозг', getValue(modelSource)],
      ['Микрофон', getValue(hearingMode)],
      ['Голос', getValue(voiceEnabled)],
      ['Экран', getValue(screenMode) === 'Когда на него указывают' ? 'По запросу' : getValue(screenMode)],
      ['Капри', avatarVisible ? 'На экране' : 'Скрыта'],
    ];
    for (const [label, value] of readoutsEntries) {
      const line = node('div');
      line.append(node('dt', '', label), node('dd', '', value));
      readoutsList.append(line);
    }
    homeList.append(readoutsList);
  }
  renderHomeDetail();
}

function renderHomeDetail() {
  const actionRow = node('div', 'home-tools');
  const feedback = node('p', 'workspace-status');
  feedback.setAttribute('role', 'status');
  feedback.hidden = true;
  const report = message => { feedback.textContent = message; feedback.hidden = false; };
  const actionButton = (text, handler) => {
    const button = makeButton(text, 'console-button', handler);
    button.prepend(consolePrompt());
    return button;
  };
  const label = ['Подключение', 'Микрофон', 'Прослушивание', 'Просмотр экрана', 'Капри'][homePage];
  homeDetail.replaceChildren(node('h2', '', label));
  if (homePage === 0) {
    homeDetail.append(node('p', '', getValue(modelSource) === 'Через API' ? 'Выберите провайдера и API-ключ.' : 'Локальная модель · ' + getValue(model)));
    actionRow.append(actionButton('API-ключи и модели', openApi));
  }
  if (homePage === 1) {
    const meter = node('progress', 'mic-meter');
    meter.max = 100;
    meter.value = 0;
    meter.hidden = true;
    meter.setAttribute('aria-label', 'Уровень микрофона');
    homeDetail.append(meter);
    actionRow.append(actionButton('Тест', () => {
      meter.hidden = false;
      meter.value = 62;
      report('Демонстрационный уровень микрофона.');
    }));
  }
  if (homePage === 2) {
    const sample = actionButton('Прослушать', () => report('Образец состояния воспроизведения.'));
    sample.disabled = getValue(voiceEnabled) !== 'ВКЛ';
    actionRow.append(sample);
  }
  if (homePage === 3) actionRow.append(actionButton('Посмотри сейчас', () => report('Образец состояния просмотра экрана.')));
  if (homePage === 4) {
    homeDetail.append(node('div', 'avatar-slot', avatarVisible ? 'Место для спрайта Капри' : 'Капри скрыта'));
    const visibility = actionButton(avatarVisible ? 'Скрыть Капри' : 'Показать Капри', () => {
      avatarVisible = !avatarVisible;
      renderHome();
      homeDetail.querySelector('button').focus();
    });
    actionRow.append(visibility, actionButton('Позвать сюда', () => report('Образец вызова Капри.')),
      actionButton('Открыть чат', () => {
        navigateWorkspace('chat');
        if (dialogue.hidden) showChatMode('dialogue');
        message.focus();
      }));
  }
  homeDetail.append(actionRow, feedback);
}

const chatTabs = document.querySelector('#chat-tabs');
const chatContext = document.querySelector('#chat-context');
const dialogue = document.querySelector('#chat-dialogue');
const chatCode = document.querySelector('#chat-code');
const topicList = document.querySelector('#topic-list');
const topicSearch = document.querySelector('#topic-search');
const topicTitle = document.querySelector('#topic-title');
const transcript = document.querySelector('#transcript');
const composer = document.querySelector('#composer');
const message = document.querySelector('#message');
const send = document.querySelector('#send');
const attachments = document.querySelector('#attachments');
const files = document.querySelector('#files');
const responseLevel = choice('Уровень ответа', ['Low', 'Medium', 'High', 'Extra', 'Max'], 'Medium');
const topics = [
  { title: 'Просмотр экрана', draft: '', files: [], messages: [
    { author: 'Вы', text: 'Капри, что значит режим «Когда на него указывают»?' },
    { author: 'Капри', text: 'Я смотрю на экран, когда ты прямо просишь меня об этом. Например, когда говоришь «Посмотри на это окно».' },
  ] },
  { title: 'Голос и микрофон', draft: '', files: [], messages: [
    { author: 'Вы', text: 'Где проверить микрофон?' },
    { author: 'Капри', text: 'Открой «Главная → Слух» и нажми «Тест».' },
  ] },
];
let topic = topics[0];

function renderTopics() {
  const query = topicSearch.value.trim().toLocaleLowerCase('ru');
  const filtered = topics.filter(item => item.title.toLocaleLowerCase('ru').includes(query));
  topicList.replaceChildren(...filtered.map(item => {
    const button = makeButton(item.title, 'row', () => {
      topic = item;
      renderDialogue();
      topicList.querySelector('[aria-current]')?.focus();
    });
    if (item === topic) button.setAttribute('aria-current', 'true');
    return button;
  }));
  if (!filtered.length) topicList.append(node('p', 'topic-empty', 'Совпадений нет.'));
}

function renderTranscript() {
  transcript.replaceChildren(...topic.messages.map(entry => {
    const item = node('article', 'message');
    item.append(node('h2', '', entry.author), node('p', '', entry.text));
    if (entry.files?.length) item.append(node('small', '', entry.files.join(' · ')));
    return item;
  }));
  if (!topic.messages.length) transcript.append(node('p', 'empty-conversation', 'Напишите сообщение, чтобы начать беседу.'));
  if (topic.run) transcript.append(node('p', 'empty-conversation', 'Капри отвечает…'));
  if (topic.stopped) transcript.append(node('p', 'empty-conversation', 'Ответ остановлен.'));
  transcript.scrollTop = transcript.scrollHeight;
}

function renderAttachments() {
  attachments.replaceChildren(...topic.files.map((filename, index) => {
    const entry = node('div');
    const remove = makeButton('×', 'console-button', () => {
      topic.files.splice(index, 1);
      renderAttachments();
      updateComposer();
    });
    remove.setAttribute('aria-label', 'Убрать ' + filename);
    entry.append(node('span', '', filename), remove);
    return entry;
  }));
  attachments.hidden = !topic.files.length;
}

function updateComposer() {
  send.textContent = topic.run ? 'Остановить' : 'Отправить';
  send.disabled = !topic.run && !topic.draft.trim() && !topic.files.length;
}

function renderDialogue() {
  topicTitle.textContent = topic.title;
  message.value = topic.draft;
  renderTopics();
  renderTranscript();
  renderAttachments();
  updateComposer();
}

function showChatMode(mode) {
  dialogue.hidden = mode !== 'dialogue';
  chatContext.hidden = mode !== 'dialogue';
  chatCode.hidden = mode !== 'code';
  for (const button of chatTabs.children) {
    const active = button.dataset.chatMode === mode;
    button.tabIndex = active ? 0 : -1;
    if (active) { button.setAttribute('aria-current', 'page'); button.focus(); }
    else button.removeAttribute('aria-current');
  }
}

for (const button of chatTabs.children) button.addEventListener('click', () => showChatMode(button.dataset.chatMode));
chatTabs.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  showChatMode(dialogue.hidden ? 'dialogue' : 'code');
});
document.querySelector('#topics-toggle').addEventListener('click', event => {
  const panel = document.querySelector('#topics');
  panel.hidden = !panel.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
  dialogue.dataset.topics = panel.hidden ? 'closed' : 'open';
});
document.querySelector('#new-topic').addEventListener('click', () => {
  topic = { title: 'Новый диалог', draft: '', files: [], messages: [] };
  topics.unshift(topic);
  topicSearch.value = '';
  renderDialogue();
  message.focus();
});
topicSearch.addEventListener('input', renderTopics);
message.addEventListener('input', () => { topic.draft = message.value; updateComposer(); });
message.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!send.disabled && !topic.run) composer.requestSubmit();
});

composer.addEventListener('submit', event => {
  event.preventDefault();
  const activeTopic = topic;
  if (activeTopic.run) {
    clearTimeout(activeTopic.run);
    activeTopic.run = null;
    activeTopic.stopped = true;
    renderDialogue();
    return;
  }
  const text = activeTopic.draft.trim();
  if (!text && !activeTopic.files.length) return;
  if (!activeTopic.messages.length) activeTopic.title = (text || activeTopic.files[0]).slice(0, 42);
  activeTopic.messages.push({ author: 'Вы', text, files: activeTopic.files });
  activeTopic.draft = '';
  activeTopic.files = [];
  activeTopic.stopped = false;
  activeTopic.run = setTimeout(() => {
    activeTopic.run = null;
    activeTopic.messages.push({ author: 'Капри', text: 'Это демонстрационный ответ Капри.' });
    if (topic === activeTopic) renderDialogue();
  }, 1800);
  renderDialogue();
  message.focus();
});

document.querySelector('#attach').addEventListener('click', () => files.click());
files.addEventListener('change', () => {
  topic.files.push(...[...files.files].map(file => file.name));
  files.value = '';
  renderAttachments();
  updateComposer();
});
for (const id of ['web', 'dictate']) {
  document.querySelector('#' + id).addEventListener('click', event => {
    const button = event.currentTarget;
    const enabled = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(enabled));
    if (id === 'dictate') message.placeholder = enabled ? 'Диктовка · режим макета' : 'Напишите Капри…';
  });
}
document.querySelector('#effort').addEventListener('click', () => {
  const group = choiceGroup(responseLevel, value => {
    values.set(responseLevel, value);
    document.querySelector('#effort-value').textContent = value;
    closeModal();
  });
  showModal('Уровень ответа', group, group.querySelector('[aria-pressed="true"]'));
});

const codeFile = document.querySelector('#code-file');
const codeEditor = document.querySelector('#code-editor');
const codeInput = document.querySelector('#code-input');
const codeStatus = document.querySelector('#code-status');
document.querySelector('#open-code').addEventListener('click', () => codeFile.click());
codeFile.addEventListener('change', async () => {
  const selected = codeFile.files[0];
  if (!selected) return;
  try {
    codeEditor.value = await selected.text();
    document.querySelector('#code-filename').textContent = selected.name;
    codeStatus.textContent = '';
  } catch {
    codeStatus.textContent = 'Не удалось открыть файл.';
  }
  codeFile.value = '';
});
document.querySelector('#code-request').addEventListener('submit', event => {
  event.preventDefault();
  if (codeInput.value.trim()) codeStatus.textContent = 'Задача принята в демонстрационном режиме.';
  else codeInput.focus();
});

showWorkspace(window.location.hash.slice(1));
