import { setBrandGlitter } from './brand-glitter.js';
// Her Mainframe (mainframe.js in main), laid out like her native sibling's: the MAINFRAME page with her BRAIN,
// what she WATCHes and CAPRI, and the Settings page (the pill at the top) with everything else.

import { render as md } from './md.js';
import { openMicrophone } from './hear.js';
import { DEFAULT_ROLE, DEFAULT_CHARACTER } from './role.js';
import * as cp from './cpfx.js';
import { scanText } from './scanline.js';
import { icon, applyIcons } from './icons.js';
import { interactionMenu } from './interaction.js';
import { attachmentCard, mergeAttachments, splitFiles } from './chat-attachments.mjs';
import { MoodView, MOODS } from './mood-view.js';
import { installWorkspaceGestures } from './workspace-controls.js';
import { configureWindowEffects, sharpExit, windowArrival } from './window-effects.mjs';
import { closeDropdown, refreshDropdown } from './dropdown.mjs';
import { applyTheme, themeOptions } from './themes.mjs';
import { createVoiceInput } from './voice-input.mjs';
import { createBackpackDrawer } from './backpack-drawer.js';
import {installMiddleWindowDrag,frameResize} from './middle-window-drag.mjs';
import {createWindowExpansion,syncResizeFrames} from './window-expand.mjs';

const mf = window.mf;
installMiddleWindowDrag(mf);
let workspaceFileCount=0;
document.addEventListener('capri:file-count',e=>{if(workspaceFileCount===e.detail)return;workspaceFileCount=e.detail;if(s && $('crown-model-text'))$('crown-model-text').textContent=formatCrownModelLabel(s)+' · '+workspaceFileCount+' чип.';});
document.addEventListener('capri:navigate',e=>setPage(e.detail));
syncResizeFrames(mf);
const workspaceExpansion=createWindowExpansion({
 frame:document.querySelector('.frame'),nativeResize:true,plan:()=>mf.planWorkspace(),commit:(_,smooth)=>mf.expandWorkspace(undefined,smooth),reduced:()=>calm(),
 before:()=>closeDropdown(),
 onLayout:result=>{document.body.classList.toggle('workspace-expanded',result.expanded);document.dispatchEvent(new CustomEvent('capri:workspace-layout',{detail:{expanded:result.expanded}}));},
 after:()=>scheduleTabLayout(),onError:error=>console.error('Fullscreen transition:',error)
});
const commandsExpansion = createWindowExpansion({
  frame: document.querySelector('.frame'),
  nativeResize: true,
  plan: open => mf.planCommands(open),
  commit: (open, smooth) => mf.widenCommands(open, smooth),
  reduced: () => calm() || document.body.classList.contains('workspace-expanded'),
  after: scheduleTabLayout,
});
let windowTransition = Promise.resolve();
let workspaceTogglePending = false;
function toggleWorkspace() {
  if (workspaceTogglePending) return;
  workspaceTogglePending = true;
  windowTransition = windowTransition.then(() => workspaceExpansion()).finally(() => {
    workspaceTogglePending = false;
  });
}
let commandResizeVersion = 0;
function resizeCommands(open) {
  const version = ++commandResizeVersion;
  windowTransition = windowTransition.then(() => {
    if (version === commandResizeVersion) return commandsExpansion(open);
  });
}
document.addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();if(!e.repeat)toggleWorkspace();}});
document.querySelector('.bar-brand').addEventListener('dblclick',e=>{if(e.button!==0||e.target.closest('button,input,a'))return;e.preventDefault();toggleWorkspace();});
const $ = (id) => document.getElementById(id);

const T = {
  en: {
    idle: 'Chat closes after', idles: [[30, '30 s of silence'], [60, '1 min of silence'], [120, '2 min of silence'], [300, '5 min of silence'], [0, 'never']],
    memory: 'Her memory', memoryN: (n) => `${n} messages`, memoryHint: 'How many of your last messages she has in mind. More: she forgets less but answers a little slower. What goes out of mind is kept in short in her long memory.',
    tabLog: 'Log', logTitle: 'What she thinks and does', liveNow: 'Thinking now', liveSec: 's', liveIdle: 'Not thinking right now. Ask her something and watch.', history: 'History', logHint: 'Every message: how she took it (a plain command done at once, or her brain), what her brain said to itself, each tool and its result, her answer. Kept by day, two weeks.', logNone: 'Nothing yet today. Ask her something.', logOpen: 'Open today’s log', logFolder: 'All logs', logClear: 'Clear', logKinds: { you: 'you', plan: 'plan', think: 'thinks', tool: 'does', result: 'result', note: 'nudge', say: 'says', error: 'error' },
    tabAi: 'AI', aiTitle: 'Who thinks for her', aiHint: 'Her own brain and local servers run on this PC, free. Online services are smarter or quicker and need a key (Groq and Gemini have a free tier). Keys stay on this PC, encrypted.',
    aiLocal: 'on this PC', aiCustom: 'Your server', aiViaClaude: 'through Claude Code', aiKeyOk: 'key saved ✓', aiKeyNeeded: 'needs a key', aiFree: 'free tier', aiNoKey: 'no key needed',
    aiKeyTitle: (n) => `${n}: key`, aiKeyHint: 'Paste the key, it is tried before it is kept.', aiUrlHint: 'The address of any OpenAI-compatible server (…/v1), and a key if it wants one.',
    aiKeyPage: 'Get a key', aiSave: 'Check and use', aiForget: 'Forget the key', aiChecking: 'Checking…', aiOk: 'Works: she thinks with it now.', aiModel: 'Model', aiRefresh: 'Refresh', aiNoModels: 'No models yet: pick a service above, or refresh.',
    tabHear: 'Hearing', hearTitle: 'Hear my PC', hearHint: 'Light: now and then she catches a phrase of what your PC plays (one every ~20 s at most, never a queue), on this PC. Kept two days, older files deleted by themselves.',
    heardTitle: 'What she heard today', heardNone: 'Nothing yet. Turn on “Hear my PC” and play something with voices.', heardOpen: 'Open the log', heardFolder: 'All logs', heardClear: 'Clear', heardSure: 'Sure?',
    tabKeys: 'Keys', keysHint: 'Choose the shortcuts used anywhere in Windows. A key already used by another app cannot be assigned.', searchPlaceholder: 'Search settings', searchEmpty: 'Nothing found', tabRole: 'Role', role: 'Her role', roleHint: 'Who she is and plays, what she does for you. Her brain reads it first.', character: 'Her character', characterHint: 'How she talks and behaves: her mood, humour, manners.', dialogTitle: 'Dialogue and personality', roleSave: 'Save', roleReset: 'Back to hers', roleSaved: 'Saved: her next answer follows it.',
    tabChat: 'Chat', chatPlaceholder: 'Write to her…', chatSend: 'Send', you: 'You',
    chatEmpty: 'No messages yet. Write to her: she answers here, and next to her on your desktop.',
    kinds: { image: 'picture', video: 'video', audio: 'audio', pdf: 'PDF', document: 'document', spreadsheet: 'spreadsheet', slides: 'slides', text: 'text', code: 'code', archive: 'archive', program: 'program', shortcut: 'shortcut', '3d / project': 'project', folder: 'folder', file: 'file' },
    vtWait: 'Checking with Windows Defender…', vt: 'Scan for viruses', whatIs: 'What is it?', fUninstall: 'Uninstall', fRemoved: 'Program removed', fNotRemoved: 'It didn’t go by itself: Installed apps is open.', fOpen: 'Open', fRun: 'Run', fShow: 'In folder', fTrash: 'To Recycle Bin', fErase: 'Delete for good', fSure: 'Sure?', unattach: 'Remove', dropHere: 'Drop files here', dropped: 'I dropped you this.', askWhat: 'What is this file? Look inside if you can.', trashed: 'Sent to the Recycle Bin.', erased: 'Deleted for good, no Recycle Bin.', attach: 'Attach files',
    chatErr: { busy: 'She’s still answering the last one.', closed: 'She can’t talk right now: check her brain on the Mainframe tab.', stopped: 'Stopped.' },
    settings: 'Settings', back: 'Mainframe', tabMain: 'Desktop', reply: 'Her answers', replies: { short: ['Short', 'one or two sentences, to the point'], normal: ['Normal', 'a few sentences'], long: ['Detailed', 'fuller, with reasons and steps'] }, appearance: 'Look',
    brain: 'Brain', watch: 'Watch', capri: 'Capri', you: 'You', hands: 'Her hands', look: 'Look', habits: 'Behaviour', extras: 'Extras',
    refresh: 'Refresh', folder: 'Model folder', adultMode: ['18+ language', 'allows profanity and adult relationship topics'], gemmaInstall: 'Install/use Gemma Uncensored · 2.8 GB', gemmaUse: 'Use Gemma Uncensored', key: 'Key', brainHint: 'Pick one. Only one brain runs at a time.', noModels: 'no models yet',
    on: 'Running on this PC', cpu: 'Running on the processor (slower)', hybrid: 'Running on the card + processor', off: 'Starts when you talk to her', cloud: 'In the cloud',
    missing: 'Her brain isn’t downloaded yet: “Get her brain”.',
    downloading: 'Downloading {step}/{steps}: {item} · {pct}%',
    seeLabel: 'Screen access', seeOff: 'Off', seeAsked: 'Only when you ask',
    seeHint: 'Capri captures the screen only when you ask her to look at it or ask about something visible on it. The selected vision model processes that image; it is not included in other messages. Needs a model with vision.',
    eyesHands: 'She can also use your PC by herself (“open Chrome, find … and play it”): she looks at the window, clicks, types and presses keys until it’s done. Say “stop” to stop her.',
    every: (s) => (s < 60 ? `${s} s` : `${s / 60} min`), everyMin: (m) => `${m} min`,
    senseNote: (t) => `Now: ${t}`, senseOff: 'She doesn’t look at your screen. Turn “Understand screen” on and she knows what “this” means.',
    senseCost: 'Each glance is a picture for her brain: local is free, a cloud key pays per picture.',
    everyLabel: 'Every', commentEvery: 'Comments every',
    hide: 'Hide Capri', show: 'Show Capri', bring: 'Bring here', talk: 'Talk',
    name: 'Call me', save: 'Save', lang: 'Language', auto: 'Auto',
    pcControl: ['Act on my PC', 'apps, files, documents, typing, checking'], pcReact: ['React to my PC', 'battery, USB, a game, a busy processor'], fileReact: ['Notice files', 'a finished download, deleted files'], webAlways: ['Always search the internet', 'she looks things up before answering'], fullAccess: ['Fewer confirmations', 'routine edits, overwrites and closing apps; deletion, commands and screen control still ask'],
    handsHint: 'PC control enables task tools. Fewer confirmations applies to routine edits, overwrites and closing apps. Deletion, installation, arbitrary commands and screen control still require confirmation.',
    size: 'Size', sizes: [['Small', 0.45], ['Medium', 0.6], ['Large', 0.8]], theme: 'Theme', themes: themeOptions('en'),
    motion: 'Animations', motions: [['auto', 'Like Windows'], ['full', 'Full'], ['reduced', 'Reduced']],
    fps: 'Frame rate',
    uiSfx: ['Menu sounds', 'clicks and blips of this window'], uiGlitch: ['Glitches', 'the screen lags and tears now and then'],
    render: 'Drawing', renders: [['auto', 'Auto'], ['gl', 'Graphics card'], ['software', 'Processor']], restarts: '(restarts her)',
    rest: 'She rests', rests: [['auto', 'Automatic: taskbar or corner'], ['corner', 'In a corner'], ['taskbar', 'On the taskbar']], watches: 'Watches', watchNone: 'Nothing',
    toggles: {
      wander: ['Wander', 'she walks about on her own'], possess: ['Possess', 'she slips into your windows'],
      follow: ['Follow me', 'across screens'], muted: ['Mute her sounds', ''], startup: ['Start with Windows', ''],
    },
    fun: [['forget', 'Forget chats']],
    moreMenu: 'Classic menu',
    getAll: 'Get her files', quit: 'Quit Capri',
    ears: 'Hearing', earsModel: 'Her ears', mic: 'Mic', micDefault: 'default', test: 'Test',
    listen: { off: ['Off', 'she doesn’t listen'], chat: ['Chat', 'listens even when the chat is closed'], wake: ['“Hey Capri”', 'always, say her name'] },
    models: { gigaam3: ['GigaAM v3', 'Russian speech, with punctuation and text normalization'] },
    get: 'Get', using: (m) => `Hearing with: ${m}`, noEars: 'Her ears aren’t downloaded yet: pick “In the chat” and she offers them, or press Get.',
    sens: 'Sensitivity', sensList: [['low', 'Low (noisy room)'], ['normal', 'Normal'], ['high', 'High (quiet voice)']],
    pause: 'Sentence ends after', pauseList: [[0.5, '0.5 s of quiet (quickest)'], [0.6, '0.6 s'], [0.7, '0.7 s'], [0.9, '0.9 s'], [1.3, '1.3 s (slow speech)']],
    gate: ['Mic threshold', 'sounds under the line are not heard: 0 = she learns the room herself'], gateAuto: 'auto', gateHint: 'Speak at your normal voice: your voice should go well over the line, the room’s noise (a fan, the keyboard, a game) stay under it. The bar is live while this section is open.',
    speed: 'Response effort', speeds: { fast: ['Low', 'Less reasoning where the model supports it; full context'], basic: ['Medium', 'Balanced for most conversations'], heavy: ['High', 'Careful answers to complex questions'], extra: ['Extra', 'Expanded context and answer budget'], max: ['Max', 'Largest context and answer budget'] },
    clean: ['Clean up the mic', 'Windows’ echo cancelling and noise suppression'], pc: ['Hear my PC', 'videos and calls: she remembers what was said'],
    pcLast: (t) => `Last heard from the PC: “${t}”`,
  },
  ru: {
    idle: 'Чат закрывается', idles: [[30, 'через 30 с тишины'], [60, 'через 1 мин тишины'], [120, 'через 2 мин тишины'], [300, 'через 5 мин тишины'], [0, 'никогда']],
    memory: 'Её память', memoryN: (n) => `${n} сообщ.`, memoryHint: 'Сколько последних сообщений она держит в голове. Больше — меньше забывает, но отвечает чуть медленнее. То, что выпало из головы, она коротко пересказывает себе в долгую память.',
    tabLog: 'Лог', logTitle: 'О чём она думает и что делает', liveNow: 'Думает сейчас', liveSec: 'с', liveIdle: 'Сейчас ни о чём не думает. Спроси её что-нибудь — и смотри здесь.', history: 'История', logHint: 'Каждое сообщение: как она его поняла (простая команда — сразу, или мозгом), что мозг говорил себе, каждый инструмент и его результат, её ответ. Хранится по дням, две недели.', logNone: 'Сегодня пока пусто. Попроси её о чём-нибудь.', logOpen: 'Открыть лог за сегодня', logFolder: 'Все логи', logClear: 'Очистить', logKinds: { you: 'ты', plan: 'план', think: 'думает', tool: 'делает', result: 'итог', note: 'поправка', say: 'говорит', error: 'ошибка' },
    tabAi: 'ИИ', aiTitle: 'Кто думает за неё', aiHint: 'Её мозг и локальные серверы работают на этом ПК, бесплатно. Онлайн-сервисы умнее или быстрее и требуют ключ (у Groq и Gemini есть бесплатный). Ключи хранятся на этом ПК, зашифрованными.',
    aiLocal: 'на этом ПК', aiCustom: 'Свой сервер', aiViaClaude: 'через Claude Code', aiKeyOk: 'ключ есть ✓', aiKeyNeeded: 'нужен ключ', aiFree: 'есть бесплатно', aiNoKey: 'без ключа',
    aiKeyTitle: (n) => `${n}: ключ`, aiKeyHint: 'Вставьте ключ: он проверяется, прежде чем сохраниться.', aiUrlHint: 'Адрес любого OpenAI-совместимого сервера (…/v1) и ключ, если он нужен.',
    aiKeyPage: 'Где взять ключ', aiSave: 'Проверить и включить', aiForget: 'Забыть ключ', aiChecking: 'Проверяю…', aiOk: 'Работает: теперь она думает им.', aiModel: 'Модель', aiRefresh: 'Обновить', aiNoModels: 'Моделей пока нет: выберите сервис выше или обновите.',
    tabHear: 'Слух', hearTitle: 'Слышать звук ПК', hearHint: 'Облегчённо: время от времени она ловит фразу из того, что играет ПК (не чаще раза в ~20 с, без очереди), прямо на этом ПК. Хранится два дня, старые файлы удаляются сами.',
    heardTitle: 'Что она услышала сегодня', heardNone: 'Пока ничего. Включите «Слышать звук ПК» и запустите что-нибудь с голосом.', heardOpen: 'Открыть журнал', heardFolder: 'Все журналы', heardClear: 'Очистить', heardSure: 'Точно?',
    tabKeys: 'Клавиши', keysHint: 'Выберите сочетания, которые работают в любой программе. Занятое другой программой сочетание назначить нельзя.', searchPlaceholder: 'Поиск настроек', searchEmpty: 'Ничего не найдено', tabRole: 'Роль', role: 'Её роль', roleHint: 'Кто она и кого отыгрывает, что делает для вас. Её мозг читает это первым.', character: 'Её характер', characterHint: 'Как она говорит и ведёт себя: настроение, юмор, манеры.', dialogTitle: 'Диалог и личность', roleSave: 'Сохранить', roleReset: 'Вернуть её', roleSaved: 'Сохранено: следующий ответ уже по-новому.',
    tabChat: 'Чат', chatPlaceholder: 'Напишите ей…', chatSend: 'Отправить', you: 'Вы',
    chatEmpty: 'Сообщений пока нет. Напишите ей: она ответит здесь и рядом с собой на рабочем столе.',
    kinds: { image: 'картинка', video: 'видео', audio: 'аудио', pdf: 'PDF', document: 'документ', spreadsheet: 'таблица', slides: 'презентация', text: 'текст', code: 'код', archive: 'архив', program: 'программа', shortcut: 'ярлык', '3d / project': 'проект', folder: 'папка', file: 'файл' },
    vtWait: 'Проверяю Защитником Windows…', vt: 'Проверить на вирусы', whatIs: 'Что это?', fUninstall: 'Удалить программу', fRemoved: 'Программа удалена', fNotRemoved: 'Сама не удалилась — открыла «Установленные приложения».', fOpen: 'Открыть', fRun: 'Запустить', fShow: 'В папке', fTrash: 'В корзину', fErase: 'Удалить навсегда', fSure: 'Точно?', unattach: 'Убрать', dropHere: 'Бросьте файлы сюда', dropped: 'Закинул тебе вот это.', askWhat: 'Что это за файл? Загляни внутрь, если можешь.', trashed: 'Отправлено в корзину.', erased: 'Удалено навсегда, мимо корзины.', attach: 'Прикрепить файлы',
    chatErr: { busy: 'Она ещё отвечает на прошлое сообщение.', closed: 'Сейчас она не может говорить: проверьте мозг на вкладке «Мейнфрейм».', stopped: 'Остановлено.' },
    settings: 'Настройки', back: 'Мейнфрейм', tabMain: 'Рабочий стол', reply: 'Её ответы', replies: { short: ['Кратко', 'одно-два предложения, по делу'], normal: ['Обычно', 'несколько предложений'], long: ['Подробно', 'развёрнуто: причины и шаги'] }, appearance: 'Внешний вид',
    brain: 'Мозг', watch: 'Экран', capri: 'Капри', you: 'Вы', hands: 'Её руки', look: 'Внешний вид', habits: 'Поведение', extras: 'Разное',
    refresh: 'Обновить', folder: 'Папка моделей', adultMode: ['Режим 18+', 'разрешает мат и взрослые темы в разговоре'], gemmaInstall: 'Установить/включить Gemma Uncensored · 2,8 ГБ', gemmaUse: 'Включить Gemma Uncensored', key: 'Ключ', brainHint: 'Выберите один. Одновременно работает только один мозг.', noModels: 'моделей пока нет',
    on: 'Работает на этом ПК', cpu: 'Работает на процессоре (медленнее)', hybrid: 'Работает на видеокарте + процессоре', off: 'Запустится, когда заговорите', cloud: 'В облаке',
    missing: 'Мозг ещё не скачан: «Скачать мозг».',
    downloading: 'Скачиваю {step}/{steps}: {item} · {pct}%',
    seeLabel: 'Доступ к экрану', seeOff: 'Выключен', seeAsked: 'Только по запросу',
    seeHint: 'Капри делает снимок экрана, только когда ты просишь посмотреть на него или спрашиваешь о том, что на нём видно. Снимок обрабатывает выбранная модель зрения. Облачный сервис может учитывать изображение в расходе токенов.',
    eyesHands: 'Она может сама управлять ПК («открой Chrome, найди … и включи»): смотрит на окно, нажимает, печатает и жмёт клавиши, пока не сделает. Скажи «стоп», чтобы остановить.',
    every: (s) => (s < 60 ? `${s} с` : `${s / 60} мин`), everyMin: (m) => `${m} мин`,
    senseNote: (t) => `Сейчас: ${t}`, senseOff: 'Она не смотрит на экран. Включите «Понимать экран», и она поймёт, что значит «это».',
    senseCost: 'Каждый взгляд — картинка для её мозга: локальный бесплатно, облачный ключ платит за каждую.',
    everyLabel: 'Каждые', commentEvery: 'Комментарии раз в',
    hide: 'Скрыть Капри', show: 'Показать Капри', bring: 'Позвать сюда', talk: 'Говорить',
    name: 'Звать меня', save: 'Сохранить', lang: 'Язык', auto: 'Авто',
    pcControl: ['Управлять ПК', 'приложения, файлы, документы, печать, проверка'], pcReact: ['Реагировать на ПК', 'батарея, флешка, игра, нагрузка'], fileReact: ['Замечать файлы', 'скачался файл, удалили файлы'], webAlways: ['Всегда искать в интернете', 'сверяется с сетью перед ответом'], fullAccess: ['Меньше подтверждений', 'обычные правки, замена файлов и закрытие приложений; удаление, команды и экран — с подтверждением'],
    handsHint: 'Управление ПК включает инструменты действий. Упрощённые подтверждения действуют для обычных правок, замены файлов и закрытия приложений. Удаление, установка, произвольные команды и управление экраном требуют подтверждения.',
    size: 'Размер', sizes: [['Маленькая', 0.45], ['Средняя', 0.6], ['Большая', 0.8]], theme: 'Тема', themes: themeOptions('ru'),
    motion: 'Анимации', motions: [['auto', 'Как в Windows'], ['full', 'Полные'], ['reduced', 'Меньше']],
    fps: 'Кадры',
    uiSfx: ['Звуки меню', 'щелчки и сигналы этого окна'], uiGlitch: ['Помехи', 'экран иногда лагает и рвётся'],
    render: 'Отрисовка', renders: [['auto', 'Авто'], ['gl', 'Видеокарта'], ['software', 'Процессор']], restarts: '(перезапуск)',
    rest: 'Где отдыхает', rests: [['auto', 'Автоматически: панель или угол'], ['corner', 'В углу'], ['taskbar', 'На панели задач']], watches: 'Следит за', watchNone: 'Ни за чем',
    toggles: {
      wander: ['Гулять', 'ходит сама по себе'], possess: ['Озорство', 'перехватывает обычные окна; полноэкранные программы не трогает'],
      follow: ['Ходить за мной', 'по экранам'], muted: ['Без её звуков', ''], startup: ['Запуск с Windows', ''],
    },
    fun: [['forget', 'Забыть переписку']],
    moreMenu: 'Старое меню',
    getAll: 'Скачать файлы', quit: 'Выйти',
    ears: 'Слух', earsModel: 'Её уши', mic: 'Микрофон', micDefault: 'по умолчанию', test: 'Тест',
    listen: { off: ['Выкл', 'не слушает'], chat: ['В чате', 'кнопка микрофона в чате'], wake: ['«Эй, Капри»', 'всегда, позовите по имени'] },
    models: { gigaam3: ['GigaAM v3', 'русская речь, с пунктуацией и нормализацией текста'] },
    get: 'Скачать', using: (m) => `Слышит через: ${m}`, noEars: 'Уши ещё не скачаны: выберите «В чате», и она предложит, или нажмите «Скачать».',
    sens: 'Чувствительность', sensList: [['low', 'Низкая (шумно)'], ['normal', 'Обычная'], ['high', 'Высокая (тихий голос)']],
    pause: 'Конец фразы после', pauseList: [[0.5, '0,5 с тишины (быстрее всего)'], [0.6, '0,6 с'], [0.7, '0,7 с'], [0.9, '0,9 с'], [1.3, '1,3 с (медленная речь)']],
    gate: ['Порог микрофона', 'что тише черты — не слышит; 0 = сама подстраивается под комнату'], gateAuto: 'авто', gateHint: 'Скажите что-нибудь обычным голосом: голос должен уходить заметно выше черты, а шум комнаты (вентилятор, клавиатура, игра) оставаться под ней. Полоска живая, пока открыт этот раздел.',
    speed: 'Уровень раздумья', speeds: { fast: ['Low', 'Меньше рассуждений, если модель это умеет; контекст сохранён'], basic: ['Medium', 'Баланс для большинства чатов'], heavy: ['High', 'Внимательно разберёт сложное'], extra: ['Extra', 'Больше контекста и подробностей'], max: ['Max', 'Максимальный бюджет для сложных задач'] },
    clean: ['Чистить микрофон', 'подавление эха и шума Windows'], pc: ['Слышать звук ПК', 'видео и звонки: запоминает, что сказали'],
    pcLast: (t) => `Последнее со звука ПК: «${t}»`,
  },
};

const LOCAL_PROVIDERS = new Set(['capri', 'ollama', 'lmstudio', 'llamacpp']);

let s = null;
let t = T.en;
let page = 'main';
try { page = 'main'; if (!['main', 'chat', 'settings', 'timers', 'notes', 'keys', 'role'].includes(page)) page = 'main'; } catch { /* no storage */ }

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
const status = (text, kind = '') => { $('status').textContent = text || ''; $('status').className = `status ${kind}`; };

async function act(name, arg) {
  const res = await mf.act(name, arg);
  if (res.state && (res.ok || !['shortcut', 'quickBind'].includes(name))) { s = res.state; render(); }
  if (res.goto) goTo(res.goto);
  status(res.ok ? '' : res.error, res.ok ? '' : 'bad');
  return res;
}

function fill(select, options, value) {
  select.replaceChildren(...options.map(([v, label]) => new Option(label, String(v))));
  select.value = String(value);
}

function choice(options, value, onPick) {
  const sel = el('select');
  fill(sel, options, value);
  sel.onchange = () => onPick(options.find(([v]) => String(v) === sel.value)[0]);
  return sel;
}

// a switch line, as in Cyberpunk's settings: the name on the left, OFF | ON on the right (the lit one is the state)
const switchStates=new Map();
function switchLine([name,note],on,onChange){
  const checked=Boolean(on),previous=switchStates.get(name);switchStates.set(name,checked);
  return el('label',{className:'switch'+(previous!==undefined&&previous!==checked?(checked?' native-switch-on':' native-switch-off'):'')},
    el('b',{textContent:name}),note?el('small',{textContent:note}):null,
    el('input',{type:'checkbox',checked,onchange:event=>onChange(event.target.checked)}),
    el('span',{className:'seg','aria-hidden':'true'},el('i',{textContent:s?.lang==='ru'?'ВЫКЛ':'OFF'}),el('i',{textContent:s?.lang==='ru'?'ВКЛ':'ON'})));
}


const isCapriTheme = () => document.documentElement.dataset.theme === 'capri';
const field = (label, control) => el('div', { className: 'field' }, el('span', { textContent: label }), control);
const fieldWithHint = (label, note, control) => el('div', { className: 'field' }, el('span', { textContent: label }), note ? el('small', { textContent: note }) : null, control);
const set = (key) => (value) => act('set', { key, value });

// ---- Settings › Brain and downloads (v46): where her brain thinks, and every download in one place, live ----
const DLT = {
  ru: {
    head: 'Мозг на этом ПК', where: 'Где думает', dl: 'Загрузки',
    device: { auto: ['Авто', 'видеокарта, а не влезет — сама перейдёт на процессор'], gpu: ['Видеокарта', 'быстрее всего; нужна видеопамять'], hybrid: ['Видеокарта + процессор', 'часть на видеокарте, часть на процессоре: когда видеопамяти мало'], cpu: ['Процессор', 'видеокарта свободна для игр, но отвечает медленнее'] },
    now: { gpu: 'Сейчас думает на видеокарте.', hybrid: 'Сейчас думает на видеокарте и процессоре.', cpu: 'Сейчас думает на процессоре.', '': 'Мозг сейчас спит: запустится там, где выбрано, при следующем сообщении.' },
    notOwn: 'Это для её собственного мозга (Gemma 4 на ПК). Сейчас она думает через другой сервис — у него свои настройки.',
    groups: { system: 'Необходимые компоненты', brain: 'Локальные модели и движки', ears: 'Распознавание речи' },
    get: 'Скачать', resume: 'Докачать', stop: 'Стоп', remove: 'Удалить', sure: 'Точно?', have: '✓ скачано', using: 'используется', need: 'нужно', rec: 'рекомендуем', smart: 'умнее всех',
    all: 'Скачать нужное', folder: 'Открыть папку', allDone: 'Всё нужное уже скачано (остальные мозги и уши — кнопкой «Скачать» у каждого).',
    got: 'уже скачано', downloading: 'Скачиваю', unpack: 'Распаковываю…', queue: (a, b) => `шаг ${a} из ${b}`, left: 'осталось', of: 'из',
    failed: 'Не скачалось: ', stopped: 'Загрузка остановлена — нажми «Докачать», продолжит с того же места.', pull: 'Ollama скачивает',
    hint: (root) => `Сама она скачивает только нужное: движок, Gemma 4 E4B (основной мозг) и уши для твоего языка. Другие мозги и уши — кнопкой «Скачать» здесь, а выбрать мозг — на главной. Всё скачивается один раз в ${root} и работает без интернета. Прогресс виден здесь, даже если загрузку начала она сама или кнопка в чате.`,
    gb: 'ГБ', mb: 'МБ',
  },
  en: {
    head: 'Her brain on this PC', where: 'Where she thinks', dl: 'Downloads',
    device: { auto: ['Auto', 'graphics card; if it doesn’t fit, the processor by itself'], gpu: ['Graphics card', 'fastest; needs video memory'], hybrid: ['Card + processor', 'part on the card, part on the processor: for little video memory'], cpu: ['Processor', 'leaves the card free for games, answers slower'] },
    now: { gpu: 'Thinking on the graphics card now.', hybrid: 'Thinking on the card and the processor now.', cpu: 'Thinking on the processor now.', '': 'Her brain is asleep: it starts where you picked at the next message.' },
    notOwn: 'This is for her own brain (Gemma 4 on this PC). She thinks through another service right now, with settings of its own.',
    groups: { system: 'System', brain: 'Brain', ears: 'Ears' },
    get: 'Download', resume: 'Resume', stop: 'Stop', remove: 'Delete', sure: 'Sure?', have: '✓ downloaded', using: 'in use', need: 'needed', rec: 'recommended', smart: 'smartest',
    all: 'Download what’s needed', folder: 'Open the folder', allDone: 'Everything needed is here (other brains and ears: the Download button on each).',
    got: 'already', downloading: 'Downloading', unpack: 'Unpacking…', queue: (a, b) => `step ${a} of ${b}`, left: 'left', of: 'of',
    failed: 'Didn’t download: ', stopped: 'Download stopped — press “Resume” and it goes on from there.', pull: 'Ollama is fetching',
    hint: (root) => `Everything is downloaded once into ${root} and works offline. The progress shows here, also when she started it herself or from a button in her chat.`,
    gb: 'GB', mb: 'MB',
  },
};
const DL_NAMES = {
  vcredist: ['Microsoft Visual C++ Runtime — нужен мозгу и ушам', 'Microsoft Visual C++ Runtime — her brain and ears need it'],
  'engine-cpu': ['Движок для процессора (без видеокарты)', 'Processor-only engine (no graphics card)'],
  engine: ['Движок мозга (llama.cpp)', 'Brain engine (llama.cpp)'], 'gemma-e4b': ['Gemma 4 E4B — видит экран, от 6 ГБ видеопамяти', 'Gemma 4 E4B — sees, 6 GB of video memory'],
  'ears-v3': ['Уши: русский (GigaAM v3)', 'Ears: Russian (GigaAM v3)'],
};
const dlName = (id) => (DL_NAMES[id] || [id, id])[s?.lang === 'ru' ? 0 : 1];
const dlAmount = (k, bytes) => (bytes >= 1e9 ? `${(bytes / 1073741824).toFixed(1)} ${k.gb}` : `${Math.max(1, Math.round(bytes / 1048576))} ${k.mb}`);
let dlSure = null; // the item whose "Delete" was pressed once

let connectedModels = [];
let codexConnected = false;
function providerReady(provider) {
  if (!provider) return false;
  if (provider.id === 'chatgptplan') return codexConnected;
  if (provider.hasKey) return true;
  if (provider.local) return (s.local || []).some(item => item.provider === provider.id && item.model);
  return provider.id === s.provider && Boolean(s.model && s.models?.includes(s.model) && !s.modelsError);
}
let choosingCodex = false;
function renderDevice() {
  const ru = s.lang === 'ru';
  const d = s.device || { pick: 'auto', now: '', own: true };
  $('h-device').textContent = ru ? 'Локальный движок' : 'Local engine';
  const provOpts = s.providers
    .filter((p) => !p.winOnly || s.platform === 'win32')
    .map((p) => [p.id, p.id === 'capri' ? (ru ? 'Локально (Gemma 4 E4B)' : 'Local (Gemma 4 E4B)') : p.label.replace(/\s*\(.*\)$/, '').replace(/^Capri brain\s*[—–-]\s*/i, '')]);
  const devOpts = [
    ['auto', ru ? 'Авто (GPU)' : 'Auto (GPU)'],
    ['gpu', ru ? 'Видеокарта (GPU)' : 'GPU'],
    ['hybrid', ru ? 'GPU + CPU' : 'GPU + CPU'],
    ['cpu', ru ? 'Процессор (CPU)' : 'CPU'],
  ];
  const provider = s.providers.find(p => p.id === s.provider);
  const sourceChoice = choice(provOpts, choosingCodex ? 'chatgptplan' : s.provider, val => {
    choosingCodex = val === 'chatgptplan' && connectedModels.length > 0;
    if (choosingCodex) {
      renderDevice();
      return;
    }
    $('provider').value = val;
    $('provider').dispatchEvent(new Event('change'));
  });
  sourceChoice.setAttribute('aria-label', ru ? 'Источник мозга' : 'Brain source');
  for (const option of sourceChoice.options) {
    const entry = s.providers.find(p => p.id === option.value);
    option.dataset.access = providerReady(entry) ? 'ready' : 'missing';
  }
  const codex = choosingCodex || s.provider === 'chatgptplan';
  const currentModel = choosingCodex ? '' : s.model;
  const options = codex ? connectedModels.map(m => [m.id, m.label]) : (s.models || []).map(id => [id, id]);
  if (!options.some(([id]) => id === currentModel)) options.unshift(['', currentModel || (ru ? 'Выбрать модель' : 'Choose model')]);
  const modelChoice = choice(options, currentModel || '', async id => {
    if (!id) return;
    const result = await act(codex ? 'codexModel' : 'model', id);
    if (result.ok) choosingCodex = false;
    renderDevice();
  });
  modelChoice.setAttribute('aria-label', ru ? 'Модель' : 'Model');
  modelChoice.disabled = !options.some(([id]) => id);
  const access = codex ? (codexConnected ? (ru ? 'Через ChatGPT' : 'Via ChatGPT') : (ru ? 'Нет подключения' : 'Disconnected')) : provider?.keyed
    ? provider.hasKey ? (ru ? 'Ключ активен' : 'Key active') : (ru ? 'Нужен ключ' : 'Key required')
    : providerReady(provider) ? (ru ? 'Доступен' : 'Available') : (ru ? 'Нет подключения' : 'Disconnected');
  const controls = el('div', {className:'engine-controls'}, sourceChoice, modelChoice);
  const sourceRow = fieldWithHint(ru ? 'Источник мозга' : 'Brain source', access, controls);
  sourceRow.classList.add('engine-source');
  sourceRow.classList.toggle('missing-key', codex ? !codexConnected : !providerReady(provider));
  $('device').replaceChildren(
    sourceRow,
    fieldWithHint(
      ru ? 'Устройство обработки' : 'Processing device',
      ru ? 'Авто — видеокарта; при нехватке VRAM переходит на CPU.' : 'Auto uses GPU and falls back to CPU if VRAM is low.',
      choice(devOpts, d.pick, (v) => d.pick !== v && act('set', { key: 'brainDevice', value: v })),
    ),
  );
  $('device-now').textContent = '';
  $('device-now').hidden = true;
  const vision = d.vision;
  const visionText = !vision?.selected || vision.hasProjector ? ''
    : vision.fallback
      ? (ru ? `Зрение: у ${vision.selected} нет mmproj. Используется ${vision.fallback}.` : `Vision: ${vision.selected} lacks mmproj. Using ${vision.fallback}.`)
      : (ru ? `Зрение: у ${vision.selected} не найден mmproj.` : `Vision: ${vision.selected} has no matching mmproj.`);
  $('device-vision').textContent = visionText;
  $('device-vision').hidden = !visionText;
  $('h-speed').textContent = t.speed;
  $('h-speed').hidden = true;
  $('speed').hidden = false;
  $('speed').replaceChildren(
    fieldWithHint(
      ru ? 'Уровень раздумья' : 'Response effort',
      ru ? 'Low снижает раздумья только у моделей с поддержкой этой настройки. Контекст не урезается.' : 'Low reduces reasoning only on models that support it. Context stays intact.',
      choice(effortModes.map((v) => [v, t.speeds[v][0]]), s.more.chatEffort || 'basic', (v) => s.more.chatEffort !== v && act('set', { key: 'chatEffort', value: v })),
    ),
  );
  renderChatEffort();
}

const effortModes = ['fast', 'basic', 'heavy', 'extra', 'max'];
function showChatEffort(value) {
  const index = Math.max(0, Math.min(4, Math.round(Number(value))));
  const mode = effortModes[index];
  $('c-effort-title').textContent = t.speeds[mode][0];
  $('c-effort-note').textContent = t.speeds[mode][1];
  const profile = s.more.responseProfiles?.[mode];
  const ru = s.lang === 'ru';
  const effect = profile?.effort ? `${ru ? 'Рассуждение' : 'Reasoning'}: ${profile.effort}` : (ru ? 'Без управления раздумьем · контекст и ответ' : 'No reasoning control · context and answer');
  const activeModel = s.model || (ru ? 'Модель не выбрана' : 'No model selected');
  $('c-effort-model').textContent = `${activeModel} · ${effect}`;
  $('c-effort-model').title = profile ? `${ru ? 'Контекст' : 'Context'}: ${profile.context}; ${ru ? 'лимит генерации' : 'generation limit'}: ${profile.maxTokens}` : '';
  for (const [i, segment] of [...document.querySelectorAll('.effort-segments i')].entries()) { segment.style.setProperty('--segment-fill', `${Math.max(0, Math.min(1, Number(value) + 1 - i)) * 100}%`); segment.classList.toggle('current', i === index); }
  $('c-effort-range').setAttribute('aria-valuetext', t.speeds[mode][0]);
  for (const [i, button] of [...$('c-effort-stops').children].entries()) button.classList.toggle('on', i === index);
}
function renderChatEffort() {
  const index = Math.max(0, effortModes.indexOf(s.more.chatEffort || 'basic'));
  const input = $('c-effort-range');
  // State notifications must not move the thumb away from the pointer mid-gesture.
  if (input.dataset.dragging) return;
  input.value = index;
  $('c-effort-label').textContent = t.speeds[effortModes[index]][0];
  $('c-effort-toggle').title = s.lang === 'ru' ? 'Уровень ответа модели' : 'Model response effort';
  input.setAttribute('aria-label', $('c-effort-toggle').title);
  $('c-effort-panel').setAttribute('aria-label', $('c-effort-toggle').title);
  $('c-effort-stops').replaceChildren(...effortModes.map((mode, i) => el('button', { type: 'button', textContent: t.speeds[mode][0], onclick: () => { input.value = i; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); } })));
  showChatEffort(index);
}

// the bar of the download going on (or an Ollama model coming down): updated in place, a few times a second
function renderDlLive() {
  const k = DLT[s.lang] || DLT.en;
  const dl = s.dl || {};
  const live = dl.live;
  const pull = dl.pull;
  const box = $('dl-live');
  box.hidden = !live && !pull;
  if (!live && !pull) return;
  const pct = live ? live.pct || 0 : pull.pct || 0;
  $('dl-live-name').textContent = live ? `${k.downloading}: ${dlName(live.id)}` : `${k.pull}: ${pull.name}`;
  $('dl-live-pct').textContent = `${pct}%`;
  $('dl-live-bar').style.width = `${pct}%`;
  const done = live ? live.done : pull.done;
  const total = live ? live.total : pull.total;
  const sub = live?.phase === 'unpack' ? k.unpack : total ? `${dlAmount(k, done)} ${k.of} ${dlAmount(k, total)}` : '';
  $('dl-live-sub').textContent = [sub, dl.queue ? k.queue(dl.queue.step, dl.queue.steps) : ''].filter(Boolean).join(' · ');
  $('dl-live-stop').textContent = k.stop;
  // the item's own row shows the same bar
  const row = document.querySelector(`.dl-item[data-id="${live?.id}"] .meter i`);
  if (row) row.style.width = `${pct}%`;
}

function renderDownloads() {
  const k = DLT[s.lang] || DLT.en;
  const dl = s.dl || { items: [] };
  $('h-dl').textContent = k.dl;
  const busyId = dl.live?.id || dl.items.find((i) => i.busy)?.id || null;
  const rows = [];
  for (const g of ['brain', 'ears', 'system']) {
    const items = dl.items.filter((i) => i.group === g && !(g === 'system' && i.installed && !i.busy));
    if (!items.length) continue;
    const group = el('section', { className: 'dl-category' },
      el('h3', { className: 'dl-group', textContent: k.groups[g] }));
    rows.push(group);
    for (const it of items) {
      const busy = it.id === busyId;
      const tags = [it.inUse && it.installed && k.using, it.required && !it.installed && k.need, it.recommended && !it.installed && k.rec, it.smart && k.smart].filter(Boolean);
      const name = el('b', { textContent: dlName(it.id) }, ...tags.map((tg) => el('span', { className: 'tag', textContent: tg })));
      const info = it.installed ? el('small', { className: 'ok', textContent: k.have })
        : el('small', { textContent: it.partial ? `${k.got} ${dlAmount(k, it.partial)} ${k.of} ${dlAmount(k, it.size || it.bytes)}` : dlAmount(k, it.size || it.bytes) });
      const acts = el('div', { className: 'acts' });
      if (busy) acts.append(el('button', { type: 'button', className: 'danger', textContent: k.stop, onclick: () => act('dlCancel') }));
      else if (!it.installed) {
        const b = el('button', { type: 'button', className: it.recommended || it.required ? 'hot' : '', textContent: it.partial ? k.resume : k.get, onclick: () => act('dlInstall', it.id) });
        b.disabled = Boolean(busyId);
        acts.append(b);
      } else if (!it.required && !it.inUse) {
        acts.append(el('button', { type: 'button', className: dlSure === it.id ? 'danger' : '', textContent: dlSure === it.id ? k.sure : k.remove, onclick: () => {
          if (dlSure !== it.id) { dlSure = it.id; renderDownloads(); setTimeout(() => { if (dlSure === it.id) { dlSure = null; renderDownloads(); } }, 4000); return; }
          dlSure = null;
          act('dlRemove', it.id);
        } }));
      }
      const row = el('div', { className: `dl-item${busy ? ' busy' : ''}` }, name, acts, info);
      row.dataset.id = it.id;
      if (busy) row.append(el('div', { className: 'meter' }, el('i', { style: `width:${dl.live?.pct || 0}%` })));
      group.append(row);
    }
  }
  $('dl-list').replaceChildren(...rows);
  const missing = s.missing || dl.items.some((i) => (i.required || i.id === 'gemma-e4b') && !i.installed);
  $('dl-all').textContent = k.all;
  $('dl-all').disabled = Boolean(busyId) || !missing;
  $('dl-all').title = missing ? '' : k.allDone;
  $('dl-folder').textContent = k.folder;
  const failed = dl.failed ? (dl.failed.error === 'stopped' ? k.stopped : `${k.failed}${dlName(dl.failed.id)} — ${dl.failed.error}`) : '';
  $('dl-hint').textContent = failed || k.hint(dl.root || '');
  $('dl-hint').classList.toggle('bad', Boolean(failed) && dl.failed.error !== 'stopped');
  renderDlLive();
}

function goTo(where) {
  const downloads = where === 'downloads';
  if(['main','vault','chat','settings','notes','timers'].includes(where)){setPage(where);return;}
  if (!downloads && where !== 'keys') return;
  settingsCategoryTouched = true;
  setHorizontalSelection(downloads ? 'data' : 'system', downloads ? 'dl' : 'keys');
  if (page === 'settings') renderSettingsSections();
  else setPage('settings');
  if (currentSettingsLayout() === 'vertical') scrollToSettingsSection();
  else document.querySelector('main').scrollTop = 0;
}


// ---- the Mainframe page ----

function formatCrownModelLabel(state) {
  if (!state.model) return state.lang === 'ru' ? 'Нет модели' : 'No model';
  const prov = state.providers?.find((p) => p.id === state.provider);
  const rawProv = (prov?.label || state.provider || '').replace(/\s*\(.*\)$/, '').replace(/^Capri\s+brain\s*[—–-]\s*/i, '').trim();
  const rawModel = String(state.model || '').replace(/\.gguf$/i, '').replace(/^Capri\s+brain\s*[—–-]\s*/i, '').trim();
  let modelName = rawModel.includes('/') ? rawModel.split('/').pop() : rawModel;
  if (/gemma[-_\s]?4/i.test(modelName) || (state.provider === 'capri' && /gemma[-_\s]?4/i.test(prov?.label || ''))) {
    modelName = 'Gemma 4';
  } else if (!modelName || /local model/i.test(modelName)) {
    modelName = rawProv && !/^capri$/i.test(rawProv) ? rawProv : (state.lang === 'ru' ? 'Локально' : 'Local');
  }
  let target = '';
  if (LOCAL_PROVIDERS.has(state.provider)) {
    const dev = state.device?.now || state.device?.pick || 'auto';
    target = dev === 'cpu' ? 'CPU' : dev === 'hybrid' ? 'GPU+CPU' : 'GPU';
  } else {
    target = rawProv.split(/\s*[—–-]\s*/)[0].trim() || (state.lang === 'ru' ? 'Облако' : 'Cloud');
  }
  return modelName;
}

function renderBrain() {
  const capri = isCapriTheme();
  const ru = s.lang === 'ru';
  $('h-brain').textContent = capri ? (ru ? 'Мозг и модель' : 'Brain & model') : t.brain;
  const prov = s.providers.find((p) => p.id === s.provider);
  const cleanProv = (prov?.label || s.provider).replace(/\s*\(.*\)$/, '').replace(/^Capri\s+brain\s*[—–-]\s*/i, '').trim();
  const nowLabel = `${cleanProv || 'Capri'}${s.model && !cleanProv.toLowerCase().includes(s.model.toLowerCase()) ? ` · ${s.model}` : ''}`;
  const capriLocalLabel = ru ? (s.model ? `Локально (${s.model})` : 'Локально') : (s.model ? `Local (${s.model})` : 'Local');
  $('brain-now').textContent = !s.model ? (ru ? 'Модель не выбрана' : 'No model selected') :
    capri && s.provider === 'capri' ? capriLocalLabel : nowLabel;
  if ($('crown-model-text')) {
    $('crown-model-text').textContent = formatCrownModelLabel(s)+' · '+(window.capriDesktop?.fileCount ?? workspaceFileCount)+' чип.';
    $('crown-model')?.setAttribute('title', nowLabel);
  }
  const baseSub = s.brain ? t[s.brain] : ['capri', 'ollama', 'lmstudio', 'llamacpp'].includes(s.provider) ? t.on : t.cloud;
  $('brain-sub').textContent = capri && prov?.hasKey ? `${baseSub} · ${ru ? 'Ключ подключён' : 'Key connected'}` : baseSub;
  // the free, local tier lists every model on this PC, whoever runs it
  const mixed = LOCAL_PROVIDERS.has(s.provider) && (s.local || []).some(m => m.provider === s.provider);
  if (mixed) {
    const here = `${s.provider}|${s.model}`;
    const rows = s.local.map((m) => [`${m.provider}|${m.model}`, `${m.model} · ${m.tag}`]);
    if (!rows.some(([v]) => v === here)) rows.unshift([here, s.model || t.noModels]);
    fill($('model'), rows, here);
  } else {
    const empty = s.provider === 'ollama' ? (ru ? 'В Ollama нет установленных моделей' : 'No models installed in Ollama') : t.noModels;
    fill($('model'), s.models.length ? s.models.map((m) => [m, m]) : [['', s.modelsError || empty]], s.model);
  }
  $('model').dataset.mixed = mixed ? '1' : '';
  $('model').disabled = !mixed && !s.models.length;
  $('refresh').textContent = t.refresh;
  $('brain-hint').textContent = s.missing ? t.missing : t.brainHint;
  // her brain/ears fetching themselves at launch, no window of their own open: shown here too, live,
  // not only in the ticker over her head — it used to go silent on this page until it was all done
  renderBrainDl();
  fill($('provider'), s.providers.filter(p => !p.winOnly || s.platform === 'win32').map(p => [p.id, p.label]), s.provider);
  $('key').textContent = s.lang === 'ru' ? 'API-ключи' : 'API keys';
  $('brain-local').classList.toggle('on', LOCAL_PROVIDERS.has(s.provider));
  $('key').classList.toggle('on', !LOCAL_PROVIDERS.has(s.provider));
  $('local-model-row').hidden = !LOCAL_PROVIDERS.has(s.provider);
  const saved = s.providers.filter(p => p.keyed && p.hasKey);
  $('settings-api-open').textContent = ru ? 'API-ключи' : 'API keys';
  $('settings-api-open').classList.toggle('has-key', saved.length > 0);
  $('settings-api-open').title = saved.map(p => p.label).join(', ');
  for (const option of $('provider').options) {
    const provider = s.providers.find(p => p.id === option.value);
    option.dataset.meta = option.value === s.provider ? s.model || '' : provider?.hasKey ? (ru ? 'Ключ сохранён' : 'Key saved') : '';
  }
  $('key-status').textContent = s.providers.find(p => p.id === s.provider)?.hasKey ? (s.lang === 'ru' ? 'Ключ подключён' : 'Key connected') : (s.lang === 'ru' ? 'Локально или облако' : 'Local or cloud');
}

function wireChatgptAccount() {
  const login = $('settings-chatgpt-login');
  const dialog = $('chatgpt-connect-dialog');
  const next = $('chatgpt-connect-next');
  const retry = $('chatgpt-connect-retry');
  const badge = $('settings-chatgpt-plan');
  const dialogQuota = $('chatgpt-connect-quota');
  const ru = s.lang === 'ru';
  const label = (r, en) => ru ? r : en;
  const connected = label('Подключено', 'Connected');
  const paidPlans = {go:'Go', plus:'Plus', pro:'Pro', team:'Team', business:'Business',
    enterprise:'Enterprise', edu:'Edu'};
  let account = {status:'unknown'};
  let generation = 0;
  let timer;
  let audio;
  $('chatgpt-connect-title').textContent = label('Аккаунт ChatGPT', 'ChatGPT account');
  $('chatgpt-connect-close').setAttribute('aria-label', label('Закрыть', 'Close'));
  $('chatgpt-connect-notice').textContent = label(
    'Вход откроется в браузере OpenAI. Сообщения, история диалога и инструкции Капри отправляются в OpenAI через Codex и расходуют лимит аккаунта. Переписка может не появиться в истории сайта ChatGPT.',
    'Sign-in opens the OpenAI website. Messages, conversation history and Capri’s instructions are sent to OpenAI through Codex and count towards the account allowance. They may not appear in ChatGPT website history.');

  function tone(ok) {
    if (audio?.state !== 'running' || s.capri?.muted || !s.more?.sfxVol) return;
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    const at = audio.currentTime;
    oscillator.frequency.setValueAtTime(ok ? 520 : 300, at);
    oscillator.frequency.exponentialRampToValueAtTime(ok ? 780 : 180, at + .13);
    envelope.gain.setValueAtTime(.035 * s.more.sfxVol / 100, at);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + .18);
    oscillator.connect(envelope).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + .18);
  }
  let checkedAt = 0;
  function show(value, background = false) {
    account = value;
    const isConnected = value.status === 'connected';
    const changed = codexConnected !== isConnected;
    codexConnected = isConnected;
    $('account-summary-title').textContent = isConnected
      ? label('Аккаунт подключён', 'Account connected')
      : label('Не выполнен вход', 'Not signed in');
    if (isConnected) checkedAt = Date.now();
    const free = value.plan === 'free';
    const paid = Object.hasOwn(paidPlans, value.plan);
    const plan = free ? label('Бесплатный', 'Free') : (paid ? paidPlans[value.plan] : '');
    for (const card of [badge, dialogQuota]) {
      card.hidden = !isConnected;
      if (!isConnected) continue;
      const title = el('strong', {className:'chatgpt-quota__title', textContent: plan ? 'Codex · ' + plan : 'Codex'});
      const time = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
      title.append(el('small', {textContent:label('Обновлено в ', 'Updated at ') + time}));
      card.replaceChildren(title);
      for (const [minutes, period] of [[300, label('5 часов', '5 hours')], [10080, label('Неделя', 'Week')]]) {
        const quota = value.usage?.find(item => item.minutes === minutes);
        const row = el('div', {className:'chatgpt-quota__row'}, el('b', {textContent:period}));
        card.append(row);
        if (!Number.isFinite(quota?.used)) {
          row.append(el('small', {textContent:label('Нет данных', 'Unavailable')}));
          continue;
        }
        const used = Math.round(quota.used);
        const left = 100 - used;
        const remaining = label('Осталось ', 'Remaining ') + left + '%';
        const meter = el('progress', {max:100, value:left});
        meter.setAttribute('aria-label', period + ' · ' + remaining);
        const reset = new Date(quota.resetsAt * 1000);
        const resetText = quota.resetsAt && Number.isFinite(reset.getTime())
          ? label('Сброс ', 'Resets ') + reset.toLocaleString(ru ? 'ru' : 'en', {day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'}) : '';
        row.append(el('strong', {textContent:remaining}), meter,
          el('small', {textContent:label('Использовано ', 'Used ') + used + '%'}),
          el('small', {textContent:resetText}));
      }
    }
    login.textContent = isConnected ? label('Аккаунт и модель ChatGPT', 'ChatGPT account and model') :
      label('Войти через ChatGPT', 'Sign in with ChatGPT');
    const status = ({
      connected: [connected, value.maskedEmail, plan].filter(Boolean).join(' · '),
      checking: label('Проверяю подключение…', 'Checking connection…'),
      waiting: label('Заверши вход в браузере.', 'Finish signing in in your browser.'),
      error: value.message,
    })[value.status] || '';
    login.classList.toggle('has-key', isConnected);
    $('settings-chatgpt-status').textContent = status;
    $('chatgpt-connect-status').classList.toggle('saved', isConnected);
    $('chatgpt-connect-change').hidden = !isConnected;
    $('chatgpt-connect-change').textContent = label('Сменить', 'Switch');
    const models = value.models || [];
    connectedModels = models;
    if (!isConnected) choosingCodex = false;
    if (changed || s.provider === 'chatgptplan' || choosingCodex) renderDevice();
    $('chatgpt-connect-status').textContent = value.status === 'unknown' || value.status === 'signedOut'
      ? label('Подключите аккаунт ChatGPT для работы без API-ключа.', 'Connect a ChatGPT account to use it without an API key.')
      : isConnected && !models.length
      ? status + ' ' + label('Список моделей недоступен. Попробуй обновить его.', 'Model list unavailable. Try refreshing it.')
      : status;
    retry.hidden = !isConnected;
    $('chatgpt-connect-logout').hidden = !isConnected;
    retry.textContent = label('Обновить данные', 'Refresh account data');
    next.hidden = isConnected;
    next.disabled = value.status === 'checking';
    next.textContent = isConnected ? label('Использовать модель', 'Use model') : value.status === 'waiting'
      ? label('Отменить вход', 'Cancel sign-in') : label('Авторизоваться', 'Sign in');
  }
  let refreshing = false;
  async function connect(action, playSound = false, background = false) {
    const request = ++generation;
    clearTimeout(timer);
    if (action !== 'cancel' && !background) show({status:'checking'});
    const update = result => {
      if (request !== generation) return;
      show(result, background);
      if (result.status === 'checking' || result.status === 'waiting') {
        timer = setTimeout(async () => {
          try { update(await mf.codexAccount('status')); }
          catch (error) { update({status:'error', message:error.message}); }
        }, 1200);
      } else if (playSound && ['connected','error'].includes(result.status)) tone(result.status === 'connected');
    };
    try { update(await mf.codexAccount(action)); }
    catch (error) { update({status:'error', message:error.message}); }
  }
  show({status:'unknown'});
  login.onclick = () => {
    try {
      if (window.AudioContext) {
        audio ??= new AudioContext();
        void audio.resume().catch(() => {});
      }
    } catch { /* sign-in works without sound */ }
    if (login.getAttribute('aria-expanded') === 'true') return close();
    if ($('settings-api-open').getAttribute('aria-expanded') === 'true') closeApiModal();
    show(account);
    revealConnection(dialog, true);
    login.setAttribute('aria-expanded', 'true');
  };
  const logout = $('chatgpt-connect-logout');
  logout.textContent = label('Выйти', 'Sign out');
  logout.onclick = () => connect('signOut');
  $('chatgpt-connect-change').onclick = async () => {
    await connect('signOut');
    if (account.status === 'signedOut') await connect('signIn', true);
  };
  const close = () => {
    revealConnection(dialog, false);
    login.setAttribute('aria-expanded', 'false');
    if (account.status === 'waiting' || account.status === 'checking') void connect('cancel');
    login.focus({preventScroll:true});
  };
  $('chatgpt-connect-close').onclick = close;
  retry.onclick = () => connect('check', true);
  next.onclick = async () => {
    if (account.status === 'waiting') return connect('cancel');
    if (account.status !== 'connected') return connect('signIn', true);
  };
  async function refreshVisible() {
    if (refreshing || document.hidden || !s || !dialog.hidden ||
        s.provider !== 'chatgptplan' || !s.model || !login.getClientRects().length) return;
    if (account.status !== 'connected' || Date.now() - checkedAt < 60000) return;
    refreshing = true;
    try { await connect('check', false, true); } finally { refreshing = false; }
  }
  setInterval(refreshVisible, 15000);
  window.addEventListener('focus', refreshVisible);
  void mf.codexAccount('status').then(value => {
    if (!generation) show(value);
  }).catch(() => {});
}

function showSavedKey() {
  const select = $('api-provider');
  select.dataset.previous = select.value;
  for (const option of select.options) {
    if (option.value) option.dataset.access = s.providers.find(p => p.id === option.value)?.hasKey ? 'ready' : 'missing';
  }
  refreshDropdown(select);
  const provider = s.providers.find(p => p.id === $('api-provider').value);
  const saved = provider?.hasKey && !$('api-key-input').value.trim();
  const ru = s.lang === 'ru';
  $('api-modal-status').classList.toggle('saved', Boolean(saved));
  $('api-clear').hidden = !provider?.hasKey;
  $('api-key-label').textContent = (ru ? 'API-ключ ' : 'API key ') + (provider?.label || '');
  $('api-key-input').placeholder = saved ? '••••••••••••' : ru ? 'Вставьте ключ' : 'Paste API key';
  $('api-modal-status').textContent = provider?.hasKey
    ? (ru ? 'Ключ активен' : 'Key active') : (ru ? 'Не задан' : 'Not set');
  $('api-key-connect').disabled = !provider || (!saved && !$('api-key-input').value.trim());
}

function keyProvider(key) {
  if (key.startsWith('sk-or-')) return 'openrouter';
  if (key.startsWith('sk-ant-')) return 'anthropic';
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('sk-proj-') || key.startsWith('sk-svcacct-')) return 'openai';
  return null;
}
let apiOpener = null;
let apiRevision = 0;
function updateApiKey() {
  apiRevision++;
  const input = $('api-key-input');
  const select = $('api-provider');
  const detected = keyProvider(input.value.trim());
  if (input.value.trim() && (select.dataset.auto === 'true' || !select.value)) {
    select.value = detected || '';
    select.dataset.auto = 'true';
    refreshDropdown(select);
  }
  showSavedKey();
}
function bindApiDialog() {
  const input = $('api-key-input');
  input.oninput = updateApiKey;
  $('api-paste').onclick = async () => {
    const revision = apiRevision;
    try {
      const key = (await navigator.clipboard.readText()).trim();
      if (revision !== apiRevision) return;
      if (!key) throw Error();
      input.value = key;
      updateApiKey();
    } catch {
      if (revision !== apiRevision) return;
      $('api-modal-status').textContent = s.lang === 'ru' ? 'Не удалось вставить ключ. Используйте Ctrl+V.' : 'Paste the key with Ctrl+V.';
    }
    input.focus();
  };
  $('api-provider').onchange = () => {
    apiRevision++;
    if ($('api-provider').dataset.previous) input.value = '';
    $('api-url-row').hidden = $('api-provider').value !== 'custom';
    $('api-provider').dataset.auto = 'false';
    showSavedKey();
  };
  $('api-modal-close').onclick = closeApiModal;
  $('api-key-reveal').onclick = () => { const input = $('api-key-input'); input.type = input.type === 'password' ? 'text' : 'password'; $('api-key-reveal').setAttribute('aria-pressed', String(input.type === 'text')); $('api-key-reveal').setAttribute('aria-label', input.type === 'password' ? (s.lang === 'ru' ? 'Показать ключ' : 'Show key') : (s.lang === 'ru' ? 'Скрыть ключ' : 'Hide key')); input.focus(); };
  $('api-key-page').onclick = () => act('keyPage', $('api-provider').value);
  $('api-clear').onclick = async () => {
    const provider = $('api-provider').value;
    if (!provider) return;
    const result = await act('forgetKey', provider);
    if (result.ok) {
      input.value = '';
      showSavedKey();
    }
  };
  $('api-key-input').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); $('api-key-connect').click(); } };
  $('api-key-connect').onclick = async () => {
    const key = $('api-key-input').value.trim();
    const provider = $('api-provider').value;
    if (!provider || (!key && !s.providers.some(p => p.id === provider && p.hasKey))) return;
    $('api-provider').value = provider;
    const url = provider === 'custom' ? $('api-url').value.trim() : '';
    const revision = ++apiRevision;
    $('api-key-connect').disabled = true;
    $('api-modal-status').textContent = s.lang === 'ru' ? 'Проверяю ключ и загружаю список моделей…' : 'Checking key and loading models…';
    try {
      const result = await act('aiUse', { provider, key, url });
      if (revision !== apiRevision) return;
      if (!result.ok) throw Error(result.error || 'Connection failed');
      input.value = '';
      showSavedKey();
    } catch (error) {
      if (revision === apiRevision) {
        const message = String(error.message || error);
        $('api-modal-status').textContent = key ? message.replaceAll(key, '••••') : message;
      }
    } finally { if (revision === apiRevision) $('api-key-connect').disabled = false; }
  };
}

// A pending panel stays hidden until its sibling has fully collapsed.
let connectionRevision = 0;
async function revealConnection(panel, open) {
  const wrapper = panel.parentElement;
  const revision = ++connectionRevision;
  if (open) {
    const sibling = panel.id === 'api-key-modal' ? $('chatgpt-connect-dialog') : $('api-key-modal');
    const closing = sibling.parentElement.connectionAnimation;
    if (closing) await closing.finished.catch(() => {});
    if (connectionRevision !== revision) return;
  } else {
    if (panel.hidden) return;
  }
  const previous = wrapper.connectionAnimation;
  const start = wrapper.getBoundingClientRect().height;
  previous?.cancel();
  wrapper.connectionAnimation = null;
  wrapper.classList.remove('is-moving');
  panel.inert = !open;
  panel.hidden = false;
  if (open && panel.id === 'api-key-modal') $('api-key-input').focus({preventScroll:true});
  const end = open ? wrapper.getBoundingClientRect().height : 0;
  if (cp.calm() || document.hidden || start === end) {
    panel.hidden = !open;
    return;
  }
  wrapper.classList.add('is-moving');
  const animation = wrapper.animate([
    { height: start + 'px' },
    { height: end + 'px' },
  ], { duration: open ? 230 : 160, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
  wrapper.connectionAnimation = animation;
  animation.finished.then(() => {
    if (wrapper.connectionAnimation !== animation) return;
    panel.hidden = !open;
    wrapper.connectionAnimation = null;
    wrapper.classList.remove('is-moving');
    animation.cancel();
  }, () => {});
}

function openApiModal() {
  apiOpener = document.activeElement;
  if ($('settings-chatgpt-login').getAttribute('aria-expanded') === 'true') $('chatgpt-connect-close').click();
  const modal = $('api-key-modal');
  const providers = s.providers.filter(p => p.keyed || p.id === 'custom');
  fill($('api-provider'), [['', s.lang === 'ru' ? 'Автоопределение' : 'Auto-detect'], ...providers.map(p => [p.id, p.label])], '');
  apiRevision++;
  const saved = providers.find(p => p.id === s.provider) || providers.find(p => p.hasKey) || providers[0];
  $('api-provider').value = saved?.id || '';
  $('api-provider').dataset.auto = 'true';
  $('api-key-connect').disabled = true;
  const ru = s.lang === 'ru';
  $('api-modal-title').textContent = ru ? 'API-ключи провайдеров' : 'Provider API keys';
  $('api-key-label').textContent = ru ? 'API-ключ' : 'API key';
  $('api-provider-label').textContent = ru ? 'Источник мозга' : 'Brain source';
  $('api-paste-label').textContent = ru ? 'Вставить' : 'Paste';
  $('api-key-input').placeholder = ru ? 'Вставьте ключ' : 'Paste API key';
  $('api-key-connect').textContent = ru ? 'Сохранить' : 'Save';
  $('api-clear').textContent = ru ? 'Очистить' : 'Clear';
  $('api-hint').textContent = ru ? 'Выберите модель в разделе «Источник мозга» ниже.' : 'Choose a model under Brain source below.';
  $('api-key-input').value = '';
  $('api-url').value = '';
  $('api-key-input').type = 'password';
  $('api-key-reveal').setAttribute('aria-pressed', 'false');
  $('api-key-reveal').setAttribute('aria-label', ru ? 'Показать ключ' : 'Show key');
  $('api-modal-close').setAttribute('aria-label', ru ? 'Закрыть' : 'Close');
  refreshDropdown($('api-provider'));
  $('api-modal-status').textContent = '';
  $('api-url-row').hidden = $('api-provider').value !== 'custom';
  $('api-key-page').hidden = true;
  showSavedKey();
  revealConnection(modal, true);
  $('settings-api-open').setAttribute('aria-expanded', 'true');
}

function closeApiModal() {
  $('settings-api-open').setAttribute('aria-expanded', 'false');
  apiRevision++;
  $('api-key-input').value = '';
  revealConnection($('api-key-modal'), false);
  (apiOpener?.isConnected ? apiOpener : $('key')).focus({preventScroll:true});
}

function renderBrainDl() {
  // (v46) any download, whoever started it: the line here, the bar and buttons in Settings › Downloads (a click goes there)
}

function renderWatch() {
  $('h-watch').textContent = t.watch;
  $('h-watch2').textContent = t.watch;
  const see = () => field(t.seeLabel, choice([['off', t.seeOff], ['asked', t.seeAsked]], s.watch.see === 'off' ? 'off' : 'asked', set('seeScreen')));
  if (isCapriTheme()) {
    const seeSel = choice([['off', t.seeOff], ['asked', t.seeAsked]], s.watch.see === 'off' ? 'off' : 'asked', set('seeScreen'));
    seeSel.setAttribute('aria-label', t.seeLabel);
    $('watch-quick').replaceChildren(seeSel);
    $('watch-quick').closest('section').hidden = false;
  } else {
    $('watch-quick').replaceChildren();
    $('watch-quick').closest('section').hidden = true;
  }
  // (v82) she watches the screen and comments on it: in your games, or all the time; how often she looks
  const ru = s.lang === 'ru';
  const models=s.watch.visionModels || [];
  const chosen=s.watch.visionModel || '';
  const selected=models.find(model=>model.name===chosen);
  const visionOptions=[['',ru?'Автоматически':'Automatic'],...models.map(model=>[model.name,`${model.name}${model.ready ? '' : (ru?' — нет mmproj':' — no mmproj')}`])];
  if (chosen && !selected) visionOptions.push([chosen,`${chosen}${ru?' — не найдена':' — not found'}`]);
  $('watch').replaceChildren(see(),
    field(ru ? 'Модель для зрения' : 'Vision model',choice(visionOptions,chosen,set('visionModel'))),
    el('p',{className:'hint',textContent: !chosen ? (ru?'Автоматически: используется выбранная модель чата, а при необходимости доступная локальная модель с mmproj.':'Automatic: use the chat model, or a local model with mmproj if needed.') : !selected ? (ru?'Выбранная модель не найдена в папке моделей.':'The selected model was not found in the models folder.') : selected.ready ? (ru?`Изображения обрабатывает ${chosen}. Для ответа может использоваться модель чата.`:`Images are processed by ${chosen}; the chat model may compose the reply.`) : (ru?`Для ${chosen} не найден совместимый файл mmproj. Выбор не переключится на другую модель автоматически.`:`No matching mmproj found for ${chosen}. Another model will not be selected automatically.`)}),
    switchLine(ru ? ['Взгляд', 'Выделение и разбор области экрана. Круговое меню или Ctrl+Shift+S.'] : ['Gaze', 'Select and analyze a screen region. Radial menu or Ctrl+Shift+S.'], s.more.snipEnabled !== false, set('snipEnabled')),
    el('div', { className: 'translation-settings' },
    switchLine(ru ? ['Кнопка перевода', 'Показывать рядом с выделенным текстом.'] : ['Translate button', 'Show beside selected text.'],
      s.more.selectionTranslateEnabled !== false, set('selectionTranslateEnabled')),
    field(ru ? 'Не показывать в программах' : 'Exclude apps', el('input', {
      type: 'text', maxLength: 4000, value: s.more.translationExclusions || '',
      placeholder: 'Code.exe, Discord.exe', onchange: e => set('translationExclusions')(e.target.value.trim()),
      onkeydown: e => { if (e.key === 'Enter') e.target.blur(); }
    })),
    field(ru ? 'Переводить на' : 'Translate to', choice(ru
      ? [['auto', 'Авто (русский → английский)'], ['ru', 'Русский'], ['en', 'Английский'], ['fr', 'Французский'], ['de', 'Немецкий'], ['es', 'Испанский'], ['ja', 'Японский'], ['zh', 'Китайский']]
      : [['auto', 'Auto (Russian → English)'], ['ru', 'Russian'], ['en', 'English'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['ja', 'Japanese'], ['zh', 'Chinese']], s.more.translateTo || 'auto', set('translateTo')))),
    el('p', { className: 'hint note', textContent: ru
      ? 'Снимки передаются модели только по запросу — например, «посмотри на экран», «что написано на экране?» или «что за ошибка на экране?». Автоматических снимков нет.'
      : 'Screen images are sent to a model only when you ask, for example “look at the screen” or “what does this error on my screen say?” There are no automatic captures.' }));
  $('watch-note').textContent = isCapriTheme()
    ? (ru ? 'Снимок экрана уходит только при обращении — без фоновой нагрузки.' : 'Screen capture is sent only when you ask — no background load.')
    : t.seeHint;
  $('watch-note2').textContent = t.eyesHands;
}

// (v60) a slider 0…100, its value beside it; set when let go (and tried right away with her test line)
function slider([name, note], value, key, { min = 0, max = 100, step = 5, unit = '%', disabled = false } = {}) {
  const show = (v) => (unit ? `${v}${unit}` : `${Number(v) > 0 ? '+' : ''}${v}`);
  const out = el('output', { textContent: show(value) });
  const inp = el('input', { type: 'range', min, max, step, value, disabled });
  inp.dataset.key = key;
  inp.oninput = () => { out.textContent = show(inp.value); };
  inp.onchange = () => act('set', { key, value: Number(inp.value) });
  return el('label', { className: 'field slider' }, el('span', { textContent: name }), note ? el('small', { textContent: note }) : null, inp, out);
}

function renderCapri() {
  const ru = s.lang === 'ru';
  $('h-capri').textContent = t.capri;
  $('conversation-permissions').replaceChildren(
    switchLine(ru ? ['Мат и крепкие выражения', 'Включает отдельный речевой режим: прямой стиль, живой мат по ситуации; выбранная личность сохраняется'] : ['Swearing and strong language', 'Enable a distinct blunt speaking style with natural profanity; keep the selected identity'], s.more.allowSwearing !== false, set('allowSwearing')),
    switchLine(ru ? ['18+', 'Взрослые темы и нейтральное описание наготы и анатомии на изображениях; ограничения модели сохраняются'] : ['18+', 'Adult topics and factual descriptions of nudity and anatomy in images; model restrictions still apply'], s.more.adultMode, set('adultMode')),
  );
  const permissions = $('conversation-permissions');
  permissions.append(el('p', { className: 'hint protocol-note', textContent: ru
    ? 'Мат и 18+ независимы и применяются со следующего ответа, включая его проверку. 18+ разрешает взрослые темы, но не меняет модель и ограничения её провайдера. Прежние ответы остаются в истории: для чистой проверки начните новый диалог.'
    : 'Swearing and 18+ are independent and apply from the next reply, including review. 18+ enables adult topics; it does not change the model or provider restrictions. Start a new conversation to test without previous replies influencing it.' }));
  $('hide').textContent = s.capri.screenHidden ? t.show : t.hide;
  $('bring').textContent = t.bring;
  $('talk').textContent = t.talk;
  if ($('h-hands-quick')) $('h-hands-quick').textContent = ru ? 'Руки на ПК' : 'PC hands';
  if ($('hands-quick-note')) $('hands-quick-note').textContent = ru ? 'Управление приложениями, файлами, окнами и браузером.' : 'Control apps, files, windows, and browser.';
  if ($('home-hands-quick')) {
    const handsSw = switchLine(t.pcControl, s.capri.pcControl, (on) => act('toggle', { key: 'pcControl', on }));
    handsSw.classList.add('is-bare');
    $('home-hands-quick').replaceChildren(handsSw);
  }
  if ($('home-open-keys')) $('home-open-keys').textContent = ru ? 'Клавиши →' : 'Hotkeys →';
  $('h-dev-modes').textContent = ru ? 'Режимы отображения' : 'Display modes';
  $('dev-display-modes').replaceChildren(
    switchLine(
      [ru ? 'Режим DVD' : 'DVD mode', ru ? 'Анимация перемещения и заставки Капри.' : 'Capri’s bouncing movement and screensaver animation.'],
      Boolean(s.capri.miniDvd), () => act('miniDvd')),
    switchLine(
      [ru ? 'Режим ЪУЪ' : 'UYU mode', ru ? 'Альтернативная анимация Капри.' : 'Capri’s alternate animation.'],
      Boolean(s.capri.miniUyu), () => act('miniUyu')),
  );
  renderHomeStage();
  $('capri-keys').textContent = ru
    ? 'Ctrl+Alt+C — свернуть/развернуть в биочип. Ctrl+Alt+Пробел — чат. F8 — остановить ответ и управление ПК. Ctrl+Alt+E — открыть выделенный текст в редакторе.'
    : 'Ctrl+Alt+C — fold/unfold into the biochip. F8 — stop the reply and PC control. Ctrl+Alt+E — edit selected text.';
}

function renderEars() {
  const h = s.hearing;
  const ru = s.lang === 'ru';
  $('h-ears').textContent = t.ears;
  $('h-ears2').textContent = t.ears;
  $('h-earsmodel').textContent = t.earsModel;
  if ($('home-ears-badge')) $('home-ears-badge').textContent = h.using ? h.using.toUpperCase() : 'GIGAAM V3';
  const listenSel = choice(['off', 'chat', 'wake', 'custom'].map((v) => [v, v === 'custom' ? (ru ? 'Своё имя' : 'Custom name') : t.listen[v][0]]), h.listen || 'off', (value) => act('set', { key: 'listen', value }));
  listenSel.setAttribute('aria-label', t.ears);
  $('listen').replaceChildren(listenSel);
  $('mic-test').textContent = t.test;
  const anyEars = Object.values(h.models).some(Boolean);
  $('ears-note').textContent = !anyEars ? t.noEars : h.using ? t.using(t.models[h.using][0]) : t.noEars;
  $('ears-models').replaceChildren(fieldWithHint(
    t.models.gigaam3[0],
    t.models.gigaam3[1],
    !h.models.gigaam3
      ? el('button', { type: 'button', textContent: t.get, onclick: () => act('downloads', 'ears-v3') })
      : el('span', { className: 'sub', textContent: ru ? 'Установлено ✓' : 'Installed ✓' }),
  ));
  renderAudioDevices();
  $('ears-tune').replaceChildren(
    field(ru ? 'Режим микрофона' : 'Microphone mode', choice(['off', 'wake', 'custom'].map((v) => [v, v === 'custom' ? (ru ? 'Своё имя' : 'Custom name') : t.listen[v][0]]), h.listen === 'chat' ? 'off' : h.listen || 'off', (value) => act('set', { key: 'listen', value }))),
    ...(h.listen === 'custom' ? [wakeWordsField(h.wakeWords || [], ru)] : []),
    gateSlider(h),
    // (v89) a quiet mic turned up, and Windows' echo cancellation on/off (off: a headset, better pickup)
    slider(s.lang === 'ru' ? ['Усиление микрофона', 'Тихий микрофон — прибавьте; хрипит или ловит шум — убавьте'] : ['Mic boost', 'A quiet mic: turn it up; distorted or noisy: turn it down'], h.boost ?? 100, 'micBoost', { min: 50, max: 400, step: 25 }),
    field(s.lang === 'ru' ? 'Чувствительность автопорога' : 'Auto threshold sensitivity', Object.assign(choice(t.sensList, h.sens, set('earsSens')), { disabled: h.gate > 0, title: h.gate > 0 ? 'Ручной порог задан выше. Поставьте 0 для автопорога.' : 'Меняет порог обнаружения речи, а не громкость записи.' })),
    field(t.pause, choice(t.pauseList, h.pause, set('earsPause'))),
    switchLine(s.lang === 'ru' ? ['Чистить микрофон', 'Подавление шума и эха. Усиление — вручную; чувствительность управляет только автопорогом.'] : ['Clean microphone', 'Noise and echo suppression; gain stays manual.'], h.clean, set('earsClean')),
  );
  $('pc-note').textContent = '';
  liveMeter();
}

// (v83) her mic's threshold: a slider over a live level bar (the room's sound right now, her threshold as a line on it),
// so you set the line where your voice is over it and the noise under it
function wakeWordsField(saved, ru) {
  let words = [...saved];
  const tags = el('div', { className: 'wake-word-tags' });
  const input = el('input', { id: 'wake-word-input', type: 'text', maxLength: 60, placeholder: ru ? 'Добавить слово…' : 'Add a phrase…' });
  input.setAttribute('aria-label', ru ? 'Введите активатор и нажмите Enter' : 'Enter a wake phrase and press Enter');
  const draw = () => tags.replaceChildren(...words.map(word => el('span', { className: 'wake-word-tag' },
    el('span', { textContent: word }),
    el('button', { type: 'button', textContent: '×', 'aria-label': `${ru ? 'Удалить' : 'Remove'} ${word}`, onclick: () => {
      words = words.filter(w => w !== word); draw(); act('set', { key: 'wakeWords', value: words });
    } }))));
  input.addEventListener('keydown', async event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    const word = input.value.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!word || words.includes(word) || words.length >= 20) return;
    words.push(word); input.value = ''; draw();
    await act('set', { key: 'wakeWords', value: words });
    const editor = document.querySelector('.wake-word-editor');
    editor?.querySelector('input')?.focus();
    const added = Array.from(editor?.querySelectorAll('.wake-word-tag') || [])
      .find(tag => tag.firstElementChild.textContent === word);
    added?.classList.add('wake-word-added');
  });
  draw();
  return el('div', { className: 'wake-words-field' },
    el('label', { htmlFor: 'wake-word-input', textContent: ru ? 'Слова-активаторы' : 'Wake phrases' }),
    el('p', { className: 'hint', textContent: ru ? 'Откликается, когда слышит одно из этих слов' : 'Responds when it hears one of these phrases' }),
    el('div', { className: 'wake-word-editor', onclick: event => { if (!event.target.closest('button')) input.focus(); } }, tags, input));
}

function gateSlider(h) {
  const value = Number(h.gate) || 0;
  const out = el('output', { textContent: value ? `${value}%` : t.gateAuto });
  const inp = el('input', { type: 'range', min: 0, max: 100, step: 1, value, id: 'gate' });
  // the live level fills the slider's own track (behind it): the thumb is the line, the sound is under or over it
  const track = el('div', { className: 'gate-track' }, el('i', { id: 'gate-level' }), inp);
  inp.oninput = () => { out.textContent = Number(inp.value) ? `${inp.value}%` : t.gateAuto; };
  inp.onchange = () => act('set', { key: 'micGate', value: Number(inp.value) });
  return el('div', { className: 'gate' },
    el('label', { className: 'field slider' }, el('span', { textContent: t.gate[0] }), el('small', { textContent: t.gate[1] }), track, out),
    el('p', { className: 'hint', textContent: t.gateHint }));
}

// the level bar under the threshold slider, live while the Hearing section is on screen
let meter = null; // { stream, ctx, raf }
function liveMeter() {
  if (document.hidden || page !== 'main') stopMicTest();
  const want = page === 'settings' && isHearingSettingsVisible() && !document.hidden && $('gate-level');
  if (!want) { stopMeter(); return; }
  const signature = JSON.stringify([s.hearing.clean, s.hearing.micId]);
  if (meter && meter.signature !== signature) stopMeter();
  if (meter) return;
  meter = { stream: null, ctx: null, raf: 0, gone: false, signature };
  const mine = meter;
  openMicrophone(s.hearing.micId, s.hearing.clean).then((stream) => {
    if (mine.gone) { stream.getTracks().forEach((tr) => tr.stop()); return; }
    mine.stream = stream;
    mine.ctx = new AudioContext();
    const an = mine.ctx.createAnalyser();
    an.fftSize = 2048;
    const hp = mine.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85;
    // (v95) the meter shows the mic as her ears get it: after the boost (moved live with its slider) and the limiter
    const amp = mine.ctx.createGain();
    const lim = mine.ctx.createDynamicsCompressor();
    lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
    mine.ctx.createMediaStreamSource(stream).connect(amp).connect(hp).connect(lim).connect(an);
    const boostNow = () => { const b = document.querySelector('input[data-key="micBoost"]'); return Math.max(0.5, Math.min(4, Number(b ? b.value : s.hearing.boost || 100) / 100)); };
    const data = new Float32Array(an.fftSize);
    let shown = 0;
    const tick = () => {
      if (mine.gone) return;
      amp.gain.value = boostNow();
      an.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const level = Math.min(100, Math.sqrt(sum / data.length) * 800); // the same scale as hear.js's meter (×8, in %)
      shown = level > shown ? level : shown * 0.85 + level * 0.15; // up at once, down smoothly
      const bar = $('gate-level');
      if (bar) { bar.style.width = `${shown.toFixed(1)}%`; bar.classList.toggle('over', shown > Number($('gate')?.value || 0) && Number($('gate')?.value) > 0); }
      mine.raf = requestAnimationFrame(tick);
    };
    tick();
  }).catch(() => { if (meter === mine) stopMeter(); });
}
function disposeMeter(session) {
  session.gone = true;
  clearTimeout(session.timer);
  cancelAnimationFrame(session.raf);
  session.stream?.getTracks().forEach(tr => tr.stop());
  session.ctx?.close().catch(() => {});
}
function stopMeter() {
  if (meter) disposeMeter(meter);
  meter = null;
}

// One device inventory for the home selector and the settings block.
let audioDevices = [];
function renderAudioDevices() {
  const ru = s.lang === 'ru', h = s.hearing;
  const row = (label, kind, key, saved) => {
    const devices = audioDevices.filter(d => d.kind === kind);
    const options = [['', ru ? 'По умолчанию (Windows)' : 'System default'], ...devices.map((d,i) => [d.deviceId, d.label || `${label} ${i+1}`])];
    if (saved && !devices.some(d => d.deviceId === saved)) options.push([saved, ru ? 'Выбранное устройство недоступно' : 'Selected device unavailable']);
    const select = choice(options, saved || '', set(key));
    select.id = 'settings-mic';
    const refresh = el('button', { className:'audio-device-refresh', type:'button', textContent:'↻', title:ru ? 'Обновить устройства' : 'Refresh devices', onclick:() => mics() });
    refresh.setAttribute('aria-label', refresh.title);
    return field(label, el('div', {className:'audio-device-choice'}, select, refresh));
  };
  $('audio-devices').replaceChildren(
    el('h3', { textContent:ru ? 'Микрофон и устройства' : 'Microphone and devices' }),
    row(ru ? 'Микрофон для распознавания голоса' : 'Speech recognition microphone', 'audioinput', 'micId', h.micId));
}
async function mics() {
  try { audioDevices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications'); }
  catch { audioDevices = []; }
  const list = audioDevices.filter(d => d.kind === 'audioinput');
  fill($('mic'), [['', `${t.mic}: ${t.micDefault}`], ...list.map((d, i) => [d.deviceId, `${t.mic}: ${d.label || `#${i + 1}`}`])], s.hearing.micId);
  renderAudioDevices();

}

// a few seconds of the mic picked, as a level bar
let testMeter = null;
function stopMicTest() {
  if (!testMeter) return;
  disposeMeter(testMeter);
  testMeter = null;
  $('meter').hidden = true;
}
async function micTest() {
  stopMicTest();
  const mine = testMeter = { raf: 0 };
  try {
    const stream = await openMicrophone(s.hearing.micId, s.hearing.clean);
    if (mine.gone) { stream.getTracks().forEach(tr => tr.stop()); return; }
    mine.stream = stream;
    mics();
    const ctx = mine.ctx = new AudioContext();
    const an = ctx.createAnalyser();
    const amp = ctx.createGain(); amp.gain.value = Math.max(.5, Math.min(4, (s.hearing.boost || 100) / 100));
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85;
    ctx.createMediaStreamSource(stream).connect(amp).connect(hp).connect(an);
    const data = new Float32Array(an.fftSize);
    $('meter').hidden = false;
    // Hidden windows can stop receiving animation frames entirely.
    mine.timer = setTimeout(stopMicTest, 4000);
    const tick = () => {
      if (mine.gone) return;
      an.getFloatTimeDomainData(data);
      const rms = Math.sqrt(data.reduce((a, x) => a + x * x, 0) / data.length);
      $('meter').firstElementChild.style.width = `${Math.min(100, rms * 400).toFixed(0)}%`;
      mine.raf = requestAnimationFrame(tick);
    };
    tick();
  } catch (err) {
    if (!mine.gone) { stopMicTest(); status(err.message, 'bad'); }
  }
}

// ---- the Settings page ----

function renderYou() {
  const m = s.more;
  $('h-you').textContent = t.you;
  $('l-name').textContent = t.name;
  $('l-lang').textContent = t.lang;
  if (document.activeElement !== $('name')) $('name').value = m.userName;
  $('name-save').textContent = t.save;
  const sel = $('lang');
  sel.replaceChildren(new Option('Русский', 'ru'), new Option('English', 'en'));
  sel.value = s.lang;
  sel.style.maxWidth = '100%';
}

function renderHands() {
  $('h-hands').textContent = t.hands;
  $('hands').replaceChildren(
    switchLine(t.pcControl, s.capri.pcControl, (on) => act('toggle', { key: 'pcControl', on })),
    ...(s.capri.pcControl ? [switchLine(t.fullAccess, s.capri.fullAccess, (on) => act('toggle', { key: 'fullAccess', on }))] : []),
    switchLine(t.pcReact, s.more.pcReact, set('pcReact')),
    ...(s.more.pcReact ? [switchLine(s.lang === 'ru' ? ['Ошибки Windows', 'вылет или зависание программы, синий экран: скажет и предложит разобраться'] : ['Windows errors', 'a program crashed or hung, a blue screen: she says so and offers to look into it'], s.more.winErrors, set('winErrors'))] : []),
    switchLine(t.fileReact, s.more.fileReact, set('fileReact')),
    switchLine(t.webAlways, s.more.webAlways, set('webAlways')),
    switchLine(s.lang === 'ru' ? ['Браузер Capri', 'Открываемые ссылки и медиа — во встроенном браузере. Выключено — браузер Windows. Для ответа в чате Capri получает поиск и тексты источников в фоне.'] : ['Capri browser', 'Open links and media in Capri. When off, use the Windows browser. Research for chat answers retrieves search results and source text in the background.'], s.more.browserOnlySearch === true, set('browserOnlySearch')),
  );
  $('hands-hint').textContent = t.handsHint;
}


function renderHomeStage() {
  const ru = s.lang === 'ru';
  if ($('home-open-chat-label')) $('home-open-chat-label').textContent = ru ? 'Открыть чат' : 'Open chat';
  else if ($('home-open-chat')) $('home-open-chat').textContent = ru ? 'Открыть чат' : 'Open chat';
  if ($('home-quick-talk')) $('home-quick-talk').textContent = t.talk;
  if ($('home-quick-bring')) $('home-quick-bring').textContent = t.bring;
  if ($('home-quick-hide')) $('home-quick-hide').textContent = s.capri.screenHidden ? t.show : t.hide;
  if ($('home-mood-label')) {
    const dom = s.mood?.dominant || 'calm';
    $('home-mood-label').textContent = moodLabel(dom);
  }
  if ($('home-hotkey-tag')) {
    const key = s.more?.shortcuts?.visible || s.keys?.hotkey || 'Ctrl+Alt+C';
    $('home-hotkey-tag').textContent = key.replaceAll('Control', 'Ctrl');
  }
}

function renderLook() {
  const m = s.more;
  const ru = s.lang === 'ru';
  $('h-look').textContent = t.look;
  const nearest = t.sizes.reduce((best, [, v]) => (Math.abs(v - m.scale) < Math.abs(best - m.scale) ? v : best), 0.6);
  $('m-look').replaceChildren(
    field(t.theme, choice(t.themes, m.theme || 'capri', set('theme'))),

    field(ru?'Стиль плеера':'Player style',choice([['classic',ru?'Осколочный':'Shards'],['vinyl',ru?'Винил':'Vinyl']],m.playerStyle||'classic',set('playerStyle'))),
    field(t.size, choice(t.sizes.map(([l, v]) => [v, l]), nearest, set('scale'))),
    field(t.fps || 'FPS', choice(['60', '30', '20', '6'].map(rate => [rate, rate + ' FPS']), m.fps || '60', set('fps'))),
    switchLine(ru ? ['Отрисовка окна', '60 FPS при перетаскивании, броске и сидении на окне'] : ['Window rendering', '60 FPS while dragging, throwing, or sitting on a window'], m.smoothWindowMotion !== false, set('smoothWindowMotion')),
    field(t.motion, choice(t.motions, m.motion, set('motion'))),
    switchLine(ru ? ['Блёстки Капри', 'Мерцание волос и редкие искры'] : ['Capri sparkles', 'Hair shimmer and occasional sparks'], m.glitterEnabled !== false, set('glitterEnabled')),
    slider(ru ? ['Количество блёсток', '100% — обычная плотность'] : ['Sparkle density', '100% is the default'], Number(m.glitterAmount ?? 100), 'glitterAmount', { max: 200, disabled: m.glitterEnabled === false }),
    switchLine(ru ? ['Эффект клика', 'Короткая вспышка под курсором'] : ['Click effect', 'A brief flash at the pointer'], m.clickEffect !== false, set('clickEffect')),
    el('h3', { textContent: ru ? 'Звуки' : 'Sounds' }),
    switchLine(t.uiSfx, cp.sfx.on, (on) => cp.sfx.set(on)),
    slider(ru ? ['Громкость звуков', 'Мягкие сигналы, движения и печать'] : ['Sound volume', 'Soft cues, movement and typing'], m.sfxVol ?? s.sfxVol ?? 70, 'sfxVol'),
    switchLine(ru ? ['Звуки открытия и закрытия', 'мягкие электронные переходы'] : ['Window sounds', 'soft electronic transitions'], cp.sfx.windowOn, on => cp.sfx.setWindow(on)),
    field(t.rest, choice(t.rests, m.rest, set('rest'))),
  );
}

function renderHabits() {
  const ru = () => s.lang === 'ru';
  const m = s.more;
  const c = s.capri;
  $('h-habits').textContent = t.habits;
  $('m-habits').replaceChildren(
    switchLine(ru()?['Плеер на рабочем столе','Скрытие также отключает автооткрытие']:['Desktop player','Hiding also disables automatic opening'],m.playerVisible,async on=>{await mf.browser(on?'player':'hide-player');}),
    switchLine(ru()?['Открывать при воспроизведении','Только в браузере Капри']:['Open on playback','Only in the Capri browser'],m.browserMiniPlayer!==false,set('browserMiniPlayer')),
    switchLine(ru()?['Закрепить поверх окон','В выключенном состоянии плеер остаётся на рабочем столе']:['Pin above windows','Otherwise the player stays on the desktop'],m.playerPinned,set('playerPinned')),
    switchLine(t.toggles.wander, c.wander, (on) => act('toggle', { key: 'wander', on })),
    switchLine(t.toggles.possess, c.possess, (on) => act('toggle', { key: 'possess', on })),
    ...(m.screens > 1 ? [switchLine(t.toggles.follow, m.follow, set('follow'))] : []),
    switchLine(t.toggles.muted, c.muted, (on) => act('toggle', { key: 'muted', on })),
    field(ru() ? 'Свёрнута в биочип' : 'Folded away', choice(ru() ? [['talk', 'Обычные замечания'], ['quiet', 'Без замечаний']] : [['talk', 'Usual remarks'], ['quiet', 'No remarks']], m.stowedTalk || 'talk', set('stowedTalk'))),
    switchLine(t.toggles.startup, m.startup, (on) => act('startup', on)),
  );
}

function renderKeys() {
  const ru = s.lang === 'ru';
  const m = s.more;
  $('h-keys').textContent = t.tabKeys;
  $('keys-hint').textContent = t.keysHint;
  $('m-keys').replaceChildren(
    ...Object.entries({ pinWindow: ru ? 'Закрепить / открепить активное окно' : 'Pin / unpin active window', visible: ru ? 'Свернуть / развернуть в биочип' : 'Fold / unfold into biochip', chat: ru ? 'Открыть чат' : 'Open chat', backpack: ru ? 'Хранилище' : 'Storage', wheel: ru ? 'Быстрое круговое меню' : 'Quick radial menu', snip: ru ? 'Взгляд: разбор области' : 'Gaze: screen region', dictate: ru ? 'Диктовка' : 'Dictation', stop: ru ? 'Остановить ответ' : 'Stop reply' }).map(([action, label]) => {
      const defaults = { pinWindow: 'Control+T', visible: 'Control+Alt+C', chat: '', backpack: 'Control+Alt+B', wheel: 'Control+Alt+R', snip: 'Control+Shift+S', dictate: 'Control+Alt+D', stop: 'F8' };
      return field(label, bindRecorder((action === 'chat' && m.shortcuts?.[action] === 'Control+Alt+Space') ? '' : (action === 'wheel' && m.shortcuts?.[action] === 'Control+Space') ? defaults[action] : m.shortcuts?.[action] || defaults[action], (key) => act('shortcut', { action, key }), ru, action === 'chat', defaults[action]));
    }),
    ...(m.backpackRoot ? [
      fieldWithHint(ru ? 'Папка Чипа данных' : 'Data Chip folder', m.backpackRoot,
        el('div', { className: 'row backpack-path-actions' },
          el('button', { type: 'button', textContent: ru ? 'Открыть' : 'Open', onclick: () => act('backpackOpenFolder') }),
          el('button', { type: 'button', textContent: ru ? 'Выбрать диск или папку…' : 'Choose drive or folder…', onclick: () => act('backpackPickFolder') }))),

    ] : []),

  );
}

function bindRecorder(current, save, ru, optional = false, resetKey = '') {
  const wrap = el('div', { className: 'bind-recorder' });
  const displayKey = key => String(key || '').replaceAll('Control', 'Ctrl')
    .replaceAll('MouseLeft', ru ? 'ЛКМ' : 'Mouse Left').replaceAll('MouseRight', ru ? 'ПКМ' : 'Mouse Right')
    .replaceAll('MouseMiddle', ru ? 'Колесо' : 'Mouse Middle').replaceAll('Mouse4', ru ? 'Боковая 1' : 'Mouse 4').replaceAll('Mouse5', ru ? 'Боковая 2' : 'Mouse 5');
  const button = el('button', { type: 'button', className: 'bind-capture', textContent: displayKey(current) || (ru ? 'Назначить' : 'Assign') });
  const warning = el('small', { className: 'bind-warning' });
  button.dataset.key = current || '';
  wrap.dataset.key = current || '';
  wrap.append(button, warning);
  let active = false;
  let suppressClick = false;
  let warningTimer = null;
  button.onclick = () => {
    if (suppressClick) { suppressClick = false; return; }
    clearTimeout(warningTimer); wrap.classList.remove('bind-error'); warning.textContent = '';
    active = true; button.textContent = ru ? 'НАЖМИТЕ КЛАВИШУ ИЛИ КНОПКУ МЫШИ…' : 'PRESS A KEY OR MOUSE BUTTON…'; button.focus();
  };
  button.onblur = () => { if (active) { active = false; button.textContent = displayKey(wrap.dataset.key) || (ru ? 'Назначить' : 'Assign'); } };
  button.onmousedown = async e => {
    if (!active) return;
    const names = ['MouseLeft', 'MouseMiddle', 'MouseRight', 'Mouse4', 'Mouse5'];
    const mouse = names[e.button];
    if (!mouse) return;
    e.preventDefault(); e.stopPropagation();
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    suppressClick = e.button === 0;
    if (suppressClick) setTimeout(() => { suppressClick = false; }, 500);
    await assign([...mods, mouse].join('+'));
  };
  button.oncontextmenu = e => { if (active) e.preventDefault(); };
  button.onkeydown = async (e) => {
    if (!active) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      await assign(resetKey);
      return;
    }
    if (e.key === 'Backspace' && optional && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      const result = await save('');
      if (result?.ok) { wrap.dataset.key = ''; button.dataset.key = ''; button.textContent = ru ? 'Назначить' : 'Assign'; active = false; }
      return;
    }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    const name = e.code === 'Space' ? 'Space' : e.code === 'Tab' ? 'Tab' : e.code === 'Enter' ? 'Enter' : e.code === 'Escape' ? 'Escape' : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit[0-9]$/.test(e.code) ? e.code.slice(5) : /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(e.code) ? e.code : ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) ? e.code.slice(5) : ['Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'Backspace'].includes(e.code) ? e.code : '';
    if (!name) return showError(ru ? 'Клавиша не поддерживается' : 'Unsupported key');
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    const key = [...mods, name].join('+');
    await assign(key);
  };
  async function assign(key) {
    const result = await save(key);
    if (!result?.ok) return showError(/already used/i.test(result?.error || '') ? (ru ? 'СОЧЕТАНИЕ УЖЕ ЗАНЯТО' : 'KEYS ALREADY IN USE') : (result?.error || (ru ? 'СОЧЕТАНИЕ НЕДОСТУПНО' : 'KEYS UNAVAILABLE')));
    clearTimeout(warningTimer); wrap.classList.remove('bind-error');
    wrap.dataset.key = key; button.dataset.key = key; button.textContent = displayKey(key); active = false; warning.textContent = ''; button.blur();
  }
  function showError(message) {
    clearTimeout(warningTimer);
    warning.textContent = `⚠ ${message}`;
    wrap.classList.add('bind-error');
    warningTimer = setTimeout(() => wrap.classList.remove('bind-error'), 3400);
  }
  return wrap;
}

function renderExtras() {
  $('h-extras').textContent = t.extras;
  $('m-fun').replaceChildren(
    ...t.fun.filter(([name]) => name !== 'forget').map(([name, label]) => el('button', { type: 'button', textContent: label, onclick: () => act(name) })));
  $('h-extras').closest('section').hidden = true;
}

const MAIN_PAGES = ['main', 'chat', 'vault', 'notes', 'settings'];
let personaTab = 'mood';
try {
  const savedPersona = localStorage.getItem('mf-persona-tab');
  if (['mood', 'memory', 'role'].includes(savedPersona)) personaTab = savedPersona;
} catch { /* no storage */ }
const calm = () => cp.calm(); // her menu's "Animations", for this window too
let tabAnimation;

function animateTab(panel, shift = 4) {
  tabAnimation?.cancel();
  tabAnimation = panel && !calm() ? panel.animate([
    { transform: `translateY(${shift}px)` },
    { transform: 'translateY(0)' },
  ], { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' }) : undefined;
}

function setPage(next) {
  if(next==='browser'){mf.browserOpen();return;}
  if (next === 'commands') {
    settingsCategory = 'commands';
    settingsCategoryTouched = true;
    syncHorizontalFromVertical('commands');
    if (page !== 'settings') setPage('settings');
    else { renderSettingsSections(); showSettingsSelection(); }
    return;
  }
  if (next === 'keys') { goTo('keys'); return; }
  if (next === 'role') {
    personaTab = 'role';
    try { localStorage.setItem('mf-persona-tab', personaTab); } catch { /* no storage */ }
    next = 'notes';
    if (page === 'notes') { renderPageVisibility(); return; }
  }
  if ((!MAIN_PAGES.includes(next) && next !== 'timers') || next === page) return;
  closeDropdown();
  cp.sfx.tab();
  if(next!=='settings'&&commandTabOpen){resizeCommands(false);commandTabOpen=false;}
  page = next;
  mf.reportPage?.(page);
  try { localStorage.setItem('mf-page', page); } catch { /* no storage */ }
  renderTabs();
  const activeTab = $('main-tabs')?.querySelector(`.tab[data-page="${page}"]`);
  if (activeTab) {
    const list = $('main-tabs');
    const tabRect=activeTab.getBoundingClientRect(),listRect=list.getBoundingClientRect();
    if(tabRect.left<listRect.left+4)list.scrollLeft+=tabRect.left-listRect.left-4;
    else if(tabRect.right>listRect.right-4)list.scrollLeft+=tabRect.right-listRect.right+4;
  }
  renderPageVisibility();
  if (page === 'settings') {
    renderSettingsSections();
    if (isExtensionsSettingsVisible()) renderExtensions();
  }
  if (page === 'main') renderHomeStage();
  onChatPage();
  liveMeter();
  animateTab(document.querySelector(`.page[data-page="${page}"]:not([hidden])`));
}

// Shared gentle concave parabola across Q, tabs, E, pill glow, and bottom curve line
function arcMetrics() {
  const row = $('tabs')?.querySelector('.tabs__row');
  const prev = row?.querySelector('.key.prev');
  const next = row?.querySelector('.key.next');
  const list = $('main-tabs');
  if (!row || !prev || !next || !list || !row.offsetWidth) return null;

  const leftEdge = prev.offsetLeft;
  const rightEdge = next.offsetLeft + next.offsetWidth;
  const spanW = Math.max(200, rightEdge - leftEdge);
  const centerX = (leftEdge + rightEdge) / 2;
  const sag = window.innerWidth <= 860 ? 3.5 : 5.5;

  const sample = (x) => {
    const u = Math.max(-1.05, Math.min(1.05, (x - centerX) / (spanW / 2)));
    const y = sag * (1 - u * u);
    const deg = -Math.atan((4 * sag * u) / spanW) * (180 / Math.PI);
    const scale = 1 + 0.015 * (1 - u * u);
    return { u, y, deg, scale };
  };

  return { row, prev, next, list, spanW, sag, sample };
}

function layoutTabArc(targetPage = page) {
  // Capri uses flat tabs: measure only the active tab, with no character-by-character geometry work.
  if (isCapriTheme()) { moveMainTabPill(targetPage); return; }

  const m = arcMetrics();
  if (!m) return;
  const { row, prev, next, list, spanW, sag, sample } = m;
  for (const keyBtn of [prev, next]) {
    const p = sample(keyBtn.offsetLeft + keyBtn.offsetWidth / 2);
    keyBtn.style.setProperty('--arc-y', `${p.y.toFixed(2)}px`);
    keyBtn.style.setProperty('--arc-rot', `${p.deg.toFixed(2)}deg`);
  }

  const listLeft = list.offsetLeft;
  for (const b of list.querySelectorAll('button.tab')) {
    const tabCenterX = listLeft + b.offsetLeft + b.offsetWidth / 2;
    const tb = sample(tabCenterX);
    b.style.setProperty('--arc-y', `${tb.y.toFixed(2)}px`);
    b.style.setProperty('--arc-rot', `${tb.deg.toFixed(2)}deg`);
    b.style.setProperty('--arc-scale', tb.scale.toFixed(4));

    const tabHalfW = b.offsetWidth / 2;
    for (const ch of b.querySelectorAll('.tab-ch')) {
      const dx = ch.offsetLeft + ch.offsetWidth / 2 - tabHalfW;
      const chSample = sample(tabCenterX + dx);
      const localDy = -sag * ((dx / (spanW / 2)) ** 2);
      const localRot = chSample.deg - tb.deg;
      ch.style.transform = `translate3d(0, ${localDy.toFixed(2)}px, 0) rotate(${localRot.toFixed(2)}deg)`;
    }
  }

  const arcEl = row.parentElement?.querySelector('.tabs__arc');
  if (arcEl) {
    const arcW = Math.round(spanW + 32);
    const arcH = Math.ceil(sag + 8);
    const ctrlY = (2 + 2 * sag).toFixed(1);
    arcEl.style.width = `${arcW}px`;
    arcEl.style.height = `${arcH}px`;
    arcEl.innerHTML = `<svg viewBox="0 0 ${arcW} ${arcH}" preserveAspectRatio="none"><path d="M 0,2 Q ${arcW / 2},${ctrlY} ${arcW},2" fill="none" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke" /></svg>`;
  }

  moveMainTabPill(targetPage, m);
}

// Gliding cyan highlight under the chosen tab along the concave arc
function moveMainTabPill(targetPage = page, metrics = null) {
  const tabsWrap = $('main-tabs');
  const activeTab = tabsWrap?.querySelector(`.tab[data-page="${targetPage}"]`) || tabsWrap?.querySelector('.tab.on');
  const pill = $('main-tab-pill');
  if (!tabsWrap || !activeTab || !pill || !activeTab.offsetWidth) return;

  const x = activeTab.offsetLeft;
  if (document.documentElement.dataset.theme === 'capri') {
    pill.style.width = `${activeTab.offsetWidth.toFixed(1)}px`;
    pill.style.transform = `translate3d(${x.toFixed(1)}px, 0px, 0)`;
    return;
  }
  const m = metrics || arcMetrics();
  if (!m) return;
  const tabCenterX = m.list.offsetLeft + x + activeTab.offsetWidth / 2;
  const { y, deg } = m.sample(tabCenterX);

  pill.style.width = `${activeTab.offsetWidth.toFixed(1)}px`;
  pill.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${deg.toFixed(2)}deg)`;
}

let tabArcObserver = null;
let tabArcQueued = 0;
function scheduleTabLayout(){if(tabArcQueued)return;tabArcQueued=requestAnimationFrame(()=>{tabArcQueued=0;layoutTabArc();});}
function renderTabs() {
  const ru = s.lang === 'ru';
  const names = {
    main: t.tabMain,
    vault: s.lang==='ru'?'Хранилище':'Storage',
    chat: t.tabChat,
    browser: 'Браузер',
    commands: ru?'Команды':'Commands',
    settings: t.settings,
    timers: ru ? 'Таймеры' : 'Timers',
    notes: ru ? 'Личность' : 'Persona',
    keys: t.tabKeys,
    role: t.tabRole,
  };
  const tabsEl = $('tabs');
  let list = $('main-tabs');
  if (!list) {
    const key = (step) => el('button', {
      type: 'button',
      className: `key ${step < 0 ? 'prev' : 'next'}`,
      textContent: step < 0 ? 'Q' : 'E',
      onclick: () => stepPage(step),
    });
    const pill = el('span', { className: 'tabs__pill', id: 'main-tab-pill', 'aria-hidden': 'true' });
    list = el('div', { className: 'tabs__list', id: 'main-tabs' }, pill);
    const row = el('div', { className: 'tabs__row' }, key(-1), list, key(1));
    const arc = document.createElement('div');
    arc.className = 'tabs__arc';
    arc.setAttribute('aria-hidden', 'true');
    tabsEl.replaceChildren(row, arc);
    if (!tabArcObserver && typeof ResizeObserver === 'function') {
      tabArcObserver = new ResizeObserver(scheduleTabLayout);
      tabArcObserver.observe(row);
    }
  }

  const currentTabPages = [...list.querySelectorAll('button.tab')].map((b) => b.dataset.page);
  if (currentTabPages.join(',') !== MAIN_PAGES.join(',')) {
    const pill = $('main-tab-pill') || el('span', { className: 'tabs__pill', id: 'main-tab-pill', 'aria-hidden': 'true' });
    list.replaceChildren(pill, ...MAIN_PAGES.map((p) => {
      const b = el('button', { type: 'button', className: 'tab', onclick: () => setPage(p) });
      b.setAttribute('role', 'tab');
      b.dataset.page = p;
      return b;
    }));
  }

  const prevBtn = tabsEl.querySelector('.key.prev');
  const nextBtn = tabsEl.querySelector('.key.next');
  if (prevBtn) {
    prevBtn.title = ru ? 'Предыдущий раздел (Q)' : 'Previous section (Q)';
    prevBtn.setAttribute('aria-label', ru ? 'Предыдущий раздел' : 'Previous section');
  }
  if (nextBtn) {
    nextBtn.title = ru ? 'Следующий раздел (E)' : 'Next section';
    nextBtn.setAttribute('aria-label', ru ? 'Следующий раздел' : 'Next section');
  }

  for (const b of list.querySelectorAll('button.tab')) {
    const p = b.dataset.page;
    const label = names[p];
    const on = p === page;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
    if (b.dataset.label !== label) {
      b.dataset.label = label;
      b.replaceChildren(...Array.from(label, (char) => el('span', { className: 'tab-ch', textContent: char === ' ' ? '\u00a0' : char })));
    }
    b.title = label;
    b.tabIndex = on ? 0 : -1;
  }
  scheduleTabLayout();
}
function stepPage(step) {
  const i = Math.max(0, MAIN_PAGES.indexOf(page));
  setPage(MAIN_PAGES[((i + step) % MAIN_PAGES.length + MAIN_PAGES.length) % MAIN_PAGES.length]);
}

const searchText = (value) => String(value || '').toLocaleLowerCase().replaceAll('ё', 'е').trim();
function searchItems(query) {
  const ru = s.lang === 'ru';
  const names = {
    main: t.tabMain,
    vault: s.lang==='ru'?'Хранилище':'Storage',
    chat: t.tabChat,
    browser: 'Браузер',
    settings: t.settings,
    timers: ru ? 'Таймеры' : 'Timers',
    notes: ru ? 'Личность' : 'Persona',
    keys: t.tabKeys,
    role: ru ? 'Личность · Роль' : 'Persona · Role',
  };
  const seen = new Set();
  const matches = [];
  for (const [pageName, label] of Object.entries(names)) {
    if (!query || searchText(label).includes(query)) matches.push({ pageName, label, pageLabel: label, isPage: true });
  }
  for (const section of document.querySelectorAll('.page')) {
    const pageName = section.dataset.page;
    for (const node of section.querySelectorAll('h2, h3, .field > span, .switch > b, .radio > b')) {
      const label = node.textContent.trim();
      const id = `${pageName}|${label}`;
      if (!label || seen.has(id) || (query && !searchText(label).includes(query))) continue;
      seen.add(id);
      matches.push({ pageName, label, pageLabel: names[pageName] });
    }
  }
  return matches.slice(0, 12);
}
let openSearchModal = () => {};
let closeSearchModal = () => {};
function wireSearch() {
  const modal = $('search-modal');
  const scrim = $('search-modal-scrim');
  const input = $('top-search');
  const scope = $('search-scope');
  const list = $('search-results');
  let closeTimer;
  const pageItems = searchItems('').filter((item) => item.isPage);
  scope.setAttribute('aria-label', s.lang === 'ru' ? 'Раздел поиска' : 'Search section');
  scope.replaceChildren(
    el('option', { value: '', textContent: s.lang === 'ru' ? 'Все разделы' : 'All sections' }),
    ...pageItems.map((item) => el('option', { value: item.pageName, textContent: item.pageLabel })),
  );
  let activeIndex = 0;
  const syncSelection = () => {
    const items = [...list.querySelectorAll('.search-res-btn')];
    if (!items.length) { activeIndex = 0; return; }
    activeIndex = Math.max(0, Math.min(items.length - 1, activeIndex));
    items.forEach((btn, index) => {
      const selected = index === activeIndex;
      btn.classList.toggle('is-selected', selected);
      btn.toggleAttribute('data-selected', selected);
    });
    items[activeIndex]?.scrollIntoView({ block: 'nearest' });
  };
  const update = () => {
    const query = searchText(input.value);
    const matches = searchItems(query).filter((item) => !scope.value || item.pageName === scope.value);
    activeIndex = 0;
    list.replaceChildren(...(matches.length ? matches.map((item, index) => {
      const btn = el('button', {
        type: 'button', className: 'search-res-btn', onclick: () => openResult(item),
      }, el('span', { textContent: item.label }), el('small', { textContent: item.pageLabel }));
      btn.addEventListener('mouseenter', () => { activeIndex = index; syncSelection(); });
      return btn;
    })
      : [el('div', { className: 'search-empty', textContent: t.searchEmpty })]));
    syncSelection();
  };
  const open = () => {
    clearTimeout(closeTimer);
    modal.classList.remove('is-closing');
    modal.hidden = false;
    const trigger = $('open-search');
    trigger.setAttribute('aria-expanded', 'true');
    trigger.classList.remove('play');
    void trigger.offsetWidth;
    trigger.classList.add('play');
    input.value = '';
    update();
    input.focus();
  };
  const close = ({ restoreFocus = true } = {}) => {
    if (modal.hidden || modal.classList.contains('is-closing')) return;
    if (calm()) modal.hidden = true;
    else {
      modal.classList.add('is-closing');
      closeTimer = setTimeout(() => {
        modal.hidden = true;
        modal.classList.remove('is-closing');
      }, 160);
    }
    $('open-search').setAttribute('aria-expanded', 'false');
    input.value = '';
    if (restoreFocus) $('open-search')?.focus();
  };
  openSearchModal = open;
  closeSearchModal = close;
  const openResult = ({ pageName, label, isPage }) => {
    close({ restoreFocus: false });
    if (pageName === 'settings' && !isPage) {
      const root = document.querySelector('.page[data-page="settings"]');
      const target = [...(root?.querySelectorAll('h2, h3, .field > span, .switch > b, .radio > b') || [])]
        .find((node) => node.textContent.trim() === label);
      const sec = target?.closest('section[data-cat]');
      settingsCategoryTouched = true;
      settingsCategory = sec ? groupForCat(sec.dataset.cat) : 'all';
      if (sec) {
        const { primaryId, subId } = horizontalTargetForSection(sec);
        setHorizontalSelection(primaryId, subId);
      } else {
        setHorizontalSelection('data', 'all');
      }
      renderSettingsSections();
      if (isExtensionsSettingsVisible()) renderExtensions();
    } else if (pageName === 'settings') {
      settingsCategory = 'all';
      settingsCategoryTouched = true;
      setHorizontalSelection('data', 'all');
      renderSettingsSections();
    }
    if (pageName === 'notes' && !isPage && /память|заметк|memory|note/i.test(label)) {
      personaTab = 'memory';
    } else if (pageName === 'notes' && !isPage && /настроен|mood/i.test(label)) {
      personaTab = 'mood';
    }
    const changed = page !== pageName;
    if (changed) setPage(pageName);
    else if (pageName === 'notes') renderPageVisibility();
    setTimeout(() => {
      if (isPage) { document.querySelector('main').scrollTop = 0; return; }
      const root = document.querySelector(`.page[data-page="${pageName}"]`);
      const target = [...(root?.querySelectorAll('h2, h3, .field > span, .switch > b, .radio > b') || [])]
        .find((node) => node.textContent.trim() === label);
      if (!target) return;
      const row = target.closest('.field, .switch, .radio, section') || target;
      row.scrollIntoView({ block: 'center', behavior: calm() ? 'instant' : 'smooth' });
      row.tabIndex = -1;
      row.focus({ preventScroll: true });
      row.classList.add('search-hit');
      setTimeout(() => row.classList.remove('search-hit'), 1800);
    }, changed ? 190 : 0);
  };
  $('open-search').onclick = open;
  $('search-close').onclick = () => close();
  scrim.onclick = () => close();
  modal.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const controls = [...modal.querySelectorAll('button, input, select')];
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  input.addEventListener('input', update);
  scope.addEventListener('change', update);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = list.querySelectorAll('.search-res-btn');
      if (!items.length) return;
      e.preventDefault();
      activeIndex = (activeIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      syncSelection();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      (list.querySelector('.search-res-btn.is-selected') || list.querySelector('.search-res-btn'))?.click();
    }
  });
}

function renderAdvancedReply() {
  const root = $('reply-advanced'); if (!root) return;
  const ru = s.lang === 'ru';
  const modelSettings = root.querySelector('[data-llm-controls]');
  root.replaceChildren(
    ...(modelSettings ? [modelSettings] : []),
    el('p',{className:'hint',textContent:ru?'Один ответ ограничен 8000 знаками. Архив переписок не ограничен окном контекста модели.':'Replies are limited to 8000 characters. Saved conversations outlive the model context window.'}),
  );
  renderChatEffort();
}

function renderReply() {
  renderAdvancedReply();
  const ru = s.lang === 'ru';
  const now = s.more.replyLen || 'short';
  $('h-reply').textContent = t.reply;
  $('h-reply').hidden = true;
  $('reply').replaceChildren(
    fieldWithHint(
      ru ? 'Длина ответов' : 'Reply length',
      ru ? 'Кратко — 1–2 предложения; Подробно — с шагами и пояснениями.' : 'Short — 1–2 sentences; Detailed — with steps and explanations.',
      choice(['short', 'normal', 'long'].map((v) => [v, t.replies[v][0]]), now, set('replyLen')),
    ),
  );
}

// ---- the Chat page: your conversation with her; what you send here, she answers here and in her panel ----

const chat = { log: [], pending: '', live: '', busy: false, error: '', files: [], sentFiles: [] };


// Chat attachments stay pinned to the message; file operations live in Explorer.
function fileCard(f, { pending = false } = {}) {
  const remove = pending ? el('button', {
    type: 'button', textContent: '×', className: 'filechip-remove',
    title: s?.lang === 'ru' ? 'Убрать вложение' : 'Remove attachment',
    'aria-label': s?.lang === 'ru' ? 'Убрать вложение' : 'Remove attachment',
    onclick: () => { chat.files = chat.files.filter((x) => x.path !== f.path); renderFiles(); },
  }) : null;
  const labels = s?.lang === 'ru'
    ? {open:'Открыть медиа', show:'Показать в папке', file:'Файл'}
    : {open:'Open media', show:'Show in folder', file:'File'};
  return attachmentCard(f, mf, labels, [remove]);
}
function renderFiles() {
  $('c-files').replaceChildren(...chat.files.map((f) => fileCard(f, { pending: true })));
  $('c-files').hidden = !chat.files.length;
}

async function addFiles(infos) {
  chat.files = mergeAttachments(chat.files, infos);
  renderFiles();
}

async function loadChat() {
  chat.log = await mf.chatHistory().catch(() => chat.log);
  await Promise.all([loadThreads(),loadLog()]);
  if (page === 'chat') renderChat(true);
}
let sourceHighlightTimer;
async function openNoteSource(source) {
  if (chat.busy) throw new Error('Сначала дождитесь ответа или остановите его.');
  if (source.threadId && source.threadId !== conversations.active) {
    Object.assign(conversations, await mf.threadSwitch(source.threadId));
    shown.clear();
    tl.live = null;
    chat.pending = '';
    chat.live = '';
  }
  goTo('chat');
  await loadChat();
  const message = [...$('c-log').querySelectorAll('[data-message-id]')].find(item => item.dataset.messageId === source.id);
  if (!message) throw new Error('Исходное сообщение не найдено.');
  clearTimeout(sourceHighlightTimer);
  const previous = $('c-log').querySelector('[aria-current="location"]');
  previous?.removeAttribute('aria-current');
  previous?.classList.remove('is-source-highlight');
  message.setAttribute('aria-current', 'location');
  message.classList.remove('is-source-highlight');
  void message.offsetWidth;
  message.classList.add('is-source-highlight');
  sourceHighlightTimer = setTimeout(() => {
    message.classList.remove('is-source-highlight');
    message.removeAttribute('aria-current');
  }, 4800);
  message.tabIndex = -1;
  message.focus({ preventScroll: true });
  message.scrollIntoView({ block: 'center' });
}

const conversations = { active: '', threads: [] };
let historyMatches = new Map(), historySearchId = 0;
let chatFilter = 'all';
async function searchConversations() {
  const query = $('c-topic-search').value.trim(), id = ++historySearchId;
  if (!query) { historyMatches = new Map(); renderTopics(); return; }
  try {
    const matches = await mf.historySearch(query);
    if (id !== historySearchId) return;
    historyMatches = new Map(matches.map(item => [item.threadId, item.snippet]));
    renderTopics();
  } catch (error) { status(`Не удалось найти в истории: ${error.message}`, 'bad'); }
}
let sidebarClosed = false;
try { sidebarClosed = localStorage.getItem('mf-sidebar-closed') === '1'; } catch { /* storage unavailable */ }
function renderSidebar() {
  const ru = s?.lang === 'ru';
  document.querySelector('.chat-workspace').classList.toggle('sidebar-closed', sidebarClosed);
  $('c-sidebar').inert = sidebarClosed;
  $('c-sidebar-toggle').setAttribute('aria-expanded', String(!sidebarClosed));
  $('c-sidebar-toggle').title = ru ? (sidebarClosed ? 'Показать беседы' : 'Скрыть беседы') : (sidebarClosed ? 'Show conversations' : 'Hide conversations');
  $('c-sidebar-toggle').setAttribute('aria-label', $('c-sidebar-toggle').title);
  const active = conversations.threads.find(t => t.id === conversations.active);
  $('c-title').textContent = active?.title || (ru ? 'Новый диалог' : 'New conversation');
  $('c-subtitle').textContent = active?.updated ? new Date(active.updated).toLocaleDateString(ru ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  $('c-subtitle').title = ru ? 'Здесь история выбранного чата. Сохранённые предпочтения и заметки — на вкладке «Память».' : 'History of this chat. Persistent notes and preferences are on the Memory tab.';
}
async function loadThreads() {
  try {
    Object.assign(conversations, await mf.threads());
    renderTopics();
  } catch (error) {
    status(s?.lang === 'ru' ? `Не удалось загрузить диалоги: ${error.message}` : `Couldn't load conversations: ${error.message}`, 'bad');
  }
}
let topicsLanguage;
function renderTopics() {
  topicsLanguage = s.lang;
  renderSidebar();
  const ru = s?.lang === 'ru';
  $('c-new').textContent = ru ? '＋ Новый диалог' : '＋ New chat';
  $('c-topic-search').placeholder = ru ? 'Поиск по всей истории' : 'Search all history';
  $('c-forget').textContent = ru ? 'Забыть текущий чат' : 'Forget current chat';
  const filterLabels = ru ? { all: 'Все', excluded: 'Исключённые' } : { all: 'All', excluded: 'Excluded' };
  document.querySelectorAll('[data-chat-filter]').forEach(button => {
    button.textContent = filterLabels[button.dataset.chatFilter];
    button.classList.toggle('is-active', button.dataset.chatFilter === chatFilter);
    button.setAttribute('aria-pressed', String(button.dataset.chatFilter === chatFilter));
  });
  const query = $('c-topic-search').value.trim().toLowerCase();
  const sort = $('c-topic-sort').value;
  const dateOf = thread => Number((sort === 'created' ? thread.created : thread.updated) || thread.created || 0);
  const ordered = [...conversations.threads].sort((a, b) => (sort === 'oldest' ? 1 : -1) * (dateOf(a) - dateOf(b)));
  let previousDate = '';
  const visible = ordered.filter(thread => (!query || thread.title.toLowerCase().includes(query) || historyMatches.has(thread.id))
    && (chatFilter === 'all' || (chatFilter === 'excluded') === (thread.remember === false)));
  $('c-topic-count').textContent = query ? `${visible.length} / ${conversations.threads.length}` : `${conversations.threads.length} ${ru ? 'диалогов' : 'chats'}`;
  $('c-topics').replaceChildren(...(visible.length ? visible.map((thread) => {
    const row = el('div', { className: `chat-topic${thread.id === conversations.active ? ' is-active' : ''}${thread.remember === false ? ' is-forgotten' : thread.excludedCount ? ' has-forgotten' : ''}` });
    const open = el('button', { type: 'button', textContent: thread.title, title: thread.title, onclick: async () => {
      if (thread.id === conversations.active || chat.busy) return;
      editingMessage = null;
      Object.assign(conversations, await mf.threadSwitch(thread.id));
      shown.clear(); tl.live = null; chat.pending = ''; chat.live = ''; chat.log = await mf.chatHistory();
      renderTopics(); renderChat(true);
    } });
    const rename = el('button', { type: 'button', className: 'topic-rename', textContent: '✎', title: ru ? 'Переименовать' : 'Rename', onclick: async () => {
      const title = prompt(ru ? 'Название диалога' : 'Chat title', thread.title);
      if (title && await mf.threadRename(thread.id, title)) loadThreads();
    } });
    row.append(open, rename);
    const excluded = thread.remember === false ? (ru ? ' · Не в памяти' : ' · Excluded from memory') : thread.excludedCount ? (ru ? ` · исключено: ${thread.excludedCount}` : ` · excluded: ${thread.excludedCount}`) : '';
    const date = el('small', { className: 'topic-date', textContent: `${new Date(thread.updated || thread.created || Date.now()).toLocaleDateString(ru ? 'ru-RU' : 'en-US')} · ${thread.count || 0}${excluded}` });
    row.append(date);
    if (historyMatches.has(thread.id)) row.append(el('small', { className: 'topic-match', textContent: historyMatches.get(thread.id) }));
    row.onclick = event => { if (!event.target.closest('button')) open.click(); };
    row.oncontextmenu = (e) => {
      e.preventDefault();
      document.querySelector('.topic-menu')?.remove();
      const menu = el('div', { className: 'topic-menu' });
      const close = () => menu.remove();
      const renameButton = el('button', { type: 'button', textContent: ru ? 'Переименовать' : 'Rename', onclick: () => {
        const input = el('input', { value: thread.title, maxLength: 60 });
        const save = el('button', { type: 'button', textContent: ru ? 'Сохранить' : 'Save', onclick: async () => { await mf.threadRename(thread.id, input.value); close(); loadThreads(); } });
        menu.replaceChildren(input, save); input.focus();
      } });
      const memoryButton = el('button', { type: 'button', textContent: ru ? (thread.remember === false ? 'Вернуть в память' : 'Вычеркнуть из памяти') : (thread.remember === false ? 'Remember this chat' : 'Exclude from memory'), onclick: async () => {
        try { if (await mf.threadMemory(thread.id)) { await loadThreads(); close(); } }
        catch (error) { status(ru ? `Не удалось изменить память: ${error.message}` : `Couldn't change memory: ${error.message}`, 'bad'); }
      } });
      menu.append(el('small', { textContent: `${ru ? 'Создан' : 'Created'}: ${new Date(thread.created || thread.updated).toLocaleString()}` }), renameButton, memoryButton,
        el('button', { type: 'button', className: 'danger', textContent: ru ? 'Забыть переписку' : 'Forget conversation', onclick: async () => {
          if (chat.busy) return;
          try {
            if (await mf.threadForget(thread.id)) { chat.log = await mf.chatHistory(); shown.clear(); await loadThreads(); renderChat(); }
          } catch (error) { status(ru ? `Не удалось удалить диалог: ${error.message}` : `Couldn't forget conversation: ${error.message}`, 'bad'); }
          close();
        } }));
      document.body.append(menu);
      menu.style.left = `${Math.min(e.clientX, innerWidth - 230)}px`;
      menu.style.top = `${Math.max(8, Math.min(e.clientY, innerHeight - menu.offsetHeight - 8))}px`;
      setTimeout(() => document.addEventListener('click', (event) => { if (!menu.contains(event.target)) close(); }, { once: true }), 0);
    };
    rename.onclick = (e) => { e.preventDefault(); row.dispatchEvent(new MouseEvent('contextmenu', { clientX: e.clientX, clientY: e.clientY, bubbles: true })); };
    const dateLabel = new Date(dateOf(thread) || Date.now()).toLocaleDateString(ru ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' });
    const fragment = document.createDocumentFragment();
    if (dateLabel !== previousDate) fragment.append(el('div', { className: 'topic-date-group', textContent: dateLabel }));
    previousDate = dateLabel;
    fragment.append(row);
    return fragment;
  }) : [el('p', { className: 'chat-topics-empty', textContent: query ? (ru ? 'Совпадений нет. Попробуйте другое слово.' : 'No matches. Try another word.') : (ru ? 'Здесь пока нет диалогов.' : 'No chats yet.') })]));
}

// on the Chat page the Mainframe stays open when you click elsewhere (you may be watching her do something)
function onChatPage() {
  if (page === 'hear') loadHeard();
  const on = page === 'chat';
  mf.pin(on);
  document.querySelector('.frame').classList.toggle('chatting', on);
  if (on) {
    loadChat();
    requestAnimationFrame(() => { if (page === 'chat' && !$('code-editor').matches(':focus')) $('c-input').focus(); });
  }
}

// (v82) one message: who and when, then what was said — hers with its marks shown as they mean (code in a block with a
// copy button, lists, bold: md.js), yours as you typed it. No text yet (she's still thinking): three dots.
function bubble(role, content, extra = '', at = 0, sources = []) {
  const { text, files } = role === 'user' ? splitFiles(content) : { text: content, files: [] };
  const ru = s?.lang === 'ru';
  const body = el('div', { className: 'bub' });
  if (role === 'user') body.textContent = text;
  else if (text) body.append(md(text, { copyLabel: ru ? ['Копировать', 'Скопировано'] : ['Copy', 'Copied'] }));
  else { body.classList.add('typing'); body.append(el('i'), el('i'), el('i')); }
  const links = role === 'user' ? [] : sources
    .filter((src) => src && /^https?:\/\//i.test(String(src.url || '')))
    .slice(0, 6)
    .map((src) => {
      let label = String(src.title || src.url).trim();
      try { label = label || new URL(src.url).hostname; } catch { /* keep raw */ }
      label = label.length > 64 ? `${label.slice(0, 61)}…` : label;
      const link = el('a', { href: '#', title: src.url, textContent: label, onclick: (e) => { if (e.button === 0) { e.preventDefault(); mf.openUrl?.(src.url); } } });
      link.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); mf.openUrl?.(src.url); } });
      return link;
    });
  return el('div', { className: `msg is-${role}${extra}` },
    el('b', { textContent: `${role === 'user' ? t.you : 'Capri'}${at ? ` · ${new Date(at).toLocaleDateString('ru-RU')} · ${hhmm(at)}` : ''}` }),
    text || role !== 'user' ? body : null,
    files.length ? el('div', {className:'chat-attachment-list'}, ...files.map(f => fileCard(f))) : null,
    links.length ? el('details', { className: 'sources' }, el('summary', { textContent: `${ru ? 'Источники' : 'Sources'} (${links.length})` }), ...links) : null);
}

// ---- the Chat page as her log: your messages and hers, and between them what she thought and did (thoughts.js) ----
const tl = { log: [], live: null, open: new Set() };
let thoughtExpanded=false;
let showThoughts = true;
try { showThoughts = localStorage.getItem('mf-thoughts') !== '0'; } catch { /* no storage */ }
const hhmm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
async function loadLog() {
  tl.log = (await mf.thoughts?.().catch(() => null)) || tl.log;
  tl.live = (await mf.thinking?.().catch(() => null)) || null;
}
// one step of hers, on one line (a click opens it whole)
function logRow(e) {
  const key = `${e.t}|${e.kind}`;
  const row = el('div', { className: `logrow k-${e.kind}${tl.open.has(key) ? ' is-open' : ''}`, title: t.logKinds?.[e.kind] || e.kind },
    el('time', { textContent: hhmm(e.t) }), el('b', { textContent: t.logKinds?.[e.kind] || e.kind }), el('span', { textContent: e.text }));
  row.onclick = () => { if (tl.open.has(key)) tl.open.delete(key); else tl.open.add(key); row.classList.toggle('is-open'); };
  return row;
}
// the switch over the log: her thoughts shown or only the conversation
function logBar() {
  let bar = $('c-bar');
  if (!bar) {
    bar = el('div', { id: 'c-bar', className: 'logbar' });
    $('c-log').before(bar);
  }
  const ru = s?.lang === 'ru';
  const b = el('button', { type: 'button', className: showThoughts ? 'hot' : '', textContent: ru ? (showThoughts ? 'Мысли и действия: видны' : 'Мысли и действия: скрыты') : (showThoughts ? 'Thoughts & steps: shown' : 'Thoughts & steps: hidden') });
  b.onclick = () => { showThoughts = !showThoughts; try { localStorage.setItem('mf-thoughts', showThoughts ? '1' : '0'); } catch { /* fine */ } renderChat(); };
  bar.replaceChildren(b);
}

// her hidden tags ([[feel: …]], and one still being written at the end): never shown
const untag = (text) => String(text || '').replace(/\s*\[\[[^\]]*(?:\]\]|$)\s*/g, ' ').trim();
// (v82) What's on the page is kept: a message or a step already shown is the same element next time (found by its key),
// so her answer coming in piece by piece redraws one bubble, not the whole day's log a dozen times a second (which is
// what made this tab heavy, and what lost your text selection and your place while she wrote).
const shown = new Map(); // key -> { sig, node }
let chatMode = 'dialog';
let codingMode = false;
function renderCodeModels() {
  const select=$('code-model');
  const chosen=select.value || s.model;
  const rawNames=Array.isArray(s.models) ? s.models.filter(Boolean) : [];
  const names=rawNames.length ? rawNames : [s.model || (s.lang === 'ru' ? 'Локальная модель' : 'Local model')];
  select.replaceChildren(...names.map(name=>el('option',{value:name,textContent:name})));
  select.value=names.includes(chosen)?chosen:(names.includes(s.model)?s.model:(names[0]||''));
  const provLabel = (s.providers?.find(p=>p.id===s.provider)?.label || s.provider || 'не выбран').replace(/\s*\(.*\)$/, '');
  $('code-provider').textContent=`Провайдер: ${provLabel}`;
}
function setCodingMode(on) {
  codingMode=on; document.querySelector('.chatpage').classList.toggle('code-mode',on);
  $('code-workspace').hidden=!on;
  $('chat-tab-code').classList.toggle('on',on); $('chat-tab-dialog').classList.toggle('on',!on);
  $('chat-tab-code').setAttribute('aria-selected', String(on)); $('chat-tab-dialog').setAttribute('aria-selected', String(!on));
  if(on) { renderCodeModels(); $('code-editor').focus(); } else { renderChat(); $('c-input').focus(); }
}
let agentState = { running: false, tasks: [], model: '', enabled: true };
let agentError = '';
const agentStatus = { running: 'В работе', waiting: 'Нужно подтверждение', stopping: 'Остановка', completed: 'Результат проверен', answered: 'Ответ подготовлен', failed: 'Не завершено', unverified: 'Есть выполненные шаги — итог не проверен', cancelled: 'Остановлено', interrupted: 'Прервано при закрытии' };
function setChatMode(mode) {
  chatMode = mode;
  if (mode === 'agent') mf.agentState().then(state => { agentState = { ...agentState, ...state }; renderChatSoon(); }).catch(() => {});
  renderChat();
  $('c-input').focus();
}
function renderAgent() {
  const log = $('c-log');
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
  const cards = agentState.tasks.map(task => {
    const card = el('article', { className: `agent-task agent-${task.status}` });
    card.append(el('header', {}, el('b', { textContent: agentStatus[task.status] || task.status }), el('time', { textContent: new Date(task.started).toLocaleString() })));
    card.append(el('p', { className: 'agent-goal', textContent: task.goal }));
    if (task.status === 'interrupted') {
      card.append(el('button', {
        type: 'button', className: 'hot', textContent: 'Продолжить',
        disabled: agentState.running || agentState.enabled === false,
        onclick: async event => {
          event.currentTarget.disabled = true;
          if (chat.busy || chat.ask || editingMessage) return;
          setChatMode('dialog');
          await sendChat(null, 'продолжи задачу ' + task.id, []);
        },
      }));
    }
    card.append(el('small', { textContent: `${task.model} · ${task.provider || 'capri'} · запросов к модели: ${task.calls}` }));
    if(task.plan?.length)card.append(el('ul',{className:'agent-plan'},...task.plan.map(step=>el('li',{textContent:`${step.status==='done'?'✓':step.status==='running'?'→':'·'} ${step.text}`}))));
    if (task.phase) card.append(el('p', { className: 'agent-phase', textContent: task.phase }));
    const steps = el('ol', { className: 'agent-steps' });
    for (const step of task.steps) steps.append(el('li', { className: `step-${step.status}` }, el('span', { textContent: `${step.status === 'done' ? '✓' : step.status === 'failed' ? '×' : '…'} ${step.label}` }), el('small', { textContent: step.error || step.target })));
    card.append(steps);
    if (task.approval) {
      const approval = task.approval;
      const box = el('div', { className: 'agent-approval' }, el('p', { textContent: approval.text }));
      const answer = yes => { mf.answer(approval.id, yes); task.approval = null; renderChat(); };
      box.append(el('button', { type: 'button', className: 'hot', textContent: 'Разрешить', onclick: () => answer(true) }), el('button', { type: 'button', className: 'danger', textContent: 'Отмена', onclick: () => answer(false) }));
      card.append(box);
    }
    if (task.message) card.append(el('p', { className: 'agent-result', textContent: task.message }));
    return card;
  });
  if (agentError) cards.unshift(el('p', { className: 'chaterr', textContent: agentError }));
  if (!cards.length) cards.push(el('div', { className: 'agent-empty' }, el('h3', { textContent: 'Задача → действия → проверка' }), el('p', { textContent: 'Просите прямо в диалоге или голосом. Здесь появятся план, действия и результаты проверки. Капри работает с файлами, приложениями и окнами. Важные изменения требуют подтверждения.' })));
  log.replaceChildren(...cards);
  if (nearBottom) log.scrollTop = log.scrollHeight;
  $('c-agent-info').textContent = agentState.enabled === false ? 'Включите управление ПК в настройках.' : `Агент работает в обычном диалоге. ${agentState.model || 'Выберите модель в настройках.'}`;
  $('c-input').placeholder = 'Попросите Капри — задача начнётся в диалоге…';
  setSendBusy(agentState.running);
  $('c-send').disabled = false;
}
let rewinding = false;
let editingMessage = null;
async function rewindMessage(message, text) {
  if (rewinding) return;
  rewinding = true;
  try {
    const index = chat.log.findIndex(item => item === message || (item.role === message.role && item.content === message.content && (!message.t || item.t === message.t)));
    if (index < 0) throw new Error('Сообщение обновилось. Повторите нажатие.');
    editingMessage = { index, thread: conversations.active };
    chat.files = splitFiles(message.content).files;
    $('c-input').value = text;
    renderFiles();
    growInput();
    $('c-input').focus();
    $('c-input').setSelectionRange(text.length, text.length);
    $('c-input').scrollIntoView({ block: 'nearest' });
  } catch (error) { chat.error = error.message; renderChat(); }
  finally { rewinding = false; }
}
const chatDay = {
  ru: new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }),
  en: new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }),
};
function renderUsage() {
  const counts = $('c-usage');
  if (!counts || counts.history === chat.log && counts.length === chat.log.length) return;
  counts.history = chat.log;
  counts.length = chat.log.length;
  const replies = chat.log.filter(item=>item.role==='assistant' && Number.isSafeInteger(item.usage?.calls));
  const ai = replies.filter(item=>item.usage.calls > 0).length;
  const local = replies.length-ai + chat.log.filter(item=>item.role==='user' && item.commandResult?.local).length;
  counts.textContent = local || ai ? (s.lang==='ru' ? 'Локально '+local+' · ИИ '+ai : 'Local '+local+' · AI '+ai) : '';
}
function renderChat(toBottom = false) {
  renderUsage();
  const agentMode = chatMode === 'agent';
  document.querySelector('.chatpage').classList.toggle('agent-mode', agentMode);
  $('c-agent-info').hidden = !agentMode;
  if (agentMode) { renderAgent(); return; }
  const log = $('c-log');
  // Thread changes, search and sorting already refresh the sidebar. A streamed
  // token should not rebuild every thread and its event handlers.
  if (topicsLanguage !== s.lang) renderTopics();
  const day = s.lang === 'ru' ? chatDay.ru : chatDay.en;
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const items = [];
  const used = new Set();
  const keep = (key, sig, make) => {
    used.add(key);
    const had = shown.get(key);
    if (had && had.sig === sig) return had.node;
    const node = make();
    shown.set(key, { sig, node });
    return node;
  };
  let logDay = '';
  const notesBySource = new Map((s.notes || []).filter(note => note.sourceMessageId).map(note => [note.sourceMessageId, note]));
  chat.log
    .filter((m) => !m.scripted && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .forEach((m, i) => {
      const date = Number(m.t) > 0 ? new Date(m.t) : null;
      const currentDay = date && Number.isFinite(date.getTime()) ? day.format(date) : '';
      if (currentDay && currentDay !== logDay) {
        items.push(keep(`day|${conversations.active}|${i}`, currentDay, () =>
          el('div', { className: 'chat-day-divider', textContent: currentDay })));
      }
      logDay = currentDay;
      const messageId = m.id || (m.t ? `${m.t}:${m.role}` : '');
      const savedNote = notesBySource.get(messageId);
      items.push(keep(`h|${conversations.active}|${messageId || i}|${m.role}`, m.content + '|' + JSON.stringify(m.sources || []) + '|' + (savedNote?.id || '') + '|' + (savedNote?.status || ''), () => {
      const node = bubble(m.role === 'user' ? 'user' : 'her', m.content.replace(/\s*\[\[[^\]]*\]\]/g, ''), '', m.t, m.sources || []);
      if (m.role === 'assistant' && Number.isSafeInteger(m.usage?.tokens)) {
        const label = m.usage.calls ? (m.usage.estimated ? '≈ ' : '') + m.usage.tokens.toLocaleString('ru-RU') : '0';
        const title = m.usage.calls ? (m.usage.estimated ? 'Оценка входа и ответа' : 'Вход и ответ по данным модели') : 'Локальная команда';
        node.querySelector('b').append(el('span', {className:'message-tokens',title,textContent:' · '+label+' ток.'}));
      }
      if (messageId) node.dataset.messageId = messageId;
      if (m.role === 'user') {
        const text = splitFiles(m.content).text;
        const action = (glyph, title, run) => el('button', { type: 'button', title, 'aria-label': title, onclick: run }, icon(glyph));
        const memoryLabel = savedNote
          ? (s.lang === 'ru' ? 'В памяти — открыть запись' : 'Remembered — open note')
          : (s.lang === 'ru' ? 'Запомнить сообщение' : 'Remember message');
        node.append(el('div', { className: 'msg-actions' },
          action('copy', s?.lang === 'ru' ? 'Копировать' : 'Copy', () => navigator.clipboard.writeText(text)),
          el('button', { type: 'button', className: 'msg-memory', title: memoryLabel, 'aria-label': memoryLabel,
            'data-saved': String(Boolean(savedNote)), onclick: async event => {
            if (savedNote) return openSavedNote(savedNote);
            const button = event.currentTarget;
            button.disabled = true;
            try {
              const result = await mf.rememberMessage(messageId);
              if (!result.ok) status(result.error, 'bad');
              else status(s.lang === 'ru' ? 'Сообщение сохранено в памяти' : 'Message saved to memory', 'good');
            } catch (error) { status(error.message, 'bad'); }
            finally { button.disabled = false; }
          } }, icon(savedNote ? 'memorySaved' : 'memory')),
          action('edit', s?.lang === 'ru' ? 'Изменить с этого сообщения' : 'Edit from here', () => rewindMessage(m, text)),
          el('button', { type: 'button', textContent: '↶', title: s?.lang === 'ru' ? 'Вернуться к этому сообщению' : 'Rewind to here', onclick: () => rewindMessage(m, text) })));
      } else {
        node.append(el('div', { className: 'msg-actions' }, el('button', { type: 'button', title: s.lang === 'ru' ? 'Копировать ответ' : 'Copy answer', 'aria-label': s.lang === 'ru' ? 'Копировать ответ' : 'Copy answer', onclick: () => navigator.clipboard.writeText(untag(m.content)) }, icon('copy'))));
      }
      return node;
      }));
    });
  const lastUser = chat.log.findLast(m => m.role === 'user');
  const traceAt=tl.log.findLastIndex(entry=>entry.kind==='you'&&entry.text.trim()===lastUser?.content?.trim());
  const trace=traceAt>=0?tl.log.slice(traceAt+1).filter(entry=>!['you','say','think'].includes(entry.kind)):[];
  const draft=tl.live?.text?.trim()||(traceAt>=0?tl.log.slice(traceAt+1).findLast(entry=>entry.kind==='think')?.text:'')||'';
  if(showThoughts&&(trace.length||draft||tl.live)){
    const signature=JSON.stringify([trace,draft]);
    items.push(keep('think',signature,()=>{const details=el('details',{className:'chat-thoughts',open:thoughtExpanded},el('summary',{textContent:s.lang==='ru'?'Раздумья и действия':'Thoughts and actions'}));details.ontoggle=()=>{thoughtExpanded=details.open;};
      for(const entry of trace)details.append(el('div',{className:'chat-thought-step'},el('b',{textContent:(t.logKinds?.[entry.kind]||entry.kind)+': '}),el('span',{textContent:entry.text})));
      if(draft)details.append(el('small',{textContent:s.lang==='ru'?'Черновик модели — может содержать ошибки, это не итоговый ответ':'Model draft — may contain errors; not the final answer'}),el('pre',{textContent:untag(draft)}));return details;}));
  }
  if (chat.pending && !lastUser?.content.startsWith(chat.pending.slice(0, 40))) {
    const sent = chat.pending + (chat.sentFiles.length ? `\n\n(Files: ${chat.sentFiles.map((f) => `${f.path} (${f.kind}${f.size ? `, ${f.size}` : ''})`).join('; ')})` : '');
    items.push(keep('pending', sent, () => bubble('user', sent)));
  }
  if (chat.busy || chat.live) {
    const text = untag(chat.live);
    const live = chat.busy && !chat.ask;
    items.push(keep('live', `${text}|${live}|${chat.ask?.id || ''}`, () => {
      const her = bubble('her', text || (live ? 'Думает…' : ''), live ? ' is-live' : '');
      // her "can I?" (a command, a fix, deleting…): answered here as well as by her
      if (chat.ask) {
        const { id, yes, no, options: choices } = chat.ask;
      const reply = (ok) => { mf.answer(id, ok); chat.ask = null; renderChat(); };
        const options = el('div', { className: 'facts' }, el('button', { type: 'button', className: 'hot', textContent: yes, onclick: () => reply(true) }), el('button', { type: 'button', textContent: no, onclick: () => reply(false) }));
        if (choices) options.replaceChildren(...choices.map(label=>el('button',{type:'button',textContent:label,onclick:()=>{mf.choose(id,label);chat.ask=null;renderChat();}})),el('button',{type:'button',className:'danger',textContent:'Отмена',onclick:()=>reply(false)}));
        interactionMenu(options); her.append(options);
      }
      return her;
    }));
  }
  if (chat.error) items.push(keep('error', chat.error, () => el('p', { className: 'chaterr', textContent: chat.error })));
  if (!items.length) items.push(keep('empty', t.chatEmpty, () => el('div', { className: 'chatempty' }, el('span', { className: 'chatempty-brand', textContent: 'CAPRI' }), el('h2', { textContent: s.lang === 'ru' ? 'Привет, чум. Чем займёмся?' : 'Hey, choom. What are we working on?' }), el('p', { textContent: s.lang === 'ru' ? 'Задай вопрос, прикрепи файл или начни новую задачу.' : 'Ask a question, attach a file, or start a new task.' }))));
  for (const key of [...shown.keys()]) if (!used.has(key)) shown.delete(key);
  // only what changed touches the page
  const now = [...log.children];
  if (now.length !== items.length || items.some((n, i) => n !== now[i])) {
    let i = 0;
    while (i < now.length && i < items.length && now[i] === items[i]) i++;
    for (const old of now.slice(i)) old.remove();
    log.append(...items.slice(i));
  }
  if (toBottom || atBottom) log.scrollTop = log.scrollHeight;
  const ru = s?.lang === 'ru';
  if (!$('c-dictate')?.classList.contains('on')) $('c-input').placeholder = chat.ask?.allowText ? (ru ? 'Ответьте на уточнение…' : 'Answer the question…') : t.chatPlaceholder;
  // while she answers the button stops her (what she wrote so far stays)
  setSendBusy(chat.busy && !chat.ask?.allowText, ru);
  $('c-send').disabled = false;
}
// several pieces of her answer in one frame: drawn once
let chatQueued = false;
function renderChatSoon() {
  if (chatQueued) return;
  chatQueued = true;
  requestAnimationFrame(() => { chatQueued = false; if (page === 'chat') renderChat(); });
}

// (v82) the line you type on grows with what you write (Shift+Enter: a new line), up to a few lines
function growInput() {
  const box = $('c-input');
  box.style.height = 'auto';
  box.style.height = `${Math.min(168, Math.max(26, box.scrollHeight + 2))}px`;
  box.style.overflowY = box.scrollHeight > 168 ? 'auto' : 'hidden';
}

// what you typed (or `asked`), with the files attached (or just `only` those)
async function sendChat(e, asked = null, only = null) {
  e?.preventDefault();
  const files = only || chat.files;
  let text = asked ?? $('c-input').value.trim();
  if(asked===null&&/^\/собрать(?:\s|$)/iu.test(text)){
    const prompt=text.slice(8).trim();
    if(!prompt||files.length||chat.busy){status('Опишите команду после /собрать одним сообщением без вложений');return;}
    const box=$('c-input');
    box.disabled=true;
    chat.log.push({role:'user',content:prompt,t:Date.now()},{role:'assistant',content:'Собираю схему…',t:Date.now()});
    const reply=chat.log.at(-1);
    renderChat(true);
    try{
      const response=await mf.act('commandGraphAI',prompt);
      if(!response.ok)throw Error(response.error);
      const frame=document.querySelector('.command-editor-frame');
      if(!frame?.contentWindow?.addCommandDraft)throw Error('Сначала откройте редактор команд');
      await frame.contentWindow.addCommandDraft(response.draft);
      reply.content='Черновик готов. Проверьте связи и включите команду.';
      box.value='';growInput();
      if(page==='chat')setPage('commands');
    }catch(error){reply.content=error.message;}
    finally{box.disabled=false;renderChat(true);}
    return;
  }
  if(chat.ask?.allowText && text && !files.length){
    mf.choose(chat.ask.id,text.slice(0,2000));chat.ask=null;
    $('c-input').value='';growInput();renderChat();return;
  }
  if (!text && files.length) text = s?.lang === 'ru'
    ? 'Изучи прикреплённые файлы: прочитай документы, опиши изображения и видео и ответь по их содержимому.'
    : 'Inspect the attached files: read documents, describe images and videos, and answer from their contents.';
  if (chatMode === 'agent') {
    if (agentState.running) { agentState = { ...agentState, ...await mf.agentStop() }; renderChat(); return; }
    chatMode='dialog';renderChat();
  }
  // (v82) the button while she answers: stop (her own word for it, so it goes the same way as saying it)
  if (chat.busy) { if (asked === null && !only) mf.chatSend(s?.lang === 'ru' ? 'стоп' : 'stop', []); return; }
  if (!text) return;
  if (editingMessage) {
    try {
      const result = await mf.chatRewind(editingMessage.index, editingMessage.thread);
      Object.assign(chat, { log: result.history, pending: '', live: '', error: '', sentFiles: [], ask: null });
      editingMessage = null;
      shown.clear();
    } catch (error) { chat.error = error.message; renderChat(); return; }
  }
  if (asked === null && !files.length && /^\/(?:plugin|plugins)(?:\s|$)/i.test(text)) {
    $('c-input').value = ''; growInput();
    const parts = text.trim().split(/\s+/);
    let reply;
    if (parts[0].toLowerCase() === '/plugins') {
      const registry = await mf.extensions();
      const plugins = registry.plugins.filter(plugin => (!plugin.builtin || plugin.view) && plugin.enabled);
      reply = plugins.length ? 'Включённые плагины: ' + plugins.map(plugin => `${plugin.name}: /plugin ${plugin.id}${plugin.tools.length > 1 ? ' <инструмент>' : ''}`).join('; ') : 'Нет включённых пользовательских плагинов.';
    } else {
      const id = parts[1], tool = parts[2];
      if (!id) reply = 'Формат: /plugin ID [инструмент]. Список: /plugins.';
      else { const registry = await mf.extensions(); const plugin = registry.plugins.find(p => p.id === id && p.enabled); if (plugin?.view && !tool) { const result=await mf.pluginOpenView(id); reply=result.ok ? `${plugin.name} открывается в браузере.` : `Не удалось открыть: ${result.error}`; } else { const result = await mf.extensionCommand(id, tool, {}); reply = result.ok ? `Плагин сообщил: ${result.message || result.text || 'команда выполнена'}.` : `Плагин не запущен: ${result.error || 'нет результата'}`; } }
    }
    chat.log.push({role:'user',content:text,t:Date.now()},{role:'assistant',content:reply,t:Date.now()});
    renderChat(true); return;
  }
  if (asked === null) { $('c-input').value = ''; growInput(); }
  if (!only) chat.files = [];
  renderFiles();
  Object.assign(chat, { pending: text, sentFiles: files, live: '', busy: true, error: '' });
  renderChat(true);
  if (!(await mf.chatSend(text, files.map((f) => f.path)))) Object.assign(chat, { busy: false, pending: '', sentFiles: [] });
  renderChat(true);
}

async function openPluginView(id, name) {
  const result=await mf.pluginOpenView(id);
  $('extension-status').textContent=result.ok ? `${name}: открывается в браузере.` : `Не удалось открыть: ${result.error}`;
  $('extension-create-shell').hidden=false;
}

function renderAgentDiagnostics() {
  const task = agentState.tasks[0];
  const stats = agentState.contextStats;
  $('dev-agent-state').textContent = task
    ? `${agentStatus[task.status] || task.status || '—'} · шагов ${task.steps?.length || 0} · запросов ${task.calls || 0}`
    : 'Задач пока нет';
  $('dev-agent-roles').textContent = task?.subtasks?.map(sub =>
    `${sub.group} · ${agentStatus[sub.status] || sub.status}`).join(', ') || 'Нет';
  $('dev-context-size').textContent = stats ? `≈ ${stats.before} → ${stats.after} токенов` : 'Нет данных';
  $('dev-context-info').textContent = stats?.local ? 'Локальная команда. Запрос к модели не отправлялся.' : stats
    ? `Сообщений в запросе: ${stats.messages}. Исключено: ${stats.removed}. Инструментов: ${stats.tools}. Оценка для первого запроса до отправки провайдеру. Расход по тарифу может отличаться.`
    : 'Оценка появится после запроса к модели.';
}

function onChat(data) {
  if (data.contextStats) agentState.contextStats = data.contextStats;
  if (data.localAgent) {
    const previous = agentState.tasks[0];
    const next = data.localAgent.tasks[0];
    agentState = { ...agentState, ...data.localAgent };
  }
  if (data.contextStats || data.localAgent) renderAgentDiagnostics();
  if (Array.isArray(data.history)) {
    chat.log = data.history;
    loadThreads();
    // your message and her answer are in the conversation now
    if (chat.pending && data.history.some((m) => m.role === 'user' && m.content.startsWith(chat.pending))) { chat.pending = ''; chat.sentFiles = []; }
    if (!chat.busy) chat.live = '';
  }
  if (data.live) {
    const { text, done, error } = data.live;
    if ('ask' in data.live) chat.ask = data.live.ask;
    if (text) chat.live = text;
    if (done) {
      chat.busy = false;
      chat.ask = null;
      chat.error = error ? (t.chatErr[error] || text || error) : '';
      if (!error) { chat.pending = ''; chat.live = ''; } // the history that follows has them
      else if (!text) chat.pending = '';
      if (!error) loadChat();
    }
  }
  if (page === 'chat') renderChatSoon();
}

// ---- the AI page: every service of her old menu, its key right here, and the model ----

// ---- the Hearing page: hear my PC, the mic turning off by itself, and the log of what she heard ----
let heard = [];
async function loadHeard() {
  heard = await mf.heardLog().catch(() => heard);
  renderHeardLog(true);
}
function renderHear() { /* ("Hear my PC" is gone) */ }
function renderHeardLog(toBottom = false) {
  const box = $('heard-log');
  if (!box) return; // (the list left with the Hearing tab: "Open the log" shows it)
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
  box.replaceChildren(...(heard.length ? heard.map((line) => {
    const m = /^\[(\d\d:\d\d):\d\d\] (.*)$/.exec(line);
    return el('p', {}, el('time', { textContent: m ? m[1] : '' }), document.createTextNode(m ? m[2] : line));
  }) : [el('p', { className: 'hint', textContent: t.heardNone })]));
  if (toBottom || atBottom) box.scrollTop = box.scrollHeight;
}

// ---- the Role page: her role and her character, as her brain reads them (empty in the settings: hers) ----
function updateRoleCount(id) {
  $(`${id}-count`).textContent = `${$(id).value.length} ${s.lang === 'ru' ? 'симв.' : 'chars'}`;
}

function moveRoleRail() {
  moveSelectionRail($('role-mode'), '[aria-selected=true]');
}

function renderRole() {
  const ru = s.lang === 'ru';
  $('h-dialog').textContent = ru ? 'Какая она сегодня' : 'How she sounds today';
  $('role-editor-title').textContent = ru ? 'Роль и характер' : 'Role and character';
  if (!$('role-access-toggles').children.length || $('role-access-toggles').dataset.lang !== s.lang) {
    $('role-access-toggles').dataset.lang = s.lang;
    $('role-access-toggles').replaceChildren(
      switchLine(ru ? ['Мат и крепкие выражения', 'Резкая лексика в диалоге'] : ['Swearing & strong language', 'Strong language in dialogue'], s.more.allowSwearing !== false, set('allowSwearing')),
      switchLine(ru ? ['Режим 18+', 'Темы для взрослых'] : ['18+ mode', 'Adult topics'], s.more.adultMode, set('adultMode')),
    );
  }
  const [swearing, adult] = $('role-access-toggles').querySelectorAll('input');
  swearing.checked = s.more.allowSwearing !== false;
  adult.checked = Boolean(s.more.adultMode);
  const noPersona = (s.more.dialogStyle || 'capri') === 'none';
  $('personality-hint').hidden = !noPersona;
  $('personality-hint').textContent = noPersona
    ? (ru ? 'В режиме «Без личности» роль и характер не применяются.' : 'Role and character text are ignored in No personality mode.')
    : (ru ? 'Выберите манеру общения. Роль, характер и предпочтения можно менять в текстовых полях справа.' : 'Choose how she communicates. Edit her role, character and preferences in the text fields.');
  let speechState = $('speech-role-state');
  if (!speechState) { speechState = el('p', { id: 'speech-role-state', className: 'hint protocol-note' }); $('personality-hint').after(speechState); }
  speechState.hidden = isCapriTheme();
  speechState.textContent = ru
    ? `Активный речевой режим: ${s.more.allowSwearing !== false ? 'Мат и крепкие выражения' : 'Нейтральная речь'}. Включается переключателем мата, независимо от 18+.`
    : `Active speech role: ${s.more.allowSwearing !== false ? 'Swearing and strong language' : 'Neutral language'}. Controlled by the swearing toggle, independently of 18+.`;
  const styles = [
    ['capri', 'Основная', 'Остроумная, прямая, со своим мнением. Подбирает тон под ситуацию: может пошутить, поддержать или помочь серьёзно.', 'Default', 'Witty, direct, and opinionated. Adapts her tone to the moment: she can joke, support you, or help seriously.'],
    ['sweet', 'Милая', 'Тёплая, внимательная и заботливая. Общается по-дружески, с мягким юмором и без резкого сарказма.', 'Sweet', 'Warm, attentive, and caring. Friendly, with gentle humour and no sharp sarcasm.'],
    ['neutral', 'Нейтральная', 'Спокойная, дружелюбная и уравновешенная. Ясные ответы без лишних эмоций, флирта и сарказма.', 'Neutral', 'Calm, friendly, and balanced. Clear answers without extra emotion, flirting, or sarcasm.'],
    ['strict', 'Строгая', 'Сдержанная, прямая и точная. Замечает ошибки и предлагает конкретные действия, без заигрывания и пустых похвал.', 'Strict', 'Reserved, direct, and precise. Spots mistakes and suggests clear actions, without flirting or empty praise.'],
    ['sarcastic', 'Саркастичная', 'Остроумная, прямая, со своим мнением. Подбирает тон под ситуацию: может пошутить, поддержать или помочь серьёзно.', 'Sarcastic', 'Witty, direct, and opinionated. Adapts her tone to the situation: joking, supporting you, or helping seriously.'],
  ];
  $('l-dialog-style').textContent = ru ? 'Стиль общения' : 'Conversation style';
  const selectedStyle = s.more.dialogStyle || 'capri';
  const select = $('dialog-style');
  select.replaceChildren(...styles.map(([value, ruTitle, , enTitle]) => el('option', { value, textContent: ru ? ruTitle : enTitle })));
  select.value = selectedStyle;
  refreshDropdown(select);
  const active = styles.find(([value]) => value === selectedStyle) || styles[0];
  const activeIndex = styles.indexOf(active);
  $('role-style-count').textContent = `${activeIndex + 1} / ${styles.length}`;
  const samples = [
    ['Ок, вижу план. Половина норм, вторую я бы срезала — давай покажу как.', 'I see the plan. Half works. Let me show you what I’d trim.'],
    ['Ты уже круто продвинулся. Давай разберёмся с остальным вместе.', 'You’ve made good progress. Let’s work through the rest together.'],
    ['Готово. Сохранила настройки, можно проверять.', 'Done. The settings are saved and ready to check.'],
    ['Начнём с положения кнопок. Затем подключим анимацию.', 'Start with the button positions. Then add the animation.'],
    ['Блестящий план. Шанс, что ничего не сломается, почти не нулевой.', 'Brilliant plan. The chance that nothing breaks is almost nonzero.'],
  ];
  $('role-example-label').textContent = ru ? 'ПРИМЕР ОТВЕТА КАПРИ' : 'CAPRI RESPONSE EXAMPLE';
  $('role-example-text').textContent = `“${samples[activeIndex][ru ? 0 : 1]}”`;
  $('dialog-style-description').textContent = ru ? active[2] : active[4];
  $('h-role').textContent = t.role;
  $('role-hint').textContent = t.roleHint;
  $('h-character').textContent = t.character;
  $('character-hint').textContent = t.characterHint;
  $('role-save').textContent = t.roleSave;
  $('role-save').disabled = noPersona;
  for (const [id, mine, theirs] of [['role', s.more.role, DEFAULT_ROLE], ['character', s.more.character, DEFAULT_CHARACTER]]) {
    $(id).disabled = noPersona;
    if (document.activeElement !== $(id) && !$(id).dataset.dirty) $(id).value = mine || theirs;
    updateRoleCount(id);
  }
  moveRoleRail();
}


const timerParts = { hours: 0, minutes: 5, seconds: 0 };
const timerDialOptions = [
  ['hours', 'Часы', 'Hours', 10000],
  ['minutes', 'Минуты', 'Minutes', 60],
  ['seconds', 'Секунды', 'Seconds', 60],
];

function timerFeedback(text = '', kind = '') {
  let feedback = $('timer-feedback');
  if (!feedback) {
    feedback = el('p', { id: 'timer-feedback', className: 'timer-feedback' });
    feedback.setAttribute('role', 'alert');
    feedback.setAttribute('aria-live', 'assertive');
    $('reminder-start').closest('.row').after(feedback);
  }
  feedback.textContent = text;
  feedback.dataset.kind = kind;
  feedback.hidden = !text;
}

function clearTimerValidation() {
  timerFeedback();
  for (const id of ['timer-dials', 'reminder-at', 'reminder-text']) {
    $(id).removeAttribute('aria-invalid');
    $(id).removeAttribute('aria-describedby');
  }
}

function rejectTimerInput(id, message) {
  const field = $(id);
  timerFeedback(message, 'bad');
  field.setAttribute('aria-invalid', 'true');
  field.setAttribute('aria-describedby', 'timer-feedback');
  (id === 'timer-dials' ? field.firstElementChild : field)?.focus();
}

function updateTimerPresetStates() {
  const selectedDuration = timerParts.hours * 60 + timerParts.minutes + timerParts.seconds / 60;
  $('timer-presets').querySelectorAll('button[data-minutes]').forEach((button) => {
    const active = Number(button.dataset.minutes) === selectedDuration;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function formatReminderCountdown(r, ru) {
  if (r.timer) {
    const sec = Math.max(0, Math.ceil((r.at - Date.now()) / 1000));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const ss = sec % 60;
    return h > 0
      ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  return new Date(r.at).toLocaleString(ru ? 'ru-RU' : 'en-US', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function renderDials(ru) {
  const root = $('timer-dials');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', ru ? 'Длительность таймера' : 'Timer duration');
  if (root.children.length !== timerDialOptions.length || !root.firstElementChild?.dataset.timerDial) {
    root.replaceChildren(...timerDialOptions.map(([key, , , total], index) => {
      const label = el('small', { id: `timer-dial-label-${index}` });
      const digits = el('span');
      const value = el('output', { id: `timer-dial-value-${index}`, className: 'timer-dial-value' }, digits);
      value.setAttribute('aria-live', 'off');
      const decrease = el('button', { type: 'button', className: 'timer-dial-step' });
      const increase = el('button', { type: 'button', className: 'timer-dial-step' });
      const dial = el('div', { className: 'timer-dial', tabIndex: 0 }, label, decrease, value, increase);
      dial.dataset.timerDial = key;
      dial.setAttribute('role', 'group');
      dial.setAttribute('aria-labelledby', `${label.id} ${value.id}`);
      let roll;
      const change = (delta) => {
        timerParts[key] = (timerParts[key] + delta + total) % total;
        clearTimerValidation();
        cp.sfx.timerStep();
        renderDials(s.lang === 'ru');
        roll?.cancel();
        if (!calm()) roll = digits.animate([
          { transform: `translateY(${Math.sign(delta) * 15}px)`, opacity: .5 },
          { transform: 'translateY(0)', opacity: 1 },
        ], { duration: 135, easing: 'ease-out' });
      };
      decrease.onclick = () => change(-1);
      increase.onclick = () => change(1);
      let wheelOffset = 0;
      let lastWheel = 0;
      dial.onwheel = (event) => {
        if (event.deltaY === 0) return;
        event.preventDefault();
        const now = performance.now();
        const direction = Math.sign(event.deltaY);
        if (now - lastWheel > 160 || Math.sign(wheelOffset) !== direction) wheelOffset = 0;
        lastWheel = now;
        wheelOffset += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : 32 * direction;
        if (Math.abs(wheelOffset) < 32) return;
        wheelOffset %= 32;
        change(direction);
      };
      dial.onkeydown = (event) => {
        const delta = ['ArrowDown', 'ArrowRight', '+'].includes(event.key) ? 1
          : ['ArrowUp', 'ArrowLeft', '-'].includes(event.key) ? -1
            : event.key === 'PageUp' ? 10
              : event.key === 'PageDown' ? -10
                : 0;
        if (delta) {
          event.preventDefault();
          change(delta);
          return;
        }
        if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          const target = event.key === 'Home' ? 0 : total - 1;
          if (target !== timerParts[key]) change(target - timerParts[key]);
        }
      };
      return dial;
    }));
  }
  timerDialOptions.forEach(([key, ruTitle, enTitle, total], index) => {
    const dial = root.children[index];
    const title = ru ? ruTitle : enTitle;
    dial.querySelector('small').textContent = title;
    const numberAt = offset => String((timerParts[key] + offset + total) % total).padStart(2, '0');
    dial.querySelector('.timer-dial-value > span').textContent = numberAt(0);
    const buttons = dial.querySelectorAll('.timer-dial-step');
    const previous = numberAt(-1);
    const next = numberAt(1);
    buttons[0].textContent = previous;
    buttons[0].setAttribute('aria-label', ru ? `${title}: предыдущее значение ${previous}` : `${title}: previous value ${previous}`);
    buttons[1].textContent = next;
    buttons[1].setAttribute('aria-label', ru ? `${title}: следующее значение ${next}` : `${title}: next value ${next}`);
  });
  updateTimerPresetStates();
}

function renderReminders() {
  const ru = s.lang === 'ru';
  const capri = isCapriTheme();
  $('h-reminders').textContent = ru ? 'Таймеры и напоминания' : 'Timers and reminders';
  $('reminders-hint').textContent = ru ? 'Капри покажет напоминание и предложит отложить его. Настройки сохраняются после перезапуска.' : 'Capri shows each reminder and lets you snooze it. Timers survive a restart.';
  $('l-reminder-type').textContent = ru ? (capri ? 'Тип события' : 'Тип') : (capri ? 'Event type' : 'Type');
  $('reminder-type').setAttribute('aria-labelledby', 'l-reminder-type');
  $('reminder-type').options[0].textContent = ru ? 'Таймер' : 'Timer';
  $('reminder-type').options[1].textContent = ru ? 'Напоминание' : 'Reminder';
  renderDials(ru);
  const timer = $('reminder-type').value === 'timer';
  $('timer-dials').hidden = !timer;
  $('timer-presets').hidden = !timer;
  $('reminder-at-field').hidden = timer;
  $('l-reminder-at').textContent = ru ? 'Когда' : 'When';
  $('reminder-at').setAttribute('aria-labelledby', 'l-reminder-at');
  $('l-reminder-text').textContent = ru ? 'Что напомнить' : 'Reminder text';
  $('reminder-text').setAttribute('aria-labelledby', 'l-reminder-text');
  $('reminder-text').placeholder = ru ? 'Что напомнить? Например: проверить сборку…' : 'What to remind? E.g. check the build…';
  $('reminder-start').textContent = ru ? (capri ? 'Запустить →' : 'Запустить') : (capri ? 'Start →' : 'Start');
  $('h-active-reminders').textContent = ru ? (capri ? 'В очереди' : 'Активные') : (capri ? 'Queued' : 'Active');
  const presets = $('timer-presets');
  if (!presets.children.length) presets.replaceChildren(...[1, 5, 10, 15].map((minutes) => {
    const button = el('button', {
      type: 'button', textContent: `${minutes}:00`,
      onclick: () => {
        timerParts.hours = 0;
        timerParts.minutes = minutes;
        timerParts.seconds = 0;
        clearTimerValidation();
        renderDials(s.lang === 'ru');
      },
    });
    button.dataset.minutes = String(minutes);
    return button;
  }));
  updateTimerPresetStates();
  $('reminder-list').replaceChildren(...(s.reminders || []).map((r) => {
    const li = el('li', { className: 'reminder-item' },
      el('time', { textContent: formatReminderCountdown(r, ru) }),
      el('span', { textContent: r.text }),
      el('button', { type: 'button', textContent: ru ? '+10 мин' : '+10 min', onclick: () => act('reminderSnooze', { id: r.id, ms: 600000 }) }),
      el('button', { type: 'button', textContent: '✕', title: ru ? 'Удалить' : 'Remove', onclick: () => act('reminderRemove', r.id) }));
    li.dataset.at = String(r.at);
    li.dataset.timer = r.timer ? '1' : '';
    return li;
  }));
  if (!s.reminders?.length) $('reminder-list').append(el('li', { textContent: ru ? 'Активных таймеров нет.' : 'No active timers.' }));
}

async function startReminder() {
  const timer = $('reminder-type').value === 'timer';
  const duration = (timerParts.hours * 3600 + timerParts.minutes * 60 + timerParts.seconds) * 1000;
  const at = timer ? Date.now() + duration : new Date($('reminder-at').value).getTime();
  if (timer && duration <= 0) {
    rejectTimerInput('timer-dials', s.lang === 'ru' ? 'Задайте длительность больше нуля.' : 'Set a duration greater than zero.');
    return;
  }
  if (!Number.isFinite(at) || at <= Date.now()) {
    rejectTimerInput('reminder-at', s.lang === 'ru' ? 'Выберите дату и время в будущем.' : 'Choose a future date and time.');
    return;
  }
  const text = $('reminder-text').value.trim() || (timer ? (s.lang === 'ru' ? 'Таймер завершён' : 'Timer finished') : '');
  if (!text) {
    rejectTimerInput('reminder-text', s.lang === 'ru' ? 'Напишите, о чём напомнить.' : 'Enter reminder text.');
    return;
  }
  clearTimerValidation();
  const result = await act('reminderAdd', { at, text, timer });
  if (result?.ok) {
    $('reminder-text').value = '';
    timerFeedback(s.lang === 'ru' ? 'Напоминание создано.' : 'Reminder created.', 'good');
  } else {
    timerFeedback(result?.error || (s.lang === 'ru' ? 'Не удалось создать напоминание.' : 'Could not create the reminder.'), 'bad');
  }
}


const personaText = (ru, en) => s?.lang === 'ru' ? ru : en;
const englishMoods = {
  calm: 'Calm', angry: 'Anger', joy: 'Joy', laugh: 'Amusement', tease: 'Playfulness',
  curious: 'Curiosity', surprise: 'Surprise', excited: 'Excitement', shy: 'Embarrassment', sad: 'Sadness',
};
const moodLabel = kind => personaText(MOODS[kind]?.[0] || MOODS.calm[0], englishMoods[kind] || englishMoods.calm);

function renderPersonaLabels() {
  const localize = (selector, attribute) => {
    document.querySelectorAll(selector).forEach(node => {
      const reading = attribute ? node.getAttribute(attribute) : node.firstChild.nodeValue;
      const key = attribute ? `data-persona-en-${attribute}` : 'data-persona-en';
      const original = attribute ? `data-persona-ru-${attribute}` : 'data-persona-ru';
      if (!node.hasAttribute(original)) node.setAttribute(original, reading);
      const label = personaText(node.getAttribute(original), node.getAttribute(key));
      if (attribute) node.setAttribute(attribute, label);
      else node.firstChild.nodeValue = label;
    });
  };
  localize('[data-persona-en]');
  localize('[data-persona-en-aria-label]', 'aria-label');
  localize('[data-persona-en-placeholder]', 'placeholder');
  $('memory-editor').querySelector('summary').textContent = editingNote
    ? personaText('Изменить запись', 'Edit entry') : personaText('Новая запись', 'New entry');
  refreshDropdown($('notes-sort'));
}

let editingNote = '';
let moodView = null;
let moodMotion = true;
try { moodMotion = localStorage.getItem('mf-mood-motion') !== '0'; } catch { /* no storage */ }
function renderMood() {
  const ruMood = s.lang === 'ru';
  const behavior = s.mood?.behavior || {};
  const definitions = [
    ['moodIntensity', 'Сила настроения', 'Выраженность эмоций в ответах', 'Intensity', 'Emotional expression in replies', 50, 100, '%'],
    ['moodSmoothness', 'Плавность', 'Как постепенно события меняют настроение', 'Smoothness', 'How gradually events change the mood', 40, 100, '%'],
    ['moodMemory', 'Память взаимодействий', 'Сколько недавних обменов учитывать для шуток и предпочтений', 'Interaction memory', 'Recent exchanges used for jokes and preferences', 10, 30, ''],
    ['moodContext', 'Чувствительность к контексту', 'Сдерживать поддразнивания в серьёзных задачах', 'Context sensitivity', 'Reduce banter during serious tasks', 80, 100, '%'],
    ['moodCooldown', 'Пауза между реакциями', 'Минимальное время между эмоциональными вставками в ответы', 'Reaction cooldown', 'Minimum time between emotional additions to replies', 60, 600, ' s'],
    ['moodRecovery', 'Восстановление', 'Время ослабления эмоции вдвое. Ноль — быстрое восстановление', 'Recovery', 'Emotion half-life in minutes. Zero recovers quickly', 3, 30, ' min'],
  ];
  const container = $('mood-behavior-controls');
  const signature = JSON.stringify([s.lang, behavior]);
  if (container.dataset.signature !== signature) {
    container.replaceChildren(...definitions.map(([key, title, note, en, enNote, fallback, max, unit]) =>
      slider(ruMood ? [title, note] : [en, enNote], behavior[key] ?? fallback, key, { max, step: 1, unit: ruMood ? (key === 'moodRecovery' ? ' мин' : key === 'moodCooldown' ? ' с' : key === 'moodMemory' ? ' репл.' : unit) : unit || ' turns' })));
    container.dataset.signature = signature;
  }

  const state = s.mood || { dominant: 'calm', mix: [{ kind: 'calm', weight: 1 }] };
  const dominant = MOODS[state.dominant] || MOODS.calm;
  $('mood-name').textContent = moodLabel(state.dominant);
  $('mood-card').style.setProperty('--core-color', `rgb(${dominant[1].join(',')})`);
  const dominantPercent = Math.round((state.mix.find(part => part.kind === state.dominant)?.weight || 0) * 100);
  $('mood-dominant-pct').textContent = `${dominantPercent}%`;
  $('mood-core-code').textContent = `CORE // ${(state.dominant || 'calm').toUpperCase()}_${dominantPercent}`;
  $('mood-card').style.setProperty('--core-weight', `${dominantPercent}%`);
  $('mood-motion').setAttribute('aria-pressed', String(moodMotion));
  $('mood-test-status').textContent = state.preview ? personaText('Задано вручную · влияет на ответы', 'Manual · affects replies') : personaText(`Автоматически · стиль ${Math.round((state.styleWeight || 0) * 100)}% · диалог и события`, `Automatic · style ${Math.round((state.styleWeight || 0) * 100)}% · dialogue and events`);
  $('mood-test-auto').disabled = !state.preview;
  document.querySelectorAll('[data-test-mood]').forEach(button => {
    button.classList.toggle('is-dominant', button.dataset.testMood === state.dominant);
    button.setAttribute('aria-pressed', String(Boolean(state.preview && state.mix.some(part => part.kind === button.dataset.testMood))));
    const weight = state.mix.find(part => part.kind === button.dataset.testMood)?.weight || 0;
    button.style.setProperty('--mood-weight', `${weight * 100}%`);
    button.querySelector('.mood-btn__name').textContent = moodLabel(button.dataset.testMood);
    button.querySelector('.mood-btn__pct').textContent = weight ? `${Math.round(weight * 100)}%` : '';
  });
  $('mood-legend').replaceChildren(...state.mix.filter(part => Math.round(part.weight * 100) > 0).slice(0, 4).map(part => {
    const info = MOODS[part.kind] || MOODS.calm;
    const chip = el('span', { className: 'mood-chip' },
      el('span', { textContent: moodLabel(part.kind) }),
      el('span', { className: 'mood-meter' }),
      el('strong', { textContent: `${Math.round(part.weight * 100)}%` }));
    chip.style.setProperty('--mood-color', `rgb(${info[1].join(',')})`);
    chip.style.setProperty('--mood-weight', `${Math.round(part.weight * 100)}%`);
    return chip;
  }));
  const moodVisible = page === 'notes' && personaTab === 'mood' && !document.hidden;
  if (moodVisible && !moodView) { moodView = new MoodView($('mood-organism')); moodView.motion = moodMotion; }
  if (moodView) { moodView.motion = moodMotion && !calm() && s.more.motion !== 'reduced'; moodView.update(state); moodView.setActive(moodVisible); }
}
let notesView = 'active';
function openSavedNote(note) {
  notesView = note.status === 'archived' ? 'archived' : 'active';
  $('note-subject').value = note.subject;
  $('notes-kind').value = '';
  $('notes-search').value = '';
  personaTab = 'memory';
  goTo('notes');
  renderNotes();
  const card = [...$('notes-list').children].find(item => item.dataset.noteId === note.id);
  if (card) {
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'center' });
  }
}
const russianNoteCategories = {
  identity: 'Личное', preferences: 'Предпочтения', location: 'Место', pets: 'Питомцы',
  people: 'Люди', work: 'Работа', projects: 'Проекты', plans: 'Планы', interests: 'Интересы', other: 'Другое',
};
const noteTopics = new Set(['preferences', 'projects', 'interests', 'work']);
const noteKind = note => note.kind || (/^(?:taste|favorite):/.test(note.key || '') ? 'preferences' : 'other');

function moveSelectionRail(group, selector) {
  const active = group.querySelector(selector);
  if (!active?.offsetWidth) return;
  group.style.setProperty('--rail-x', `${active.offsetLeft}px`);
  group.style.setProperty('--rail-y', `${active.offsetTop}px`);
  group.style.setProperty('--rail-width', `${active.offsetWidth}px`);
  group.style.setProperty('--rail-height', `${active.offsetHeight}px`);
}

function moveMemoryRails() {
  moveSelectionRail($('note-subj-pills'), '.is-active');
  moveSelectionRail($('memory-views'), '[aria-pressed=true]');
  moveSelectionRail($('persona-subnav'), '.is-active');
}

function renderNotes() {
  const subject = $('note-subject').value || 'user';
  const category = $('notes-kind');
  const locale = personaText('ru-RU', 'en-US');
  const noteCategories = s.lang === 'ru' ? russianNoteCategories : {
    identity: 'Personal', preferences: 'Preferences', location: 'Location', pets: 'Pets',
    people: 'People', work: 'Work', projects: 'Projects', plans: 'Plans', interests: 'Interests', other: 'Other',
  };
  if (category.dataset.locale !== locale) {
    const selected = category.value;
    category.replaceChildren(new Option(personaText('Все категории', 'All categories'), ''),
      ...Object.entries(noteCategories).map(([value, label]) => new Option(label, value)));
    category.value = selected;
    category.dataset.locale = locale;
  }
  refreshDropdown(category);
  refreshDropdown($('note-subject'));
  document.querySelectorAll('#note-subj-pills button').forEach(button => {
    const active = button.dataset.notesubj === subject;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('notes-clear').hidden = !$('notes-search').value;
  const subjectNotes = (s.notes || []).filter(note => note.subject === subject);
  const inView = (note, view) => {
    if (view === 'archived') return note.status === 'archived';
    if (note.status === 'archived') return false;
    if (view === 'pinned') return note.pinned;
    if (view === 'topics') return noteTopics.has(noteKind(note));
    if (view === 'plans') return noteKind(note) === 'plans';
    return true;
  };
  document.querySelectorAll('#memory-views button').forEach(button => {
    const view = button.dataset.memoryView;
    button.setAttribute('aria-pressed', String(view === notesView));
    let count = button.querySelector('small');
    if (!count) { count = el('small'); button.append(count); }
    count.textContent = subjectNotes.filter(note => inView(note, view)).length;
  });
  moveMemoryRails();
  const query = $('notes-search').value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const sort = $('notes-sort').value;
  const notes = subjectNotes.filter(note => {
    if (!inView(note, notesView)) return false;
    const kind = noteKind(note);
    if (category.value && category.value !== kind) return false;
    const haystack = `${note.text} ${noteCategories[kind] || ''} ${note.sourceQuote || ''} ${note.chatQuote || ''}`.toLocaleLowerCase();
    return query.every(word => haystack.includes(word));
  }).sort((a, b) => {
    if (sort === 'oldest') return (a.at || 0) - (b.at || 0);
    if (sort === 'alpha') return a.text.localeCompare(b.text, locale);
    if (sort === 'category') return (noteCategories[noteKind(a)] || '').localeCompare(noteCategories[noteKind(b)] || '', locale) || (b.at || 0) - (a.at || 0);
    return (b.at || 0) - (a.at || 0);
  });
  const button = (textContent, onclick) => el('button', { type: 'button', textContent, onclick });
  const cards = notes.map(note => {
    const archived = note.status === 'archived';
    const origin = note.learnedBy === 'explicit' ? personaText('По просьбе запомнить', "Asked to remember") : note.source === 'manual' ? personaText('Добавлено вручную', "Added manually")
      : note.learnedBy === 'model' ? personaText('Запомнила Капри', "Remembered by Capri") : personaText('Из разговора', "From a conversation");
    const date = note.at ? new Date(note.at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const card = el('article', { className: `memory-note${note.pinned ? ' is-pinned' : ''}` },
      el('header', {}, el('b', { textContent: noteCategories[noteKind(note)] || personaText('Другое', "Other") }),
        el('time', { textContent: date }),
        note.pinned ? el('small', { textContent: personaText('Закреплена', "Pinned") }) : null),
      el('p', { textContent: note.text }),
      el('div', { className: 'row memory-note__actions' },
        note.sourceMessageId || note.sourceQuote ? button(personaText('Открыть источник', "Open source"), async () => {
          try {
            const source = note.sourceMessageId ? await mf.noteSource(note.id) : null;
            const dialog = $('note-source-dialog');
            if (dialog.open || $('memory-card').hidden || page !== 'notes') return;
            $('note-source-quote').textContent = source?.content || note.sourceQuote || personaText('Исходное сообщение больше не доступно.', "The original message is no longer available.");
            $('note-source-chat').hidden = !source;
            $('note-source-chat').onclick = async () => {
              dialog.close();
              try { await openNoteSource(source); } catch (error) { status(error.message, 'bad'); }
            };
            dialog.showModal();
          } catch (error) { status(error.message, 'bad'); }
        }) : null,
        button(personaText('Изменить', "Edit"), () => {
          editingNote = note.id;
          $('note-subject').value = note.subject;
          $('note-text').value = note.text;
          $('note-quote').value = note.sourceQuote || '';
          $('memory-editor').open = true;
          $('memory-editor').querySelector('summary').textContent = personaText('Изменить запись', "Edit entry");
          $('note-text').focus();
        }),
        archived ? null : button(note.pinned ? personaText('Открепить', "Unpin") : personaText('Закрепить', "Pin"), () => act('notePin', note.id)),
        button(archived ? personaText('Восстановить', "Restore") : personaText('В архив', "Archive"), () => act('noteArchive', note.id)),
        archived ? button(personaText('Удалить навсегда', "Delete permanently"), () => act('noteRemove', note.id)) : null),
      el('details', {}, el('summary', { textContent: personaText('Детали', "Details") }),
        el('small', { textContent: [origin, date, note.sourceMessageId ? personaText('Из сообщения', "From a message") : personaText('Без источника', "No source")].filter(Boolean).join(' · ') })));
    card.dataset.noteId = note.id;
    const categoryColors = { preferences: '#f51657', plans: '#f7c123', projects: '#4a8bff', interests: '#4a8bff' };
    card.style.setProperty('--note-accent', categoryColors[noteKind(note)] || '#26d9c7');
    return card;
  });
  $('notes-list').replaceChildren(...cards);
  if (!cards.length) $('notes-list').append(el('p', { className: 'hint',
    textContent: query.length ? personaText('Записей по этому запросу нет.', "No entries match your search.") : notesView === 'archived' ? personaText('Архив записей пуст.', "The archive is empty.") : personaText('В этом разделе пока нет записей.', "No entries in this section yet.") }));
}
const SETTINGS_ICONS = {
  all: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><path d="M4 6h16M4 12h16M4 18h16"/><rect x="7" y="4" width="3.5" height="4" fill="currentColor" stroke="none"/><rect x="13.5" y="10" width="3.5" height="4" fill="currentColor" stroke="none"/><rect x="8.5" y="16" width="3.5" height="4" fill="currentColor" stroke="none"/></svg>',
  brain: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="6.5" y="6.5" width="11" height="11"/><rect x="10" y="10" width="4" height="4" fill="currentColor" stroke="none"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/></svg>',
  voice: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="9" y="3.5" width="6" height="10.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg>',
  screen: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="4.5" width="18" height="12.5"/><path d="M8.5 20.5h7M12 17v3.5"/><polygon points="12 7.5 16 10.75 12 14 8 10.75"/></svg>',
  look: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><polygon points="12 3 14.6 9.4 21 12 14.6 14.6 12 21 9.4 14.6 3 12 9.4 9.4"/></svg>',
  ext: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5"/><path d="M12 21v-9m0 0 8-4.5M12 12 4 7.5"/></svg>',
  sys: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="5.5" width="18" height="13"/><path d="M6.5 9.5h2M11 9.5h2M15.5 9.5h2M7.5 14h9"/></svg>',
  commands: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
};
const SETTINGS_GROUP_CATS = {
  brain: ['brain', 'llm'],
  voice: ['hear'],
  screen: ['watch', 'hands'],
  look: ['you', 'look', 'habits'],
  ext: ['skills', 'plugins', 'builtin-plugins'],
  sys: ['keys'],
  data: ['dl', 'updates'],
  commands: ['commands'],
  dev: ['developer'],
};
const SETTINGS_LAYOUT_ICONS = {
  toHorizontal: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"><rect x="1.5" y="2" width="13" height="12"/><path d="M1.5 6h13M1.5 8.8h13"/></svg>',
  toVertical: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"><rect x="1.5" y="2" width="13" height="12"/><path d="M6 2v12"/></svg>',
};
const SETTINGS_H_ICONS = {
  commands: SETTINGS_ICONS.commands,
  system: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"><rect x="4" y="4" width="8" height="8"/><path d="M6.5 1.5V4M9.5 1.5V4M6.5 12v2.5M9.5 12v2.5M1.5 6.5H4M1.5 9.5H4M12 6.5h2.5M12 9.5h2.5"/></svg>',
  capri: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"><polygon points="8 1.5 9.8 6.2 14.5 8 9.8 9.8 8 14.5 6.2 9.8 1.5 8 6.2 6.2"/></svg>',
  actions: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"><polygon points="8 1.5 13.5 4.8 13.5 11.2 8 14.5 2.5 11.2 2.5 4.8"/><path d="M8 14.5V8m0 0 5.5-3.2M8 8 2.5 4.8"/></svg>',
  data: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"><rect x="2" y="2.5" width="12" height="3.2"/><rect x="2" y="6.9" width="12" height="3.2"/><path d="M2 12.8h12"/></svg>',
};
const SETTINGS_H_CATALOG = [
  {
    id: 'system', ru: 'Система', en: 'System',
    sections: [
      { id: 'brain', ru: 'Мозг', en: 'Brain', match: (sec) => sec.dataset.cat === 'brain' || sec.id === 'llm-replies' },
      { id: 'llm', ru: 'Параметры модели', en: 'Model settings', match: (sec) => sec.hasAttribute('data-llm-controls') },
      { id: 'watch', ru: 'Экран', en: 'Screen', match: (sec) => sec.dataset.cat === 'watch' },
      { id: 'keys', ru: 'Клавиши', en: 'Keys', match: (sec) => sec.dataset.cat === 'keys' },
    ],
  },
  {
    id: 'capri', ru: 'Капри', en: 'Capri',
    sections: [
      { id: 'look', ru: 'Облик', en: 'Look', match: (sec) => sec.dataset.cat === 'look' },
      { id: 'hear', ru: 'Слух', en: 'Hearing', match: (sec) => sec.dataset.cat === 'hear' },
      { id: 'habits', ru: 'Поведение', en: 'Behaviour', match: (sec) => sec.dataset.cat === 'habits' },
      { id: 'you', ru: 'Профиль', en: 'Profile', match: (sec) => sec.dataset.cat === 'you' },
    ],
  },
  {
    id: 'actions', ru: 'Действия', en: 'Actions',
    sections: [
      { id: 'hands', ru: 'Доступ', en: 'Access', match: (sec) => sec.dataset.cat === 'hands' },
      { id: 'skills', ru: 'Скиллы', en: 'Skills', match: (sec) => sec.dataset.cat === 'skills' },
      { id: 'plugins', ru: 'Плагины', en: 'Plugins', match: (sec) => sec.dataset.cat === 'plugins' },
      { id: 'builtin-plugins', ru: 'Встроенные плагины', en: 'Built-in plugins', match: (sec) => sec.dataset.cat === 'builtin-plugins' },
    ],
  },
  {
    id: 'commands', ru: 'Команды', en: 'Commands',
    sections: [
      { id: 'commands', ru: 'Команды', en: 'Commands', match: (sec) => sec.dataset.cat === 'commands' },
    ],
  },
  {
    id: 'data', ru: 'Данные', en: 'Data',
    sections: [
      { id: 'dl', ru: 'Загрузки', en: 'Downloads', match: (sec) => sec.dataset.cat === 'dl' },
      { id: 'updates', ru: 'Обновления', en: 'Updates', match: (sec) => sec.dataset.cat === 'updates' },
      { id: 'developer', ru: 'Разработчику', en: 'Developer', match: (sec) => sec.dataset.cat === 'developer' },
      { id: 'all', ru: 'Все настройки', en: 'All settings', match: (sec) => sec.dataset.cat !== 'extras' },
    ],
  },
];
function groupForCat(cat) {
  if (cat === 'all') return 'all';
  for (const [group, cats] of Object.entries(SETTINGS_GROUP_CATS)) {
    if (cats.includes(cat)) return group;
  }
  return 'brain';
}
let settingsCategory = 'brain';
let settingsCategoryTouched = false;
let settingsSidebarOpen = true;
let settingsLayout = 'vertical';
function currentSettingsLayout() {
  return s.more?.theme === 'nightcity' ? 'vertical' : settingsLayout;
}
let settingsSelectionToken = 0;
let settingsSelectionAnimations = [];
let settingsSelectionFadingOut = false;
try {
  if (localStorage.getItem('mf-settings-layout') === 'horizontal') settingsLayout = 'horizontal';
} catch { /* no storage */ }
let settingsHPrimary = 'system';
let settingsHSub = 'brain';
const settingsHRemembered = new Map([['system', 'brain'], ['capri', 'look'], ['actions', 'hands'], ['commands', 'commands'], ['data', 'dl']]);
function verticalGroupForHSub(subId) {
  if (subId === 'all') return 'all';
  if (subId === 'brain' || subId === 'llm') return 'brain';
  if (subId === 'hear') return 'voice';
  if (subId === 'watch' || subId === 'hands') return 'screen';
  if (subId === 'look' || subId === 'habits') return 'look';
  if (subId === 'skills' || subId === 'plugins' || subId === 'builtin-plugins') return 'ext';
  if (subId === 'dl' || subId === 'updates') return 'data';
  if (subId === 'you') return 'look';
  if (subId === 'keys') return 'sys';
  if (subId === 'commands') return 'commands';
  if (subId === 'developer') return 'dev';
  return 'brain';
}
function setHorizontalSelection(primaryId, subId) {
  const group = SETTINGS_H_CATALOG.find((item) => item.id === primaryId) || SETTINGS_H_CATALOG[0];
  settingsHPrimary = group.id;
  const candidate = subId || settingsHRemembered.get(group.id) || group.sections[0].id;
  const sub = group.sections.find((sec) => sec.id === candidate) || group.sections[0];
  settingsHSub = sub.id;
  settingsHRemembered.set(group.id, sub.id);
  settingsCategory = verticalGroupForHSub(sub.id);
}
function syncHorizontalFromVertical(cat) {
  const map = {
    brain: ['system', 'brain'],
    voice: ['capri', 'hear'],
    screen: ['system', 'watch'],
    look: ['capri', 'look'],
    ext: ['actions', 'skills'],
    sys: ['system', 'keys'],
    data: ['data', 'updates'],
    commands: ['commands', 'commands'],
    dev: ['data', 'developer'],
    all: ['data', 'all'],
  };
  const [primaryId, subId] = map[cat] || ['system', 'brain'];
  setHorizontalSelection(primaryId, subId);
}
function horizontalTargetForSection(sec) {
  if (sec) {
    for (const group of SETTINGS_H_CATALOG) {
      for (const sub of group.sections) {
        if (sub.id !== 'all' && sub.match(sec)) return { primaryId: group.id, subId: sub.id };
      }
    }
  }
  return { primaryId: 'data', subId: 'all' };
}
function isExtensionsSettingsVisible() {
  return currentSettingsLayout() === 'horizontal'
    ? ['skills', 'plugins', 'builtin-plugins', 'all'].includes(settingsHSub)
    : ['ext', 'all'].includes(settingsCategory);
}
function isHearingSettingsVisible() {
  return currentSettingsLayout() === 'horizontal'
    ? ['hear', 'all'].includes(settingsHSub)
    : ['voice', 'all'].includes(settingsCategory);
}
function toggleSettingsLayout() {
  if (currentSettingsLayout() === 'vertical') {
    if (verticalGroupForHSub(settingsHSub) !== settingsCategory) syncHorizontalFromVertical(settingsCategory);
    settingsLayout = 'horizontal';
  } else {
    settingsCategory = verticalGroupForHSub(settingsHSub);
    settingsLayout = 'vertical';
  }
  try { localStorage.setItem('mf-settings-layout', settingsLayout); } catch { /* no storage */ }
  showSettingsSelection().then(() => { if (currentSettingsLayout() === 'vertical') scrollToSettingsSection(); });
}

function scrollToSettingsSection() {
  const heading = settingsHSub === 'keys' ? $('h-keys') : settingsHSub === 'dl' ? $('h-dl') : null;
  heading?.scrollIntoView({ block: 'start', behavior: calm() ? 'instant' : 'smooth' });
}

function showSettingsSelection() {
  closeDropdown();
  const content = document.querySelector('.settings-content');
  if (isCapriTheme()) {
    settingsSelectionToken++;
    settingsSelectionAnimations.forEach(animation => animation.cancel());
    settingsSelectionAnimations = [];
    settingsSelectionFadingOut = false;
    renderSettingsSections(true);
    if (isExtensionsSettingsVisible()) renderExtensions();
    return Promise.resolve();
  }
  const token = ++settingsSelectionToken;
  settingsSelectionAnimations.forEach(animation => animation.cancel());
  settingsSelectionAnimations = [];
  const render = () => {
    if (token !== settingsSelectionToken) return;
    settingsSelectionFadingOut = false;
    renderSettingsSections();
    if (isExtensionsSettingsVisible()) renderExtensions();
    const entering = [...content.querySelectorAll(':scope > section:not([hidden])')];
    if (!calm() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      settingsSelectionAnimations = entering.map(section => section.animate(
        [{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' },
      ));
    }
  };
  const leaving = [...content.querySelectorAll(':scope > section:not([hidden])')];
  if (!leaving.length || calm() || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    settingsSelectionFadingOut = false;
    render();
    return Promise.resolve();
  }
  settingsSelectionFadingOut = true;
  settingsSelectionAnimations = leaving.map(section => section.animate(
    [{ opacity: 1 }, { opacity: 0 }], { duration: 100, easing: 'ease-in' },
  ));
  return Promise.allSettled(settingsSelectionAnimations.map(animation => animation.finished)).then(render);
}
function wireVerticalSettingsKeyboard() {
  const nav = $('settings-sections');
  if (!nav || nav.dataset.kbdWired) return;
  nav.dataset.kbdWired = '1';
  nav.addEventListener('keydown', (e) => {
    const buttons = [...nav.querySelectorAll('button.settings-nav-btn')];
    if (!buttons.length) return;
    let nextIndex = -1;
    const current = Math.max(0, buttons.indexOf(document.activeElement.closest('.settings-nav-btn') || nav.querySelector('.settings-nav-btn.on')));
    if (e.key === 'ArrowDown') nextIndex = (current + 1) % buttons.length;
    else if (e.key === 'ArrowUp') nextIndex = (current - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = buttons.length - 1;
    if (nextIndex < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const targetGroup = buttons[nextIndex]?.dataset.group;
    if (!targetGroup) return;
    buttons[nextIndex].click();
    nav.querySelector(`button.settings-nav-btn[data-group="${targetGroup}"]`)?.focus();
  });
}
function wireHorizontalSettingsKeyboard() {
  const primaryEl = $('settings-h-primary');
  const secondaryEl = $('settings-h-secondary');
  if (!primaryEl || !secondaryEl || primaryEl.dataset.kbdWired) return;
  primaryEl.dataset.kbdWired = '1';
  primaryEl.addEventListener('keydown', (e) => {
    const offset = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!offset && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
    if (offset) {
      const idx = SETTINGS_H_CATALOG.findIndex((g) => g.id === settingsHPrimary);
      const next = SETTINGS_H_CATALOG[(idx + SETTINGS_H_CATALOG.length + offset) % SETTINGS_H_CATALOG.length];
      setHorizontalSelection(next.id, undefined);
      showSettingsSelection();
      primaryEl.querySelector('.settings-h-tab.on')?.focus();
    } else {
      secondaryEl.querySelector('.settings-h-sub.on')?.focus();
    }
  });
  secondaryEl.addEventListener('keydown', (e) => {
    const offset = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!offset && e.key !== 'ArrowUp') return;
    e.preventDefault();
    e.stopPropagation();
    if (offset) {
      const group = SETTINGS_H_CATALOG.find((g) => g.id === settingsHPrimary) || SETTINGS_H_CATALOG[0];
      const idx = group.sections.findIndex((sec) => sec.id === settingsHSub);
      const next = group.sections[(idx + group.sections.length + offset) % group.sections.length];
      setHorizontalSelection(group.id, next.id);
      showSettingsSelection();
      secondaryEl.querySelector('.settings-h-sub.on')?.focus();
    } else {
      primaryEl.querySelector('.settings-h-tab.on')?.focus();
    }
  });
}
function renderLlmSettings() {
  const root = $('reply-advanced') || document.querySelector('[data-page="settings"] .settings-content');
  const titleText = s.lang === 'ru' ? 'Параметры модели' : 'Model settings';
  for (const [cat, title] of [['llm', titleText]]) {
    let section = root.querySelector('[data-llm-controls]');
    if (!section) {
      section = el('section');
      section.dataset.cat = cat;
      section.dataset.llmControls = '';
      root.append(section);
    }
    section.replaceChildren(el('h3', {textContent:title}));
    const add = (label, note, toggle, key, fallback, text = false) => {
      const enabled = s.more[toggle] === true;
      const field = el('fieldset', {disabled:!enabled});
      field.style.cssText = 'border:0;padding:10px 0;min-width:0;opacity:' + (enabled ? '1' : '.4');
      const input = text ? el('textarea', {rows:6,maxLength:4000,value:s.more[key] || '',placeholder:'Например: объясняй спокойно, подробно и с примерами'})
        : el('input', {type:'range',min:0,max:200,step:1,value:s.more[key] ?? fallback});
      input.id = key;
      input.setAttribute('aria-label', label);
      const value = el('output', {textContent:text ? '' : (Number(input.value)/100).toFixed(2)});
      if (!text) input.oninput = () => { value.textContent = (Number(input.value)/100).toFixed(2); };
      input.onchange = () => act('set', {key, value:text ? input.value : Number(input.value)});
      field.append(input, value);
      section.append(switchLine([label,note],enabled,set(toggle)), field);
    };
    {
      add('Температура','Ниже — более предсказуемые слова; выше — больше разнообразия и креативности. Высокие значения могут ухудшать точность.','llmTemperatureOn','llmTemperature',85);
      add('Штраф за повтор','0 — без дополнительного штрафа; выше — меньше повторяющихся слов. Слишком высокий штраф может ухудшать связность.','llmRepeatOn','llmRepeatPenalty',30);
      const setting = (label, note, key, options, fallback) => {
        const control = choice(options, s.more[key] ?? fallback, (value) => act('set', { key, value }));
        control.id = key; control.setAttribute('aria-label', label);
        const cli = ['claude','claudeplan','chatgptplan'].includes(s.provider);
        const reasoningSupported = ['ollama','claude','claudeplan','chatgptplan'].includes(s.provider) || s.provider === 'openai' && /^(?:gpt-[5-9](?:[.-]|$)|o[134](?:-|$))/.test(String(s.model || ''));
        if (key === 'llmMaxTokens' && cli || key === 'llmReasoning' && !reasoningSupported) {
          control.disabled = true;
          note += ' Для выбранного провайдера или модели недоступно.';
        }
        const field = fieldWithHint(label, note, control);
        section.append(field);
      };
      setting('Максимум токенов ответа','Лимит одного ответа, включая размышления, если они учитываются моделью. Авто — штатный лимит. В режимах подписки лимитом управляет приложение провайдера.','llmMaxTokens',[[0,'Автоматически'],[1024,'1024'],[2048,'2048'],[4096,'4096'],[8192,'8192'],[16384,'16384'],[32768,'32768']],0);
      setting('Уровень рассуждений','Применяется к поддерживаемым OpenAI-моделям, Ollama и режимам подписки. Для остальных провайдеров этот параметр не передаётся.','llmReasoning',[['auto','Авто'],['low','Низкий'],['medium','Средний'],['high','Высокий']],'auto');
      section.append(el('p',{className:'hint',textContent:'Выключенные параметры не передаются модели. Поддержка зависит от провайдера: Anthropic — температура до 1, без штрафа; режимы подписки управляют генерацией самостоятельно.'}));
    }
    cp.enhance(section);
  }
}
const tabOffsets = new Map();
let displayedTab;
function preserveTabScroll(draw) {
  const main = document.querySelector('main');
  const key = page === 'settings' ? [page, settingsCategory, settingsHPrimary, settingsHSub].join('/')
    : page === 'notes' ? page + '/' + personaTab : page;
  if (displayedTab) tabOffsets.set(displayedTab, main.scrollTop);
  displayedTab = key;
  const top = tabOffsets.get(key) ?? 0;
  draw();
  if (main.scrollTop !== top) main.scrollTop = top;
}
function renderSettingsSections(selectionOnly = false) {
  if (page === 'settings') return preserveTabScroll(() => drawSettingsSections(selectionOnly));
  drawSettingsSections(selectionOnly);
}
function drawSettingsSections(selectionOnly) {
  const ru = s.lang === 'ru';
  if (!selectionOnly) {
    renderDanceControls(ru);
    renderAgentDiagnostics();
    $('dev-memory-path').textContent = s.memoryDir || '';
    $('dev-memory-open').textContent = ru ? 'Открыть каталог памяти' : 'Open memory folder';
  }
  if (settingsCategory !== 'all' && !SETTINGS_GROUP_CATS[settingsCategory]) {
    settingsCategory = groupForCat(settingsCategory);
  }
  const settingsPage = document.querySelector('.page[data-page=settings]');
  settingsPage.classList.remove('settings-sidebar-open');
  settingsPage.dataset.settingsLayout = currentSettingsLayout();
  if ($('settings-sidebar-toggle')) $('settings-sidebar-toggle').setAttribute('aria-expanded', 'true');
  if ($('settings-nav-label')) $('settings-nav-label').textContent = ru ? 'Разделы' : 'Sections';
  const toggleBtn = $('settings-layout-toggle');
  if (toggleBtn) {
    const isHoriz = currentSettingsLayout() === 'horizontal';
    const title = isHoriz
      ? (ru ? 'Вертикальное меню разделов' : 'Vertical sections menu')
      : (ru ? 'Горизонтальное меню разделов' : 'Horizontal sections menu');
    const shortLabel = isHoriz ? (ru ? 'Верт.' : 'Vert.') : (ru ? 'Гориз.' : 'Horiz.');
    toggleBtn.setAttribute('aria-pressed', String(isHoriz));
    toggleBtn.title = title;
    toggleBtn.setAttribute('aria-label', title);
    if (toggleBtn.dataset.label !== shortLabel) {
      toggleBtn.dataset.label = shortLabel;
      toggleBtn.innerHTML = `<span class="settings-layout-toggle__ico" aria-hidden="true">${isHoriz ? SETTINGS_LAYOUT_ICONS.toVertical : SETTINGS_LAYOUT_ICONS.toHorizontal}</span><span class="settings-layout-toggle__text">${shortLabel}</span>`;
    }
    toggleBtn.onclick = () => toggleSettingsLayout();
  }
  const groups = ru
    ? [
        ['all', 'Все настройки'],
        ['brain', 'Мозг и LLM'],
        ['voice', 'Слух'],
        ['screen', 'Экран и руки'],
        ['look', 'Капри и облик'],
        ['ext', 'Скиллы и плагины'],
        ['sys', 'Клавиши'],
        ['data', 'Система'],
        ['commands', 'Команды'],
        ['dev', 'Разработчику'],
      ]
    : [
        ['all', 'All settings'],
        ['brain', 'Brain & LLM'],
        ['voice', 'Hearing'],
        ['screen', 'Screen & Hands'],
        ['look', 'Capri & Look'],
        ['ext', 'Skills & Plugins'],
        ['sys', 'Keys'],
        ['data', 'System'],
        ['commands', 'Commands'],
        ['dev', 'Developer'],
      ];
  const nav = $('settings-sections');
  renderSettingsNav(nav, s.lang, groups, settingsCategory, ([key, label]) => {
    const ico = el('span', { className: 'settings-nav-ico', 'aria-hidden': 'true' });
    ico.innerHTML = SETTINGS_ICONS[key] || SETTINGS_H_ICONS[key] || SETTINGS_ICONS.all;
    const button = el('button', {
      type: 'button',
      className: 'settings-nav-btn',
      onclick: () => {
        if (settingsCategory === key) return;
        settingsCategoryTouched = true;
        syncHorizontalFromVertical(key);
        showSettingsSelection();
      },
    }, ico, el('b', { textContent: label }));
    button.dataset.group = key;
    return button;
  });
  const hNav = $('settings-h-nav');
  const isHoriz = currentSettingsLayout() === 'horizontal';
  nav.hidden = isHoriz;
  if (hNav) hNav.hidden = !isHoriz;
  const activeGroup = SETTINGS_H_CATALOG.find((g) => g.id === settingsHPrimary) || SETTINGS_H_CATALOG[0];
  const activeSub = activeGroup.sections.find((sec) => sec.id === settingsHSub) || activeGroup.sections[0];
  settingsHPrimary = activeGroup.id;
  settingsHSub = activeSub.id;
  settingsHRemembered.set(activeGroup.id, activeSub.id);
  if (isHoriz && hNav) {
    const primaryEl = $('settings-h-primary');
    const secondaryEl = $('settings-h-secondary');
    renderSettingsNav(primaryEl, s.lang, SETTINGS_H_CATALOG, activeGroup.id, group => {
      const ico = el('span', { className: 'settings-h-tab__ico', 'aria-hidden': 'true' });
      ico.innerHTML = SETTINGS_H_ICONS[group.id] || '';
      const button = el('button', {
        type: 'button',
        className: 'settings-h-tab',
        onclick: () => {
          if (settingsHPrimary === group.id) return;
          setHorizontalSelection(group.id, undefined);
          showSettingsSelection();
        },
      }, ico, el('span', { textContent: ru ? group.ru : group.en }));
      button.dataset.primary = group.id;
      return button;
    }, true);
    renderSettingsNav(secondaryEl, `${s.lang}:${activeGroup.id}`, activeGroup.sections, activeSub.id, sub => {
      const button = el('button', {
        type: 'button',
        className: 'settings-h-sub',
        onclick: () => {
          if (settingsHSub === sub.id) return;
          setHorizontalSelection(activeGroup.id, sub.id);
          showSettingsSelection();
        },
      }, sub.id === 'all' ? el('span', { textContent: ru ? sub.ru : sub.en }) : (ru ? sub.ru : sub.en));
      button.dataset.sub = sub.id;
      return button;
    }, true);
  }
  const allowedCats = settingsCategory === 'all' ? null : new Set(SETTINGS_GROUP_CATS[settingsCategory] || []);
  if (!settingsSelectionFadingOut) for (const section of document.querySelectorAll('[data-page="settings"] .settings-content > section')) {
    if (section.dataset.cat === 'extras') {
      section.hidden = true;
    } else if (isHoriz) {
      section.hidden = !activeSub.match(section);
    } else {
      section.hidden = allowedCats !== null && !allowedCats.has(section.dataset.cat);
    }
  }
  $('extension-create-shell').hidden = !isExtensionsSettingsVisible() || ($('extension-create-form').hidden && !$('extension-status').textContent);
  const editingCommands=page==='settings'&&settingsCategory==='commands';
  if(editingCommands!==commandTabOpen)resizeCommands(editingCommands);
  commandTabOpen=editingCommands;
  if (page === 'settings' && (settingsCategory === 'commands' || settingsCategory === 'all' || currentSettingsLayout() === 'horizontal' && settingsHSub === 'commands')) renderLocalCommands();
  liveMeter();
}
function renderDanceControls(ru) {
  $('h-dev-dance').textContent = ru ? 'Танцы Капри' : 'Capri’s dances';
  $('dev-dance-switch').replaceChildren(switchLine([
    ru ? 'Танцы под музыку' : 'Dance to music',
    ru ? 'Экспериментальная функция. Капри танцует с перерывами, когда распознаёт музыку.'
       : 'Experimental. Capri dances with breaks when she detects music.',
  ], s.more.danceEnabled === true, set('danceEnabled')));
}

function renderSettingsNav(root, contentKey, items, selection, build, roving = false) {
  if (root.dataset.contentKey !== contentKey) {
    root.dataset.contentKey = contentKey;
    root.replaceChildren(...items.map(build));
  }
  for (const button of root.children) {
    const active = (button.dataset.group || button.dataset.primary || button.dataset.sub) === selection;
    if (button.classList.contains('on') !== active) button.classList.toggle('on', active);
    const current = active ? 'page' : 'false';
    if (button.getAttribute('aria-current') !== current) button.setAttribute('aria-current', current);
    if (roving) button.tabIndex = active ? 0 : -1;
  }
}

async function renderExtensions() {
  const ru = s.lang === 'ru';
  $('h-skills').textContent = ru ? 'Скиллы' : 'Skills';
  $('h-plugins').textContent = ru ? 'Плагины' : 'Plugins';
  $('h-builtin-plugins').textContent = ru ? 'Встроенные плагины' : 'Built-in plugins';
  $('builtin-plugins-hint').textContent = ru ? 'Рабочие процессы используют выбранную модель и запускаются только по подходящим задачам. Фоновых вызовов нет.' : 'Workflows use your selected model and activate only for relevant tasks. They make no background calls.';
  $('skills-hint').textContent = ru ? 'Скилл — инструкция для Капри. Он меняет подход к задаче, но сам не запускает программу.' : 'A skill gives Capri task instructions; it does not run a program by itself.';
  $('plugins-hint').textContent = ru ? 'Плагин добавляет инструмент агента. Встроенные группы работают сразу; новый плагин — шаблон, его код нужно настроить в папке и включить. При запуске Капри спросит разрешение.' : 'A plugin adds an agent tool. Built-in groups work immediately; a new plugin is a template to edit in its folder and enable. Capri asks before running it.';
  $('skill-create').textContent = ru ? '+ Новый скилл' : '+ New skill';
  $('plugin-create').textContent = ru ? '+ Новый плагин' : '+ New plugin';
  $('skill-import').textContent = ru ? '+ Загрузить SKILL.md' : '+ Import SKILL.md';
  $('plugin-import').textContent = ru ? '+ Загрузить плагин' : '+ Import plugin';
  $('skill-folder').textContent = ru ? 'Папка скиллов' : 'Skills folder';
  $('plugin-folder').textContent = ru ? 'Папка плагинов' : 'Plugins folder';
  $('extension-examples').textContent = ru ? 'Примеры' : 'Examples';
  $('extension-save').textContent = ru ? 'Создать' : 'Create';
  $('extension-cancel').textContent = ru ? 'Отмена' : 'Cancel';
  $('extension-name').placeholder = ru ? 'Название' : 'Name';
  $('extension-description').placeholder = ru ? 'Описание или инструкция' : 'Description or instructions';
  try {
    const registry = await mf.extensions();
    const rows = (kind, entries) => entries.map(entry => el('div', { className: 'extension-item' },
      el('div', {}, el('b', { textContent: entry.name || entry.id }), el('small', { textContent: entry.description || entry.id }), kind === 'plugin' && entry.tools?.length ? el('small', { className: 'extension-item__tools', textContent: `${ru ? 'Действия' : 'Tools'}: ${entry.tools.slice(0, 6).join(', ')}${entry.tools.length > 6 ? ` +${entry.tools.length - 6}` : ''}` }) : null),
      el('div', {className:'extension-actions'}, kind === 'plugin' && entry.view && entry.enabled ? el('button',{type:'button',textContent:ru?'Открыть':'Open',onclick:()=>openPluginView(entry.id,entry.name)}) : null,
      el('button', { type: 'button', className: entry.enabled ? 'on' : '', textContent: entry.enabled ? (ru ? 'Включён' : 'On') : (ru ? 'Выключен' : 'Off'),
        onclick: async () => { try { await mf.extensionToggle(kind, entry.id, !entry.enabled); await renderExtensions(); } catch (error) { $('extension-status').textContent = error.message; $('extension-create-shell').hidden = false; } } })))); 
    const grouped = (kind, entries) => [
      el('h4', { className: 'extension-list__heading', textContent: ru ? 'Встроенные' : 'Built in' }), ...rows(kind, entries.filter(entry => entry.builtin)),
      el('h4', { className: 'extension-list__heading', textContent: ru ? 'Мои' : 'Mine' }),
      ...(entries.some(entry => !entry.builtin) ? rows(kind, entries.filter(entry => !entry.builtin)) : [el('p', { className: 'hint', textContent: ru ? 'Пока пусто.' : 'Nothing here yet.' })]),
    ];
    $('skill-list').replaceChildren(...grouped('skill', registry.skills));
    $('plugin-list').replaceChildren(...grouped('plugin', registry.plugins.filter(entry => !entry.workflow)));
    $('builtin-plugin-list').replaceChildren(...rows('plugin', registry.plugins.filter(entry => entry.workflow)));
    $('extension-status').textContent = registry.errors?.join(' · ') || '';
    renderSettingsSections();
  } catch (error) { $('extension-status').textContent = error.message || String(error); renderSettingsSections(); }
}

async function saveRole() {
  const patch = {};
  for (const [id, theirs] of [['role', DEFAULT_ROLE], ['character', DEFAULT_CHARACTER]]) {
    const text = $(id).value.trim();
    patch[id] = text === theirs.trim() ? '' : text;
  }
  const result = await act('saveRole', patch);
  if (!result.ok) return;
  for (const id of ['role', 'character']) {
    delete $(id).dataset.dirty;
  }
  renderRole();
  status(t.roleSaved, 'good');
}

// The send button keeps its size and only swaps its mark: an arrow while it sends, a square while she works.
function setSendBusy(busy, ru = s?.lang === 'ru') {
  const send = $('c-send');
  if (!send) return;
  send.classList.toggle('is-stop', Boolean(busy));
  send.setAttribute('aria-label', busy ? (ru ? 'Остановить' : 'Stop') : (ru ? 'Отправить' : 'Send'));
  send.title = send.getAttribute('aria-label');
}

function renderFooter() {
  const ru = s.lang === 'ru';
  const hidden = Boolean(s.capri.screenHidden);
  const muted = Boolean(s.capri.muted);
  $('foot-toggle-key').textContent = (s.more?.shortcuts?.visible || 'Control+Alt+C').replaceAll('Control', 'Ctrl');
  $('foot-toggle-lbl').textContent = hidden ? (ru ? 'Показать Капри' : 'Show Capri') : (ru ? 'Свернуть Капри' : 'Fold Capri');
  $('foot-toggle-capri').classList.toggle('is-active', hidden);
  $('foot-toggle-capri').setAttribute('aria-pressed', String(hidden));
  $('foot-mute-lbl').textContent = muted ? (ru ? 'Звук выкл' : 'Muted') : (ru ? 'Без звука' : 'Mute');
  $('foot-mute').classList.toggle('is-active', muted);
  $('foot-mute').setAttribute('aria-pressed', String(muted));
  $('foot-new-lbl').textContent = ru ? 'Новый чат' : 'New chat';
  $('foot-quit-lbl').textContent = ru ? 'Выйти' : 'Quit';
}

function preserveControlFocus() {
  const control = document.activeElement;
  if (!control?.matches('button,input,textarea,[tabindex]')) return () => {};
  const anchor = control.closest('[id]');
  if (!anchor) return () => {};
  const path = [];
  for (let node = control; node !== anchor; node = node.parentElement) path.unshift([...node.parentElement.children].indexOf(node));
  const name = node => node?.getAttribute('aria-label') || node?.getAttribute('title') || '';
  const start = control.selectionStart, end = control.selectionEnd;
  return () => {
    if (control.isConnected || document.activeElement !== document.body) return;
    const next = path.reduce((node, index) => node?.children[index], $(anchor.id));
    if (next?.tagName !== control.tagName || name(next) !== name(control) || next.closest('[hidden]')) return;
    next.focus({ preventScroll: true });
    if (start != null && end != null) next.setSelectionRange(start, end);
  };
}

const panelState = new Map();

function renderChangedPanels() {
  const m = s.more;
  const { capri, hearing, watch, dl, provider, providers } = s;
  const common = [s.lang, m.theme];
  const panels = [
    [renderBrain, provider, providers, s.platform, s.local, s.models, s.model, s.modelsError, s.brain, s.missing, s.downloading, dl?.live, dl?.pull],
    [renderEars, hearing],
    [renderWatch, watch, m.snipEnabled],
    [renderCapri, capri, m.adultMode, m.allowSwearing, s.mood?.dominant, m.shortcuts?.visible, s.keys?.hotkey],
    [renderDevice, s.platform, s.device, provider, providers, s.model, s.models, s.local, s.modelsError, m.chatEffort],
    [renderDownloads, dl, s.missing],
    [renderYou, m.userName, m.lang, m.langs],
    [renderReply, m.replyLen, s.device?.speed],
    [renderHands, capri.pcControl, capri.fullAccess, m.pcReact, m.winErrors, m.fileReact, m.webAlways, m.browserOnlySearch],
    [renderLook, m.sfxVol ?? s.sfxVol, m.glowEnabled, m.glitterEnabled, m.glitterAmount, m.clickEffect, m.playerStyle, m.miniPlayerView, m.islandPosition, m.scale, m.fps, m.smoothWindowMotion, m.motion, m.dialogStyle, m.rest],
    [renderHabits, capri.wander, capri.possess, capri.muted, m.browserMiniPlayer, m.playerVisible, m.playerPinned, m.pinShortcut, m.follow, m.screens, m.stowedTalk, m.startup],
    [renderKeys, m.quickBinds, m.shortcuts, m.backpackRoot, s.platform],
    [renderExtras],
    [renderRole, m.dialogStyle, m.role, m.character, m.adultMode, m.allowSwearing, m.chatEffort],
    [renderReminders, s.reminders],
    [renderPersonaLabels],
    [renderNotes, s.notes],
    [renderMood, s.mood, m.motion],
    [renderLlmSettings, m.llmTemperatureOn, m.llmTemperature, m.llmRepeatOn, m.llmRepeatPenalty, m.llmMaxTokens, m.llmReasoning],
    [renderFooter, m.shortcuts?.visible, capri.muted, capri.screenHidden],
  ];
  const restore = preserveControlFocus();
  let changed = false;
  for (const [draw, ...values] of panels) {
    const signature = JSON.stringify([...common, ...values]);
    if (signature === panelState.get(draw)) continue;
    draw();
    panelState.set(draw, signature);
    changed = true;
  }
  if (changed) cp.enhance();
  restore();
}

function renderPageVisibility() {
  preserveTabScroll(drawPageVisibility);
}
function drawPageVisibility() {
  if(page==='commands')renderLocalCommands();
  const roleOpen = page === 'notes' && personaTab === 'role';
  for (const panel of document.querySelectorAll('.page')) {
    panel.hidden = panel.dataset.page !== page && !(roleOpen && panel.dataset.page === 'role');
  }
  window.capriDesktop?.setMode(page==='main'?'desktop':page==='vault'?'vault':'none');
  document.querySelectorAll('#persona-subnav button[data-personatab]').forEach((btn) => {
    const active = btn.dataset.personatab === personaTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  if ($('mood-card')) $('mood-card').hidden = personaTab !== 'mood';
  if ($('memory-card')) $('memory-card').hidden = personaTab !== 'memory';
  moveMemoryRails();
  moveRoleRail();
  const moodVisible = page === 'notes' && personaTab === 'mood' && !document.hidden;
  if (moodVisible && !moodView) renderMood();
  else moodView?.setActive(moodVisible);
}

let commandTabOpen=false;
function renderLocalCommands(){
  const root=$('local-commands');

  if(!root)return;
  if(root.firstChild){
    return;
  }
  window.capriCommands={expand:()=>{if(settingsCategory==='commands')resizeCommands(true);},
    build:()=>{
      chatMode='dialog';
      setPage('chat');
      const box=$('c-input');
      box.value='/собрать '+box.value.replace(/^\/собрать /,'');
      growInput();
      box.focus();
      box.setSelectionRange(box.value.length,box.value.length);
    },systemActions:()=>s.systemActions||[],graphs:()=>s.commandGraphs||[],act:async(name,arg)=>{
    const response=await mf.act(name,arg);
    if(response.state)s.commandGraphs=response.state.commandGraphs;
    return response;
  }};
  root.append(el('iframe',{src:'command-editor.html',title:personaText('Конструктор команд', 'Command editor'),className:'command-editor-frame'}));
}

function render() {
  t = { ...T.en, ...(T[s.lang] || {}) };
  const languageChanged = document.documentElement.lang !== s.lang;
  document.documentElement.lang = s.lang;
  if (languageChanged) {
    const editor = document.querySelector('.command-editor-frame');
    if (editor) {
      editor.title = personaText('Конструктор команд', 'Command editor');
      editor.contentWindow?.refreshCommandEditorLanguage?.();
    }
  }
  applyTheme(s.more?.theme);
  const glitter = s.more?.glitterEnabled === false ? 0 : Math.min(2, Math.max(0, (s.more?.glitterAmount ?? 100) / 100));
  const brand = document.querySelector('.bar-brand');
  setBrandGlitter(brand, s.more?.theme === 'capri' ? glitter : 0);
  if (!settingsCategoryTouched) {
    settingsCategory = 'all';
    settingsCategoryTouched = true;
  }
  configureWindowEffects({muted:s.capri.muted,volume:(s.more?.sfxVol??s.sfxVol??70)/100,fps:s.more?.fps});
  cp.setMotion(s.more?.motion);
  if (calm()) tabAnimation?.cancel();
  cp.setFps(s.more?.fps || '60');
  $('ver').textContent = `v${String(s.version).replace(/^(\d+\.\d+)\.0$/, '$1')}`;
  $('top-search').placeholder = t.searchPlaceholder;
  $('top-search').setAttribute('aria-label', t.searchPlaceholder);
  if ($('open-search')) {
    const searchLabel = s.lang === 'ru' ? 'Поиск настроек' : 'Search settings';
    $('open-search').title = `${searchLabel} (/)`;
    $('open-search').setAttribute('aria-label', searchLabel);
  }
  if ($('search-modal-title')) $('search-modal-title').textContent = s.lang === 'ru' ? 'Поиск настроек' : 'Search settings';
  if ($('c-web')) {
    let label = $('c-web').querySelector('.web-label');
    if (!label) { label = el('span', { className: 'web-label' }); $('c-web').append(label); }
    label.textContent = s.lang === 'ru' ? 'Поиск' : 'Search';
    $('c-web').setAttribute('aria-pressed', String(s.more.chatWeb !== false));
    $('c-web').title = s.lang === 'ru' ? 'Автопоиск перед ответом. Поиск по явному запросу остаётся доступен.' : 'Automatic search before replying. Explicit search requests remain available.';
    $('c-web').setAttribute('aria-label', $('c-web').title);
  }
  renderTabs();
  renderPageVisibility();
  renderChangedPanels();
  renderSettingsSections();
  if (page === 'settings' && isExtensionsSettingsVisible()) renderExtensions();
  if (page === 'chat') renderChatSoon();
}


let settingsClosing = false, cancelSettingsExit;
function closeSettings() {
  if (settingsClosing || document.hidden) return;
  settingsClosing = true;
  mf.closing?.();
  closeDropdown();
  tabAnimation?.cancel();
  cancelSettingsExit = sharpExit(document.querySelector('.frame'), () => mf.close(), {sound:false});
}
function wire() {
  $('c-sidebar-toggle').replaceChildren(icon('menu'));
  if ($('home-open-chat')) $('home-open-chat').onclick = () => setPage('chat');
  if ($('home-open-keys')) $('home-open-keys').onclick = () => setPage('keys');
  if ($('home-quick-talk')) $('home-quick-talk').onclick = () => $('talk')?.click();
  if ($('home-quick-bring')) $('home-quick-bring').onclick = () => $('bring')?.click();
  if ($('home-quick-hide')) $('home-quick-hide').onclick = () => $('hide')?.click();
  const codeFiles = [{ name: 'Новый файл', path: null, content: '', saved: '' }];
  let codeActive = codeFiles[0];
  const codeEditor = $('code-editor');
  const showCodeFile = (file) => {
    codeActive = file; codeEditor.value = file.content;
    updateCodePosition();
    $('code-filename').textContent = file.path || file.name;
    $('code-file-tabs').replaceChildren(...codeFiles.map((item) => {
      const tab = el('div', { className: `code-file-tab${item === codeActive ? ' on' : ''}`, role: 'tab', tabIndex: 0, textContent: `${item.name}${item.content !== item.saved ? ' ●' : ''}` });
      tab.onclick = () => { codeActive.content = codeEditor.value; showCodeFile(item); };
      tab.onkeydown = (event) => { if (event.key === 'Enter') tab.click(); };
      tab.append(el('button', { type: 'button', className: 'close', textContent: '×', title: 'Закрыть вкладку', onclick: async (event) => {
        event.stopPropagation(); codeActive.content = codeEditor.value;
        if (item.content !== item.saved) {
          const choice = await mf.codeCloseConfirm(item.name);
          if (choice === 2) return;
          if (choice === 0) { const saved = await mf.codeSave(item.content, item.path); if (!saved) return; }
        }
        const index = codeFiles.indexOf(item); codeFiles.splice(index, 1);
        if (!codeFiles.length) codeFiles.push({ name: 'Новый файл', path: null, content: '', saved: '' });
        showCodeFile(codeFiles[Math.min(index, codeFiles.length - 1)]);
      } }));
      return tab;
    }));
  };
  const updateCodePosition = () => {
    const before = codeEditor.value.slice(0, codeEditor.selectionStart).split('\n');
    $('code-position').textContent = `Строка ${before.length}, столбец ${before.at(-1).length + 1} · ${codeEditor.value.length} символов · UTF-8`;
    $('code-lines').textContent = Array.from({length: codeEditor.value.split('\n').length}, (_, i) => i + 1).join('\n');
    $('code-lines').scrollTop = codeEditor.scrollTop;
  };
  const changeCode = (value, selection = 0) => {
    codeEditor.value = value; codeEditor.setSelectionRange(selection, selection);
    codeEditor.dispatchEvent(new Event('input')); codeEditor.focus();
  };
  const undoCode = (redo = false) => {
    const from = redo ? (codeActive.redo ||= []) : (codeActive.undo ||= []);
    if (!from.length) return;
    const to = redo ? (codeActive.undo ||= []) : (codeActive.redo ||= []);
    to.push(codeEditor.value);
    codeEditor.value = from.pop(); codeActive.content = codeEditor.value;
    showCodeFile(codeActive); updateCodePosition();
  };
  codeEditor.addEventListener('input', () => {
    if (codeActive.content !== codeEditor.value) {
      (codeActive.undo ||= []).push(codeActive.content);
      if (codeActive.undo.length > 100) codeActive.undo.shift();
      codeActive.redo = []; codeActive.content = codeEditor.value;
    }
    // Updating tabs must not assign textarea.value: doing so loses the native undo and scroll position.
    for (const tab of $('code-file-tabs').children) {
      const item = codeFiles[[...$('code-file-tabs').children].indexOf(tab)];
      if (item) tab.firstChild.textContent = `${item.name}${item.content !== item.saved ? ' ●' : ''}`;
    }
    updateCodePosition();
  });
  const findCode = () => {
    const query = $('code-find').value; if (!query) return;
    let at = codeEditor.value.indexOf(query, codeEditor.selectionEnd);
    if (at < 0) at = codeEditor.value.indexOf(query);
    if (at < 0) { $('code-status').textContent = 'Не найдено'; return; }
    codeEditor.focus(); codeEditor.setSelectionRange(at, at + query.length); updateCodePosition();
  };
  $('code-new').onclick = () => { const file = {name:'Новый файл',path:null,content:'',saved:''}; codeFiles.push(file); showCodeFile(file); updateCodePosition(); };
  $('code-undo').onclick = () => undoCode();
  $('code-redo').onclick = () => undoCode(true);
  $('code-find-next').onclick = findCode;
  $('code-find').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); findCode(); } };
  $('code-replace-one').onclick = () => {
    const query = $('code-find').value;
    if (query && codeEditor.value.slice(codeEditor.selectionStart, codeEditor.selectionEnd) === query) {
      codeEditor.setRangeText($('code-replace').value, codeEditor.selectionStart, codeEditor.selectionEnd, 'end');
      codeEditor.dispatchEvent(new Event('input'));
    }
    findCode();
  };
  $('code-wrap').onclick = () => {
    const wrap = codeEditor.wrap === 'off'; codeEditor.wrap = wrap ? 'soft' : 'off';
    codeEditor.style.whiteSpace = wrap ? 'pre-wrap' : 'pre';
    $('code-lines').hidden = wrap; $('code-wrap').setAttribute('aria-pressed', String(wrap));
  };
  codeEditor.addEventListener('scroll', () => { $('code-lines').scrollTop = codeEditor.scrollTop; });
  codeEditor.addEventListener('click', updateCodePosition);
  codeEditor.addEventListener('keyup', updateCodePosition);
  codeEditor.addEventListener('keydown', (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && ['s','o','n','f','h','z','y'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      const key = event.key.toLowerCase();
      if (key === 's') $('code-save').click();
      else if (key === 'o') $('code-open').click();
      else if (key === 'n') $('code-new').click();
      else if (key === 'f' || key === 'h') $(key === 'h' ? 'code-replace' : 'code-find').focus();
      else undoCode(key === 'y' || event.shiftKey);
    } else if (event.key === 'Tab') {
      event.preventDefault(); codeEditor.setRangeText('  ', codeEditor.selectionStart, codeEditor.selectionEnd, 'end'); codeEditor.dispatchEvent(new Event('input'));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const prefix = codeEditor.value.slice(0, codeEditor.selectionStart).split('\n').at(-1);
      const indent = /^\s*/.exec(prefix)[0];
      codeEditor.setRangeText('\n' + indent, codeEditor.selectionStart, codeEditor.selectionEnd, 'end'); codeEditor.dispatchEvent(new Event('input'));
    }
  });
  showCodeFile(codeActive);
  $('chat-tab-dialog').onclick=()=>setCodingMode(false);
  $('chat-tab-code').onclick=()=>setCodingMode(true);
  const openCodeFile = (f) => { if (!f) return; codeActive.content=codeEditor.value; const existing=codeFiles.find(item=>item.path===f.path); if(existing) showCodeFile(existing); else { const item={...f,saved:f.content}; codeFiles.push(item); showCodeFile(item); } $('code-status').textContent='Файл открыт'; };
  $('code-open').onclick=async()=>{ try { openCodeFile(await mf.codeOpen()); }catch(e){$('code-status').textContent=e.message||String(e);} };
  $('code-workspace').addEventListener('dragover', (event) => { if ([...(event.dataTransfer?.items || [])].some(item => item.kind === 'file')) { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect='copy'; } });
  $('code-workspace').addEventListener('drop', async (event) => { event.preventDefault(); event.stopPropagation(); for (const file of event.dataTransfer?.files || []) { try { openCodeFile(await mf.codeOpenPath(mf.pathForFile(file))); } catch(error) { $('code-status').textContent=error.message||String(error); } } });
  $('code-save').onclick=async()=>{ try { codeActive.content=codeEditor.value; const f=await mf.codeSave(codeActive.content,codeActive.path); if(f){Object.assign(codeActive,{name:f.name,path:f.path,saved:codeActive.content});showCodeFile(codeActive);$('code-status').textContent='Сохранено';} }catch(e){$('code-status').textContent=e.message||String(e);} };
  $('code-request').addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      $('code-generate').click();
    }
  });
  $('code-generate').onclick=async()=>{
    const button=$('code-generate'), editor=$('code-editor'), original=editor.value, targetFile=codeActive;
    if(!$('code-request').value.trim()) { $('code-status').textContent='Опишите задачу.'; return; }
    button.disabled=true; $('code-status').textContent='Модель пишет код…';
    try { const result=await mf.codeGenerate({instruction:$('code-request').value,source:original,model:$('code-model').value}); if(codeActive!==targetFile || editor.value!==original){$('code-status').textContent='Файл изменился или вкладка переключена во время ответа. Код не заменён.';return;} editor.value=result.code; editor.dispatchEvent(new Event('input')); $('code-status').textContent=`Готово: ${result.model}. Проверьте код и сохраните файл.`; }
    catch(e){$('code-status').textContent=e.message||String(e);} finally{button.disabled=false;}
  };
  let moodTestBusy = false;
  async function testMood(kind, strength = 1) {
    if (moodTestBusy) return;
    moodTestBusy = true;
    try { s.mood = await mf.testMood(kind, true, strength); renderMood();
      const panel = $('mood-card');
      if (moodMotion && !calm()) {
        panel.classList.remove('mood-shift');
        void panel.offsetWidth;
        panel.classList.add('mood-shift');
      } }
    catch (error) { $('mood-test-status').textContent = error.message || personaText('Не удалось изменить настроение', 'Could not change the mood'); }
    finally { moodTestBusy = false; }
  }
  $('mood-test-buttons').replaceChildren(...Object.entries(MOODS).map(([kind, [, color]]) => {
    const button = el('button', { type: 'button', onclick: event => { if (!event.detail) testMood(kind, 5); } });
    button.addEventListener('keydown', event => {
      if (event.key !== '-' && event.key !== '+') return;
      event.preventDefault();
      testMood(kind, event.key === '-' ? -5 : 5);
    });
    button.className = 'mood-btn';
    const name = el('span', { className: 'mood-btn__name', textContent: moodLabel(kind) });
    const percent = el('span', { className: 'mood-btn__pct' });
    const glyphs = { calm: '◉', angry: '⚡', joy: '✦', laugh: '✹', tease: '◇', curious: '?', surprise: '!', excited: '»', shy: '◈', sad: '◒' };
    const glyph = el('span', { className: 'mood-btn__glyph', textContent: glyphs[kind] });
    glyph.setAttribute('aria-hidden', 'true');
    button.append(el('span', { className: 'mood-btn__label' }, glyph, name), percent);
    button.dataset.testMood = kind;
    button.setAttribute('aria-pressed', 'false');
    button.style.setProperty('--mood-color', `rgb(${color.join(',')})`);
    return button;
  }));
  $('mood-test-auto').onclick = () => testMood(null);
  let moodHold = null;
  let holdFrame = 0;
  const charge = 1350;
  const moodStep = elapsed => Math.min(100, 5 + Math.floor(Math.max(0, elapsed - 220) / 55) * 5);
  const endHold = (commit, pointerId) => {
    if (!moodHold || moodHold.pointerId !== pointerId) return;
    const { button, started, direction } = moodHold;
    moodHold = null;
    cancelAnimationFrame(holdFrame);
    button.style.removeProperty('--hold-fill');
    button.classList.remove('is-charging');
    if (commit) {
      const elapsed = Math.min(charge, performance.now() - started);
      testMood(button.dataset.testMood, direction * moodStep(elapsed));
    }
  };
  document.querySelectorAll('[data-test-mood]').forEach(button => {
    button.addEventListener('contextmenu', event => event.preventDefault());
    button.addEventListener('pointerdown', event => {
      if (![0, 2].includes(event.button) || moodHold || moodTestBusy) return;
      button.setPointerCapture(event.pointerId);
      const direction = event.button === 2 ? -1 : 1;
      const previous = (s.mood?.mix || []).find(part => part.kind === button.dataset.testMood)?.weight || 0;
      moodHold = { button, pointerId: event.pointerId, started: performance.now(), direction };
      button.classList.add('is-charging');
      const frame = now => {
        if (!moodHold || moodHold.button !== button) return;
        const elapsed = now - moodHold.started;
        const percent = Math.max(0, Math.min(100, previous * 100 + direction * moodStep(elapsed)));
        button.style.setProperty('--hold-fill', `${percent}%`);
        if (elapsed < charge) holdFrame = requestAnimationFrame(frame);
      };
      if (moodMotion && !calm()) holdFrame = requestAnimationFrame(frame);
    });
    button.addEventListener('pointerup', event => endHold(true, event.pointerId));
    button.addEventListener('pointercancel', event => endHold(false, event.pointerId));
    button.addEventListener('lostpointercapture', event => endHold(false, event.pointerId));
  });
  $('mood-motion').onclick = () => { moodMotion = !moodMotion; try { localStorage.setItem('mf-mood-motion', moodMotion ? '1' : '0'); } catch { /* no storage */ } moodView?.setMotion(moodMotion); renderMood(); };
  document.addEventListener('visibilitychange', () => moodView?.setActive(page === 'notes' && personaTab === 'mood' && !document.hidden));
  setInterval(async () => { if (page !== 'notes' || personaTab !== 'mood' || document.hidden) return; try { s.mood = await mf.mood(); renderMood(); } catch { /* closed window */ } }, 2500);
  setInterval(() => {
    if (page !== 'timers' || document.hidden || !s) return;
    const ru = s.lang === 'ru';
    document.querySelectorAll('#reminder-list li[data-at][data-timer="1"] time').forEach((node) => {
      const at = Number(node.parentElement.dataset.at);
      if (Number.isFinite(at)) node.textContent = formatReminderCountdown({ at, timer: true }, ru);
    });
  }, 1000);
  document.querySelectorAll('#persona-subnav button[data-personatab]').forEach((btn) => {
    btn.onclick = () => {
      personaTab = btn.dataset.personatab;
      try { localStorage.setItem('mf-persona-tab', personaTab); } catch { /* no storage */ }
      closeDropdown();
      renderPageVisibility();
    };
  });
  document.querySelectorAll('#note-subj-pills button[data-notesubj]').forEach((btn) => {
    btn.onclick = () => {
      if ($('note-subject')) $('note-subject').value = btn.dataset.notesubj;
      renderNotes();
    };
  });
  $('notes-search').oninput = renderNotes;
  $('notes-kind').onchange = renderNotes;
  $('notes-sort').onchange = renderNotes;
  $('note-subject').onchange = renderNotes;
  $('memory-views').onclick = event => {
    const button = event.target.closest('[data-memory-view]');
    if (!button) return;
    notesView = button.dataset.memoryView;
    $('notes-kind').value = '';
    renderNotes();
  };
  const resizeHandle = $('window-resize');
  const resizeQueue=frameResize(bounds=>mf.resize(bounds));
  let resizeStart;
  resizeHandle.onpointerdown = event => { event.preventDefault(); resizeStart = { x: event.screenX, y: event.screenY, width: outerWidth, height: outerHeight }; resizeHandle.setPointerCapture(event.pointerId); };
  resizeHandle.onpointermove = event => { if (!resizeStart) return; resizeQueue.push({ width: resizeStart.width + event.screenX - resizeStart.x, height: resizeStart.height + event.screenY - resizeStart.y }); };
  resizeHandle.onpointerup = resizeHandle.onpointercancel = resizeHandle.onlostpointercapture = () => { resizeQueue.finish(); resizeStart = null; };
  resizeHandle.onkeydown = event => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return; event.preventDefault(); event.stopPropagation(); const step = event.shiftKey ? 40 : 10; mf.resize({ width: outerWidth + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), height: outerHeight + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0) }); };
  let indexedTimer;
  $('browser-open').onclick = () => mf.browserOpen();
  try { $('c-topic-sort').value = localStorage.getItem('mf-topic-sort') || 'newest'; } catch { /* no storage */ }
  $('c-topic-sort').onchange = () => { try { localStorage.setItem('mf-topic-sort', $('c-topic-sort').value); } catch { /* no storage */ } renderTopics(); };
  $('c-forget').onclick = async () => {
    if (chat.busy) return status(s.lang === 'ru' ? 'Сначала остановите ответ.' : 'Stop the reply first.', 'bad');
    if (!conversations.active) return;
    try {
      if (await mf.threadForget(conversations.active)) { chat.log = await mf.chatHistory(); shown.clear(); await loadThreads(); renderChat(); }
    } catch (error) { status(s?.lang === 'ru' ? `Не удалось удалить диалог: ${error.message}` : `Couldn't forget conversation: ${error.message}`, 'bad'); }
  };
  let tabWheelAt = 0;
  $('tabs').addEventListener('wheel', (event) => {
    event.preventDefault();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 2 || performance.now() - tabWheelAt < 230) return;
    tabWheelAt = performance.now();
    stepPage(delta > 0 ? 1 : -1);
  }, { passive: false });
  $('tabs').addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    stepPage(event.key === 'ArrowRight' ? 1 : -1);
    setTimeout(() => $('tabs').querySelector('.tab.on')?.focus(), 170);
  });
  $('notes-clear').onclick = () => {
    $('notes-search').value = '';
    $('notes-search').focus();
    renderNotes();
  };
  const railObserver = new ResizeObserver(moveMemoryRails);
  for (const id of ['note-subj-pills', 'memory-views', 'persona-subnav']) railObserver.observe($(id));
  new ResizeObserver(moveRoleRail).observe($('role-mode'));
  const sourceDialog = $('note-source-dialog');
  sourceDialog.addEventListener('click', event => {
    if (event.target !== sourceDialog) return;
    const bounds = sourceDialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) sourceDialog.close();
  });
  const editor = $('memory-editor');
  $('note-cancel').onclick = () => {
    editor.open = false;
    editor.querySelector('summary').focus();
  };
  editor.addEventListener('toggle', () => {
    const summary = editor.querySelector('summary');
    if (editor.open) $('note-text').focus();
    else {
      editingNote = '';
      $('note-text').value = '';
      $('note-quote').value = '';
      summary.textContent = personaText('Новая запись', 'New entry');
    }
  });
  editor.addEventListener('keydown', event => {
    if (event.key === 'Escape' && editor.open) {
      event.stopPropagation();
      $('note-cancel').click();
    }
  });
  $('note-save').onclick = async () => {
    const save = $('note-save');
    save.disabled = true;
    try {
      const result = await act('noteSave', { id: editingNote, subject: $('note-subject').value,
        text: $('note-text').value, sourceQuote: $('note-quote').value });
      if (result.ok) $('note-cancel').click();
    } finally { save.disabled = false; }
  };
  const sidebarGrip = $('c-sidebar-resize');
  const resizableChatPage = sidebarGrip.closest('.chatpage');
  const chatWorkspace = sidebarGrip.parentElement;
  let sidebarWidth = null;
  let sidebarDrag = null;
  const applySidebarWidth = width => {
    const maximum = Math.max(212, Math.min(360, chatWorkspace.clientWidth - 360));
    sidebarWidth = Math.round(Math.max(212, Math.min(maximum, width)));
    resizableChatPage.style.setProperty('--chat-sidebar-width', sidebarWidth + 'px');
    sidebarGrip.setAttribute('aria-valuenow', sidebarWidth);
    sidebarGrip.setAttribute('aria-valuemax', maximum);
  };
  sidebarGrip.onpointerdown = event => {
    if (event.button !== 0) return;
    event.preventDefault();
    sidebarDrag = { x: event.clientX, width: $('c-sidebar').getBoundingClientRect().width };
    chatWorkspace.classList.add('is-resizing');
    sidebarGrip.setPointerCapture(event.pointerId);
  };
  sidebarGrip.onpointermove = event => {
    if (sidebarDrag) applySidebarWidth(sidebarDrag.width + event.clientX - sidebarDrag.x);
  };
  const finishSidebarResize = () => {
    sidebarDrag = null;
    chatWorkspace.classList.remove('is-resizing');
  };
  sidebarGrip.onpointerup = sidebarGrip.onpointercancel = sidebarGrip.onlostpointercapture = finishSidebarResize;
  sidebarGrip.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const current = $('c-sidebar').getBoundingClientRect().width;
    applySidebarWidth(event.key === 'Home' ? 212 : event.key === 'End' ? 360 : current + (event.key === 'ArrowRight' ? 10 : -10));
  };
  window.addEventListener('resize', () => {
    if (sidebarWidth !== null) applySidebarWidth(sidebarWidth);
  });
  $('c-sidebar-toggle').onclick = () => {
    sidebarClosed = !sidebarClosed;
    try { localStorage.setItem('mf-sidebar-closed', sidebarClosed ? '1' : '0'); } catch { /* storage unavailable */ }
    renderSidebar();
  };
  $('settings-sidebar-toggle').onclick = () => {
    settingsSidebarOpen = !settingsSidebarOpen;
    try { localStorage.setItem('mf-settings-sidebar', settingsSidebarOpen ? '1' : '0'); } catch { /* storage unavailable */ }
    renderSettingsSections();
  };
  const effortInput = $('c-effort-range');
  let effortAnimation = null, effortOpen = false;
  const toggleEffort = open => {
    if (effortOpen === open) return;
    effortOpen = open;
    const panel = $('c-effort-panel');
    const wasHidden = panel.hidden;
    effortAnimation?.cancel(); panel.hidden = false; panel.inert = !open;
    $('c-effort-toggle').setAttribute('aria-expanded', String(open));
    if (calm()) { panel.hidden = !open; return; }
    const animation = panel.animate([
      { clipPath: wasHidden ? 'inset(0 0 100% 0)' : 'inset(0 0 0 0)', transform: wasHidden ? 'translateY(-4px)' : 'translateY(0)' },
      { clipPath: open ? 'inset(0 0 0 0)' : 'inset(0 0 100% 0)', transform: open ? 'translateY(0)' : 'translateY(-4px)' },
    ], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
    effortAnimation = animation;
    animation.finished.then(() => { panel.hidden = !open; animation.cancel(); if (effortAnimation === animation) effortAnimation = null; }).catch(() => {});
  };
  const effortTrigger = $('c-effort-toggle');
  let effortGesture = null, effortHold = 0, skipEffortClick = false;
  effortTrigger.onclick = () => { if (skipEffortClick) return; toggleEffort(!effortOpen); if (effortOpen) effortInput.focus(); };
  effortTrigger.onpointerdown = event => {
    if (event.button !== 0) return;
    $('c-effort-panel').dataset.keyboard = 'false';
    effortGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, held: false };
    effortTrigger.setPointerCapture(event.pointerId);
    effortHold = setTimeout(() => { if (effortGesture) { effortGesture.held = true; toggleEffort(true); } }, 250);
  };
  effortTrigger.onpointermove = event => {
    if (!effortGesture || event.pointerId !== effortGesture.id) return;
    if (!effortGesture.moved && Math.hypot(event.clientX - effortGesture.x, event.clientY - effortGesture.y) < 6) return;
    effortGesture.moved = true; clearTimeout(effortHold); toggleEffort(true);
    effortInput.dataset.dragging = '1';
    const track = $('c-effort-panel').querySelector('.effort-track').getBoundingClientRect();
    effortInput.value = Math.max(0, Math.min(4, (event.clientX - track.left) / track.width * 4));
    showChatEffort(effortInput.value);
  };
  effortTrigger.onpointerup = event => {
    if (!effortGesture || event.pointerId !== effortGesture.id) return;
    const gesture = effortGesture; effortGesture = null; clearTimeout(effortHold);
    skipEffortClick = gesture.moved || gesture.held;
    setTimeout(() => { skipEffortClick = false; }, 0);
    if (gesture.moved) effortInput.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const cancelEffortGesture = () => { if (!effortGesture) return; effortGesture = null; clearTimeout(effortHold); delete effortInput.dataset.dragging; renderChatEffort(); };
  effortTrigger.onpointercancel = cancelEffortGesture;
  window.addEventListener('blur', cancelEffortGesture);
  effortInput.onpointerdown = () => { effortInput.dataset.dragging = '1'; $('c-effort-panel').dataset.keyboard = 'false'; };
  effortInput.oninput = () => showChatEffort(effortInput.value);
  effortInput.onchange = async () => {
    delete effortInput.dataset.dragging;
    const index = Math.round(Number(effortInput.value));
    effortInput.value = index; showChatEffort(index);
    await act('set', { key: 'chatEffort', value: effortModes[index] });
  };
  effortInput.addEventListener('pointerup', () => { delete effortInput.dataset.dragging; });
  effortInput.addEventListener('pointercancel', () => { delete effortInput.dataset.dragging; renderChatEffort(); });
  effortInput.addEventListener('keydown', event => {
    $('c-effort-panel').dataset.keyboard = 'true';
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    effortInput.value = Math.max(0, Math.min(4, Math.round(Number(effortInput.value)) + (['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : -1)));
    effortInput.dispatchEvent(new Event('input', { bubbles: true }));
    effortInput.dispatchEvent(new Event('change', { bubbles: true }));
  });
  document.addEventListener('pointerdown', event => { if (!event.target.closest('#c-effort-panel,#c-effort-toggle')) toggleEffort(false); });
  $('c-effort-panel').addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); toggleEffort(false); $('c-effort-toggle').focus(); } });
  const startNewChat = async () => {
    if (chat.busy) return status(s.lang === 'ru' ? 'Дождитесь ответа или остановите его.' : 'Wait for or stop the current reply.', 'bad');
    try {
      Object.assign(conversations, await mf.threadNew());
      editingMessage = null;
      shown.clear(); tl.live = null; chat.log = await mf.chatHistory(); chat.pending = ''; chat.live = ''; chat.error = '';
      setCodingMode(false);
      if (page !== 'chat') setPage('chat');
      else { renderTopics(); renderChat(true); $('c-input').focus(); }
    } catch (error) { status(s?.lang === 'ru' ? `Не удалось создать диалог: ${error.message}` : `Couldn't start a conversation: ${error.message}`, 'bad'); }
  };
  $('c-new').onclick = startNewChat;
  $('c-topic-search').oninput = searchConversations;
  document.querySelectorAll('[data-chat-filter]').forEach(button => button.onclick = () => { chatFilter = button.dataset.chatFilter; renderTopics(); });
  $('dev-memory-open').onclick = () => act('memoryFolder');

  const skeletonSwitch = switchLine(['Бегущий скелет'], false, async on => {
    const toggle = skeletonSwitch.querySelector('input');
    toggle.disabled = true;
    try {
      const result = await act('skeletonMeme', { on });
      if (!result.ok) toggle.checked = !on;
    } finally {
      toggle.disabled = false;
    }
  });
  $('dev-skeleton-meme').replaceChildren(skeletonSwitch);
  $('reminder-type').onchange = () => {
    const timer = $('reminder-type').value === 'timer';
    $('timer-dials').hidden = !timer;
    $('timer-presets').hidden = !timer;
    $('reminder-at-field').hidden = timer;
    clearTimerValidation();
  };
  $('reminder-at').oninput = clearTimerValidation;
  $('reminder-text').oninput = clearTimerValidation;
  $('reminder-start').onclick = startReminder;
  wireSearch();
  $('x').onclick = closeSettings;
  $('refresh').onclick = async () => { $('refresh').disabled = true; await act('refresh'); $('refresh').disabled = false; };
  $('brain-folder').title = t.folder;
  $('brain-folder').onclick = () => act('modelFolder');
  $('model').onchange = () => {
    const v = $('model').value;
    if (s.provider === 'chatgptplan') { $('settings-chatgpt-login').click(); renderBrain(); return; }
    if ($('model').dataset.mixed && v.includes('|')) { const [provider, ...rest] = v.split('|'); act('localModel', { provider, model: rest.join('|') }); } else act('model', v);
  };
  $('provider').onchange = () => {
    const provider = $('provider').value;
    if (provider === 'chatgptplan') {
      renderDevice();
      renderBrain();
      $('settings-chatgpt-login').click();
      return;
    }
    const entry = s.providers.find(p => p.id === provider);
    if ((entry?.keyed && !entry.hasKey) || provider === 'custom') {
      openApiModal(); $('api-provider').value = provider; $('api-provider').dispatchEvent(new Event('change'));
      return;
    }
    act('provider', provider);
  };
  $('key').onclick = openApiModal;
  $('settings-api-open').onclick = () => {
    if ($('settings-api-open').getAttribute('aria-expanded') === 'true') return closeApiModal();
    openApiModal();
  };
  wireChatgptAccount();
  $('brain-local').onclick = () => act('provider', 'capri');
  bindApiDialog();
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if ($('settings-api-open').getAttribute('aria-expanded') === 'true') closeApiModal();
    else if ($('settings-chatgpt-login').getAttribute('aria-expanded') === 'true') $('chatgpt-connect-close').click();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  $('hide').onclick = () => act('toggle', { key: 'screenHidden', on: !s.capri.screenHidden });
  $('bring').onclick = () => act('bring');
  $('talk').onclick = () => act('chat');
  $('name-save').onclick = () => act('set', { key: 'userName', value: $('name').value.trim() });
  $('name').onkeydown = (e) => { if (e.key === 'Enter') $('name-save').click(); };
  $('lang').onchange = () => act('set', { key: 'lang', value: $('lang').value });
  $('mic').onchange = () => act('set', { key: 'micId', value: $('mic').value });
  $('mic-test').onclick = micTest;
  document.addEventListener('visibilitychange', liveMeter);
  window.addEventListener('beforeunload', () => { stopMicTest(); stopMeter(); });
  $('dl-all').onclick = () => act('dlRecommended');
  $('dl-folder').onclick = () => act('dlFolder');
  $('dl-live-stop').onclick = () => act('dlCancel');
  const importExtension = async (kind) => {
    const result = await mf.extensionImport(kind, kind === 'plugin');
    if (result.ok) await renderExtensions();
    else if (!result.cancelled) { $('extension-status').textContent = result.error || 'Import failed'; $('extension-create-shell').hidden = false; }
  };
  $('skill-import').onclick = () => importExtension('skill');
  $('plugin-import').onclick = () => importExtension('plugin');
  $('skill-folder').onclick = () => mf.extensionOpen();
  $('plugin-folder').onclick = () => mf.extensionOpen('plugin');
  $('extension-examples').onclick = () => mf.extensionExamples();
  const createForm = $('extension-create-form');
  const showCreate = kind => {
    createForm.dataset.kind = kind;
    $('extension-create-title').textContent = kind === 'skill' ? (s.lang === 'ru' ? 'Новый скилл' : 'New skill') : (s.lang === 'ru' ? 'Новый плагин' : 'New plugin');
    $('extension-name').value = '';
    $('extension-description').value = '';
    createForm.hidden = false;
    $('extension-create-shell').hidden = false;
    $('extension-name').focus();
  };
  $('skill-create').onclick = () => showCreate('skill');
  $('plugin-create').onclick = () => showCreate('plugin');
  $('extension-cancel').onclick = () => { createForm.hidden = true; renderSettingsSections(); };
  $('extension-save').onclick = async () => {
    const button = $('extension-save');
    button.disabled = true;
    try {
      const result = await mf.extensionCreate(createForm.dataset.kind, $('extension-name').value, $('extension-description').value);
      createForm.hidden = true;
      await renderExtensions();
      $('extension-status').textContent = s.lang === 'ru' ? `Создано и выключено: ${result.id}. Включите после настройки.` : `Created and disabled: ${result.id}. Enable after setup.`;
    } catch (error) { $('extension-status').textContent = error.message || String(error); $('extension-create-shell').hidden = false; }
    finally { button.disabled = false; }
  };
  const startNewChatFooter = () => $('c-new').click();
  $('foot-toggle-capri').onclick = () => act('toggleStow');
  $('foot-mute').onclick = () => act('toggle', { key: 'muted', on: !s.capri.muted });
  $('foot-new-chat').onclick = startNewChatFooter;
  $('quit').onclick = () => act('quit');
  window.addEventListener('resize',scheduleTabLayout);
  document.fonts?.ready?.then(scheduleTabLayout);
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') {
      if (!$('search-modal').hidden) { e.preventDefault(); closeSearchModal(); return; }
      if (!e.repeat) return closeSettings();
    }
    if (!$('search-modal').hidden || !$('api-key-modal').hidden) return undefined;
    if (e.key === 'F1') { e.preventDefault(); return act('downloads'); } // the key hints at the bottom
    const inEditable = Boolean(e.target.closest('input, textarea, select, [contenteditable="true"]'));
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !inEditable) {
      if (e.code === 'KeyM') { e.preventDefault(); return $('foot-mute').click(); }
      if (e.code === 'KeyN') { e.preventDefault(); return $('foot-new-chat').click(); }
    }
    // Inventory arrows belong to file selection.
    if (!$('pane-vault').hidden && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
    // Q/E (and 1/3 / arrows) step through the tabs (not while typing)
    if (inEditable || e.ctrlKey || e.altKey || e.metaKey) return undefined;
    if (e.key === '/') { e.preventDefault(); cp.sfx.click(); openSearchModal(); return; }
    if (e.key === 'q' || e.key === 'Q' || e.key === 'й' || e.key === 'Й' || e.key === '1' || e.key === 'ArrowLeft') { e.preventDefault(); stepPage(-1); }
    if (e.key === 'e' || e.key === 'E' || e.key === 'у' || e.key === 'У' || e.key === '3' || e.key === 'ArrowRight') { e.preventDefault(); stepPage(1); }
    return undefined;
  });
  $('c-form').onsubmit = sendChat;
  $('c-input').addEventListener('input', growInput);
  $('c-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat(); }
  });
  $('dialog-style').onchange = async () => {
    const result = await act('set', { key: 'dialogStyle', value: $('dialog-style').value });
    if (!result.ok || calm() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const target of [document.querySelector('.role-style-control .capri-select-trigger > span'), $('role-example')]) {
      if (!target) continue;
      target.getAnimations().forEach(animation => animation.cancel());
      target.animate([{ opacity: .25, transform: 'translateX(7px)' },
        { opacity: 1, transform: 'translateX(0)' }], { duration: 200, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
  };
  $('role-save').onclick = () => saveRole();

  const editorTabs = [...$('role-mode').querySelectorAll('[data-editor]')];
  const selectEditor = (tab, focus = false) => {
    if (tab.getAttribute('aria-selected') === 'true') return;
    for (const button of editorTabs) {
      const active = button === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      $(button.getAttribute('aria-controls')).hidden = !active;
    }
    moveRoleRail();
    const panel = $(tab.getAttribute('aria-controls'));
    if (!calm() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const direction = tab === editorTabs[0] ? -1 : 1;
      panel.getAnimations().forEach(animation => animation.cancel());
      panel.animate([{ opacity: 0, transform: `translateX(${direction * 18}px)` },
        { opacity: 1, transform: 'translateX(0)' }], { duration: 230, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    if (focus) tab.focus();
  };
  editorTabs.forEach((tab, index) => {
    tab.onclick = () => selectEditor(tab);
    tab.onkeydown = event => {
      const next = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      selectEditor(editorTabs[next], true);
    };
  });
  document.querySelector('[data-page="role"]').addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    $('role-save').click();
  });
  for (const [id, standard] of [['role', DEFAULT_ROLE], ['character', DEFAULT_CHARACTER]]) {
    const textarea = $(id);
    textarea.oninput = () => { textarea.dataset.dirty = '1'; updateRoleCount(id); };
    const copy = document.querySelector(`[data-role-copy="${id}"]`);
    const reset = document.querySelector(`[data-role-reset="${id}"]`);
    let copyFeedback;
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(textarea.value);
        clearTimeout(copyFeedback);
        copy.classList.add('is-copied');
        copyFeedback = setTimeout(() => copy.classList.remove('is-copied'), 1400);
        status(s.lang === 'ru' ? 'Текст скопирован' : 'Text copied', 'good');
      } catch (error) { status(error.message, 'bad'); }
    };
    reset.onclick = () => {
      if (textarea.disabled) return;
      textarea.value = standard;
      textarea.oninput();
    };
  }
  // The plus opens persistent chips; files may still be dropped into the chat.
  $('c-attach').title = 'Чип данных';
  $('c-attach').setAttribute('aria-label', 'Чип данных');
  $('c-attach').removeAttribute('aria-haspopup');
  $('c-attach').removeAttribute('aria-expanded');
  const backpack = createBackpackDrawer({ el: document.querySelector('.chatpage'), place() {}, async onBackpackTake(item) {
    if (item.kind === 'text' || item.kind === 'link') { $('c-input').value = [$('c-input').value, item.text].filter(Boolean).join(' '); $('c-input').focus(); }
    else addFiles(await mf.fileInfo([item.path]));
  } }, mf);
  $('c-attach').onclick = (event) => { event.stopPropagation(); mf.openBackpack ? mf.openBackpack() : backpack.toggle(); };
  $('c-pick-files').replaceChildren(icon('attach'));
  $('c-pick-files').onclick = async () => {
    try { await addFiles(await mf.pickFiles()); $('c-input').focus(); }
    catch (error) { status(error.message, 'bad'); }
  };
  $('c-web').onclick = async () => { const enabled = $('c-web').getAttribute('aria-pressed') !== 'true'; await act('set', { key: 'chatWeb', value: enabled }); $('c-web').setAttribute('aria-pressed', String(enabled)); };
  // Mainframe dictation uses a microphone button; recognized words enter the text field.
  const dictateButton = $('c-dictate');
  const ruD = () => s?.lang === 'ru';
  const dictateTitle = () => { dictateButton.title = ruD() ? 'Диктовка: говорите — я пишу в строку' : 'Dictation: talk and I write it in the line'; dictateButton.setAttribute('aria-label', dictateButton.title); };
  dictateTitle();
  let dictOn = false;
  const voiceInput = createVoiceInput($('c-form').querySelector('.composer'), () => mf.dictate(false));
  const setDictation = (on) => { dictOn = on; voiceInput.setActive(on); dictateButton.classList.toggle('on', on); dictateButton.setAttribute('aria-pressed', on ? 'true' : 'false'); $('c-input').placeholder = on ? (ruD() ? 'Диктуйте — я пишу…' : 'Dictate, I’m writing…') : t.chatPlaceholder; };
  dictateButton.onclick = () => { dictateTitle(); setDictation(!dictOn); mf.dictate(dictOn); if (!dictOn) $('c-input').focus(); };
  mf.onDictated?.(({ on, text, error, level } = {}) => {
    if (Number.isFinite(level)) voiceInput.level(level);
    if (typeof on === 'boolean') setDictation(on);
    if (error) status(ruD() ? `Микрофон не открылся: ${error}` : `The mic didn't open: ${error}`, 'err');
    if (text && dictOn) {
      const box = $('c-input');
      const v = box.value;
      box.value = (v + (!v || /\s$/.test(v) ? '' : ' ') + text).slice(0, 8000);
      growInput();
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  });
  // sent, or the window closed: dictation ends
  const stopDictation = () => { if (dictOn) { setDictation(false); mf.dictate(false); } };
  $('c-form').addEventListener('submit', stopDictation);
  $('c-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) stopDictation(); });
  window.addEventListener('beforeunload', () => { if (dictOn) mf.dictate(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && dictOn) { setDictation(false); mf.dictate(false); } });
  // (v82) named chatPage: as `page` it hid the name of the tab that's open from everything below it in here, so
  // "is the Chat tab open?" was never true and her steps and thinking didn't show up live
  const chatPage = document.querySelector('.chatpage');
  chatPage.dataset.drop = t.dropHere;
  let depth = 0;
  chatPage.addEventListener('dragenter', (e) => { if (chatPage.classList.contains('code-mode')) return; e.preventDefault(); depth++; chatPage.classList.add('dropping'); });
  chatPage.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  chatPage.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; chatPage.classList.remove('dropping'); } });
  chatPage.addEventListener('drop', () => { depth = 0; chatPage.classList.remove('dropping'); }, true);
  chatPage.addEventListener('drop', async (e) => {
    e.preventDefault();
    depth = 0;
    chatPage.classList.remove('dropping');
    const paths = [...(e.dataTransfer?.files || [])].map((f) => mf.pathForFile(f)).filter(Boolean);
    if (paths.length) addFiles(await mf.fileInfo(paths));
    $('c-input').focus();
  });
  // a file dropped anywhere else in the Mainframe: to the Chat page with it
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (chatPage.contains(e.target) || e.target.closest?.('.embedded-workspace')) return;
    const paths = [...(e.dataTransfer?.files || [])].map((f) => mf.pathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    setPage('chat');
    addFiles(await mf.fileInfo(paths));
  });
  mf.onChat(onChat);
  mf.agentState().then(state => { agentState = { ...agentState, ...state }; renderAgentDiagnostics(); renderChatSoon(); }).catch(() => {});
  // her log, live: each step as it happens, and what her brain writes while she thinks
  wireVerticalSettingsKeyboard();
  wireHorizontalSettingsKeyboard();
  mf.onThought?.((e) => { tl.log = [...tl.log, e].slice(-400); if (page === 'chat') renderChatSoon(); });
  mf.onLive?.((now) => { tl.live = now; if (page === 'chat') renderChatSoon(); });
}

async function boot() {
  if (page === 'keys') { page = 'settings'; settingsCategoryTouched = true; setHorizontalSelection('system', 'keys'); }
  s = await mf.state();
  t = { ...T.en, ...(T[s.lang] || {}) };
  cp.install(document.querySelector('.frame'));
  wire();
  installWorkspaceGestures(stepPage);
  applyIcons(document);
  render();
  mics();
  navigator.mediaDevices?.addEventListener?.('devicechange', () => mics());
  onChatPage();
  const shown = where => {
    settingsClosing = false;
    // Start the hold after the first settings paint, even if layout is slow.
    const ready = new Promise(resolve => requestAnimationFrame(() =>
      requestAnimationFrame(() => setTimeout(resolve, 150))));
    windowArrival(document.querySelector('.frame'), { ready });
    if (typeof where === 'string') goTo(where);
    onChatPage();
  };
  if (mf.onVisible) {
    mf.onVisible(shown);
    mf.ready();
  } else shown();
  mf.onShut?.(closeSettings);
  let refreshing = false, dirty = false;
  function refreshSettings() {
    dirty = true;
    if (refreshing) return;
    refreshing = true;
    requestAnimationFrame(async () => {
      try {
        dirty = false;
        const state = await mf.state();
        if (!dirty) { s = state; render(); }
      } catch (error) { console.error(error); }
      finally {
        refreshing = false;
        if (dirty) refreshSettings();
      }
    });
  }
  mf.onChanged(refreshSettings);
  mf.onOpened(() => {
    cancelSettingsExit?.();
    cancelSettingsExit = null;
    settingsClosing = false;
    refreshSettings();
  });
  mf.onGoto?.((where) => goTo(where));
  // a download's bar, live (any of them): only the bar moves, the rest of the page stays as it is
  mf.onDl?.((p) => {
    if (!s) return;
    s.dl = { ...(s.dl || {}), ...('live' in p && { live: p.live }), ...('pull' in p && { pull: p.pull }) };
    renderDlLive();
    renderBrainDl();
  });
  if (s.goto) goTo(s.goto);
}

boot();

// Keep download progress independent of the settings render cycle.
function showAppUpdate(update) {
  if (!update) return;
  const check = $('app-update-check'), install = $('app-update-install');
  const labels = {
    idle: 'Проверка выполняется по кнопке.',
    unsupported: update.reason === 'source'
      ? 'Запуск из исходников. Обновления по кнопке доступны после установки Capri.'
      : update.reason === 'configuration'
        ? 'В этой сборке обновления не настроены. Установите новую версию с GitHub Releases.'
        : 'Для обновления портативной версии скачайте новую сборку с GitHub Releases.',
    checking: 'Проверяю обновления…',
    downloading: 'Загрузка обновления' + (Number.isFinite(update.percent) ? ' · ' + update.percent + '%' : '…'),
    current: 'Установлена актуальная версия.',
    ready: 'Версия ' + update.target + ' скачана. Можно перезапустить Capri.',
    installing: 'Перезапуск…',
    error: 'Не удалось обновить Capri: ' + (update.error || 'неизвестная ошибка'),
  };
  $('app-update-status').textContent = 'v' + update.version + ' · ' + (labels[update.phase] || '');
  check.disabled = ['checking', 'downloading', 'ready', 'installing', 'unsupported'].includes(update.phase);
  install.hidden = update.phase !== 'ready';
}
async function updateAction(action) {
  const poll = setInterval(() => mf.act('appUpdateStatus').then(r => showAppUpdate(r.update)).catch(() => {}), 800);
  try {
    const r = await mf.act(action);
    if (!r.ok) throw Error(r.error);
    showAppUpdate(r.update);
  } catch (e) {
    $('app-update-status').textContent = e.message;
  } finally { clearInterval(poll); }
}
$('app-update-check').addEventListener('click', () => updateAction('appUpdateCheck'));
$('app-update-install').addEventListener('click', () => updateAction('appUpdateInstall'));
mf.act('appUpdateStatus').then(r => showAppUpdate(r.update)).catch(() => {});

