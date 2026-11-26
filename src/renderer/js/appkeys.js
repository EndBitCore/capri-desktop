// Programs' own controls, by their keyboard shortcuts: "замьють микрофон в дс", "следующий трек в спотифае",
// "закрой вкладку в хроме", "камеру в зуме выключи". She brings the program to the front, presses its keys and (for
// calls and music) gives you back the window you were in. Read off your message here (chat.js, no brain needed), and
// given to her brain as a cheat sheet (main.js), so it knows them when you ask in other words.
// Used by the renderer (ES module) and by main (import()).

// a whole word (Cyrillic too: \b only knows Latin letters)
const W = (s) => new RegExp(`(?<![\\p{L}\\d])(?:${s})(?![\\p{L}\\d])`, 'iu');
// the start of a word (stems: "замьют", "замьютить", "замуть")
const S = (s) => new RegExp(`(?<![\\p{L}\\d])(?:${s})`, 'iu');

// app: { id, name, proc (process name or a word of its window title, for bringing it to the front), alias (how you
//   call it), back (give the window you were in back afterwards), actions: [[id, words, keys, ru, en]] }
// the first action whose words match wins, so the narrower ones come first
export const APPS = [
  {
    id: 'discord', stems: ['дискорд', 'дескорд', 'дискрод', 'дискорт', 'discord', 'discrod'], name: 'Discord', proc: 'Discord', back: true,
    alias: W('дс|дса|дсе|дис|дискорд\\p{L}*|discord|dc|диск[оа]рд\\p{L}*'),
    actions: [
      ['deafen', S('заглуш|оглуш|наушник|deafen|undeafen|выключи звук|включи звук|отключи звук|не слыш'), 'ctrl+shift+d', 'Переключила звук (наушники) в Discord.', 'Toggled deafen in Discord.'],
      ['mute', S('(?:за|раз|от|раз)?м[ьъ]?ю[тч]|(?:за|раз)?мут|mute|unmute|микро|мик(?![\\p{L}])'), 'ctrl+shift+m', 'Переключила микрофон в Discord.', 'Toggled your mic in Discord.'],
      ['answer', S('прими|принять|ответь на (?:звонок|вызов)|возьми трубк|accept|answer'), 'ctrl+enter', 'Приняла звонок в Discord.', 'Answered the call in Discord.'],
      ['decline', S('отклони|сбрось|сброс|decline|reject'), 'esc', 'Отклонила звонок в Discord.', 'Declined the call in Discord.'],
    ],
  },
  {
    id: 'zoom', stems: ['zoom', 'зуме', 'зума'], name: 'Zoom', proc: 'Zoom', back: true,
    alias: W('зум\\p{L}*|zoom'),
    actions: [
      ['video', S('камер|видео|video|camera'), 'alt+v', 'Переключила камеру в Zoom.', 'Toggled the camera in Zoom.'],
      ['share', S('демонстр|покажи экран|экран|share'), 'alt+s', 'Демонстрация экрана в Zoom.', 'Screen share in Zoom.'],
      ['hand', S('рук|hand'), 'alt+y', 'Подняла/опустила руку в Zoom.', 'Hand raised/lowered in Zoom.'],
      ['leave', S('выйди|покинь|заверши|leave'), 'alt+q', 'Выхожу из конференции Zoom.', 'Leaving the Zoom meeting.'],
      ['mute', S('(?:за|раз|от)?м[ьъ]?ю[тч]|(?:за|раз)?мут|mute|unmute|микро|звук'), 'alt+a', 'Переключила микрофон в Zoom.', 'Toggled your mic in Zoom.'],
    ],
  },
  {
    id: 'teams', stems: ['тимсе', 'тимса', 'teams'], name: 'Teams', proc: 'teams', back: true,
    alias: W('тимс\\p{L}*|teams|ms teams'),
    actions: [
      ['video', S('камер|видео|video|camera'), 'ctrl+shift+o', 'Переключила камеру в Teams.', 'Toggled the camera in Teams.'],
      ['hand', S('рук|hand'), 'ctrl+shift+k', 'Рука в Teams.', 'Hand in Teams.'],
      ['leave', S('выйди|покинь|заверши|положи трубк|leave|hang'), 'ctrl+shift+h', 'Выхожу из звонка Teams.', 'Leaving the Teams call.'],
      ['answer', S('прими|ответь|accept|answer'), 'ctrl+shift+s', 'Приняла звонок в Teams.', 'Answered in Teams.'],
      ['decline', S('отклони|сбрось|decline'), 'ctrl+shift+d', 'Отклонила звонок в Teams.', 'Declined in Teams.'],
      ['mute', S('(?:за|раз|от)?м[ьъ]?ю[тч]|(?:за|раз)?мут|mute|unmute|микро'), 'ctrl+shift+m', 'Переключила микрофон в Teams.', 'Toggled your mic in Teams.'],
    ],
  },
  {
    id: 'meet', name: 'Google Meet', stems: ['гуглмит', 'google meet'], proc: 'Meet', back: true,
    alias: W('мит\\p{L}*|гугл мит\\p{L}*|google meet|meet'),
    actions: [
      ['video', S('камер|видео|video|camera'), 'ctrl+e', 'Переключила камеру в Meet.', 'Toggled the camera in Meet.'],
      ['hand', S('рук|hand'), 'ctrl+alt+h', 'Рука в Meet.', 'Hand in Meet.'],
      ['mute', S('(?:за|раз|от)?м[ьъ]?ю[тч]|(?:за|раз)?мут|mute|unmute|микро'), 'ctrl+d', 'Переключила микрофон в Meet.', 'Toggled your mic in Meet.'],
    ],
  },
  {
    id: 'spotify', stems: ['спотифай', 'спотифае', 'спатифай', 'спотефай', 'spotify', 'spotfy'], name: 'Spotify', proc: 'Spotify', back: true,
    alias: W('спотиф\\p{L}*|spotify|спотик\\p{L}*'),
    actions: [
      ['like', S('лайк|нрав|в любим|like|сохрани трек'), 'alt+shift+b', 'Лайкнула трек в Spotify.', 'Liked it in Spotify.'],
      ['shuffle', S('перемеша|shuffle|вперемешку|случайн'), 'ctrl+s', 'Переключила «перемешать» в Spotify.', 'Toggled shuffle in Spotify.'],
      ['repeat', S('повтор|repeat'), 'ctrl+r', 'Переключила повтор в Spotify.', 'Toggled repeat in Spotify.'],
      ['next', S('след|next|дальше|скип|skip|переключи'), 'ctrl+right', 'Следующий трек.', 'Next track.'],
      ['prev', S('пред|прошл|previous|назад|верни'), 'ctrl+left', 'Предыдущий трек.', 'Previous track.'],
      ['louder', S('громче|louder'), 'ctrl+up', 'Громче в Spotify.', 'Louder in Spotify.'],
      ['quieter', S('тише|quieter'), 'ctrl+down', 'Тише в Spotify.', 'Quieter in Spotify.'],
      ['play', S('пауз|продолж|включи|play|pause|стоп|останови'), 'space', 'Spotify: пауза/плей.', 'Spotify: play/pause.'],
    ],
  },
  {
    id: 'youtube', stems: ['ютубе', 'ютуба', 'ютюб', 'ютьюб', 'youtube', 'youtub'], name: 'YouTube', proc: 'YouTube', back: false,
    alias: W('ютуб\\p{L}*|youtube|ютьюб\\p{L}*|yt'),
    actions: [
      ['subs', S('субтитр|subtitle|captions'), 'c', 'Субтитры на YouTube.', 'Subtitles on YouTube.'],
      ['full', S('полн\\p{L}* экран|на весь экран|fullscreen|full screen'), 'f', 'Полный экран на YouTube.', 'Fullscreen on YouTube.'],
      ['theatre', S('кинотеатр|theat'), 't', 'Режим кинотеатра.', 'Theatre mode.'],
      ['mute', S('без звука|выключи звук|включи звук|(?:за|раз)?м[ьъ]?ю[тч]|mute'), 'm', 'Звук на YouTube переключила.', 'Toggled sound on YouTube.'],
      ['next', S('след|next|другое видео'), 'shift+n', 'Следующее видео.', 'Next video.'],
      ['forward', S('вперёд|вперед|перемотай|forward'), 'l', 'Вперёд на 10 секунд.', 'Forward 10 s.'],
      ['back', S('назад|back|rewind'), 'j', 'Назад на 10 секунд.', 'Back 10 s.'],
      ['play', S('пауз|продолж|play|pause|стоп|останови'), 'k', 'YouTube: пауза/плей.', 'YouTube: play/pause.'],
    ],
  },
  {
    id: 'vscode', name: 'VS Code', proc: 'Code', back: false,
    alias: W('вс ?код\\p{L}*|vs ?code|vscode|визуал студио код'),
    actions: [
      ['terminal', S('терминал|terminal|консол'), 'ctrl+backquote', 'Терминал в VS Code.', 'Terminal in VS Code.'],
      ['palette', S('палитр|команд|palette'), 'ctrl+shift+p', 'Палитра команд VS Code.', 'Command palette.'],
      ['format', S('формат|format'), 'shift+alt+f', 'Отформатировала файл.', 'Formatted the file.'],
      ['sidebar', S('боков|панел|sidebar|проводник'), 'ctrl+b', 'Боковая панель VS Code.', 'Sidebar toggled.'],
      ['search', S('поиск|найди|search'), 'ctrl+shift+f', 'Поиск по проекту в VS Code.', 'Project search in VS Code.'],
      ['save', S('сохрани|save'), 'ctrl+s', 'Сохранила в VS Code.', 'Saved in VS Code.'],
    ],
  },
  {
    // the browser: by the one you name, or the one in front ("в браузере")
    id: 'browser', name: 'браузер', proc: '', back: false,
    alias: W('браузер\\p{L}*|хром\\p{L}*|chrome|edge|эдж\\p{L}*|firefox|файрфокс\\p{L}*|фаерфокс\\p{L}*|яндекс[ -]?браузер\\p{L}*|опер\\p{L}*|opera'),
    procOf: [[/хром|chrome/i, 'chrome'], [/edge|эдж/i, 'msedge'], [/firefox|фа[ий]рфокс|фаерфокс/i, 'firefox'], [/яндекс/i, 'browser'], [/опер|opera/i, 'opera']],
    actions: [
      ['reopen', S('верни|восстанови|закрыт\\p{L}* вкладк|reopen'), 'ctrl+shift+t', 'Вернула закрытую вкладку.', 'Reopened the closed tab.'],
      ['closetab', S('закрой\\p{L}* вкладк|close tab'), 'ctrl+w', 'Закрыла вкладку.', 'Closed the tab.'],
      ['nexttab', S('следующ\\p{L}* вкладк|next tab'), 'ctrl+tab', 'Следующая вкладка.', 'Next tab.'],
      ['prevtab', S('предыдущ\\p{L}* вкладк|previous tab'), 'ctrl+shift+tab', 'Предыдущая вкладка.', 'Previous tab.'],
      ['newtab', S('нов\\p{L}* вкладк|new tab'), 'ctrl+t', 'Новая вкладка.', 'New tab.'],
      ['incognito', S('инкогнито|incognito|приватн'), 'ctrl+shift+n', 'Окно инкогнито.', 'Incognito window.'],
      ['history', S('истори|history'), 'ctrl+h', 'История браузера.', 'Browser history.'],
      ['downloads', S('загрузк|скачанн|downloads'), 'ctrl+j', 'Загрузки браузера.', 'Browser downloads.'],
      ['zoomreset', S('обычн\\p{L}* масштаб|сбрось масштаб|100 ?%|reset zoom'), 'ctrl+0', 'Масштаб 100%.', 'Zoom reset.'],
      ['zoomin', S('увелич|крупнее|приблизь|zoom in'), 'ctrl+plus', 'Крупнее.', 'Zoomed in.'],
      ['zoomout', S('уменьш|мельче|отдали|zoom out'), 'ctrl+minus', 'Мельче.', 'Zoomed out.'],
      ['devtools', S('devtools|инструмент\\p{L}* разраб|консоль разраб'), 'f12', 'Инструменты разработчика.', 'Dev tools.'],
      ['full', S('полн\\p{L}* экран|на весь экран|fullscreen'), 'f11', 'Полный экран.', 'Fullscreen.'],
      ['reload', S('обнови|перезагрузи|reload|refresh'), 'f5', 'Обновила страницу.', 'Reloaded the page.'],
      ['back', S('назад|back'), 'alt+left', 'Назад.', 'Back.'],
      ['forward', S('вперёд|вперед|forward'), 'alt+right', 'Вперёд.', 'Forward.'],
    ],
  },
];

// ---- loose words: forms, typos ----

// the words of a message: lower case, ё as е, no punctuation
export const words = (text) => String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean);

// letters apart (Damerau: a swap of two neighbours counts as one)
function edits(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// a word "is" a stem: it starts with it, or (stems of 5+ letters) its start is one typo off it
export function near(word, stem) {
  if (word.startsWith(stem)) return true;
  if (stem.length < 5 || word.length < stem.length - 1) return false;
  for (const n of [stem.length - 1, stem.length, stem.length + 1]) if (edits(word.slice(0, n), stem) <= 1) return true;
  return false;
}
const any = (ws, stems) => ws.findIndex((w) => stems.some((st) => near(w, st)));

// Said without the program ("выключи микрофон", "вруби уши", "включи субтитры"): what to do, and in which programs to
// try it, in order (the first one open gets it). `need`: one of these words must be there too. Calls first: they're
// what you'd want muted right now.
const TOGGLE = ['выключ', 'включ', 'отключ', 'вкл', 'выкл', 'откл', 'выруб', 'вруб', 'убер', 'верни', 'замьют', 'размьют', 'замут', 'размут', 'мьют', 'мут', 'mute', 'unmute', 'turn', 'toggle', 'переключ', 'заглуш'];
export const INTENTS = [
  { action: 'deafen', words: ['наушник', 'ушки', 'уши', 'заглуш', 'оглуш', 'deafen', 'headphone', 'headset', 'гарнитур'], need: TOGGLE, in: [['discord', 'deafen']] },
  { action: 'mute', words: ['микрофон', 'микро', 'мик', 'микр', 'микрафон', 'замьют', 'размьют', 'замут', 'размут', 'мьютн', 'mic', 'microphone', 'mute', 'unmute'], need: TOGGLE, in: [['discord', 'mute'], ['zoom', 'mute'], ['teams', 'mute'], ['meet', 'mute']] },
  { action: 'video', words: ['камер', 'вебк', 'вебкам', 'webcam', 'camera', 'видеосвяз'], need: TOGGLE, in: [['zoom', 'video'], ['teams', 'video'], ['meet', 'video']] },
  { action: 'answer', words: ['прими', 'принять', 'ответь', 'возьми', 'answer', 'accept'], need: ['звонок', 'вызов', 'трубк', 'созвон', 'call'], in: [['discord', 'answer'], ['teams', 'answer']] },
  { action: 'decline', words: ['отклони', 'сбрось', 'сброс', 'decline', 'reject'], need: ['звонок', 'вызов', 'трубк', 'созвон', 'call'], in: [['discord', 'decline'], ['teams', 'decline']] },
  { action: 'hand', words: ['руку', 'руки', 'hand'], need: ['подними', 'опусти', 'подня', 'raise', 'lower'], in: [['zoom', 'hand'], ['teams', 'hand'], ['meet', 'hand']] },
  { action: 'share', words: ['демонстрац', 'шеринг', 'share'], need: null, in: [['zoom', 'share']] },
  { action: 'subs', words: ['субтитр', 'сабы', 'сабов', 'subtitle', 'captions'], need: null, in: [['youtube', 'subs']] },
  { action: 'like', words: ['лайкни', 'лайк', 'лайкнуть', 'like'], need: ['трек', 'песн', 'музык', 'это', 'этот', 'эту', 'track', 'song'], in: [['spotify', 'like']] },
  { action: 'shuffle', words: ['перемеша', 'вперемешку', 'shuffle'], need: null, in: [['spotify', 'shuffle']] },
  { action: 'repeat', words: ['повтор', 'repeat'], need: ['трек', 'песн', 'музык', 'track', 'song', 'включи', 'выключи'], in: [['spotify', 'repeat']] },
];

const entry = (appId, actionId) => {
  const app = APPS.find((a) => a.id === appId);
  const hit = app?.actions.find(([id]) => id === actionId);
  if (!hit) return null;
  const [action, , keys, ru, en] = hit;
  return { id: app.id, name: app.name, proc: app.proc, back: app.back, action, keys, ru, en };
};

// the program named in it, by its name or nearly ("дескорд", "спатифай"): { app, at, len } in the text, or null
function named(said) {
  for (const app of APPS) {
    const m = app.alias.exec(said);
    if (m) return { app, index: m.index, text: m[0] };
  }
  const ws = words(said);
  for (const app of APPS) {
    const i = any(ws, app.stems || []);
    if (i >= 0) {
      const index = said.toLowerCase().replace(/ё/g, 'е').indexOf(ws[i]);
      return { app, index: Math.max(0, index), text: ws[i] };
    }
  }
  return null;
}

// "замьють микрофон в дс" -> { id, name, proc, back, action, keys, ru, en, tries: [the same] }; "выключи микрофон" ->
// { …, tries: [Discord's, Zoom's, Teams', Meet's] } (the first one open gets it); null when it isn't one of these
const TAB = /(?<![\p{L}])(?:вкладк\p{L}*|таб(?:ы|а|у)?|tabs?)(?![\p{L}])/iu;
export function findAppKey(text) {
  const said = String(text || '').trim();
  if (!said || said.split(/\s+/).length > 10) return null;
  const one = findNamed(said);
  if (one) return { ...one, tries: [one] };
  // (v48) a tab without a browser named ("закрой вкладку", "открой новую вкладку", "верни вкладку"): the browser's keys,
  // pressed in the window you were in (proc '' — main brings it back to the front first)
  if (TAB.test(said)) {
    const browser = APPS.find((a) => a.id === 'browser');
    const hit = browser.actions.find(([, re]) => re.test(said));
    if (hit) {
      const [action, , keys, ru, en] = hit;
      const tab = { id: 'browser', name: browser.name, proc: '', back: false, action, keys, ru, en };
      return { ...tab, tries: [tab] };
    }
  }
  const ws = words(said);
  if (ws.length > 7) return null; // a sentence, not a command: her brain
  for (const it of INTENTS) {
    const i = any(ws, it.words);
    if (i < 0) continue;
    if (it.need && any(ws.filter((_, k) => k !== i), it.need) < 0 && !it.need.some((st) => near(ws[i], st))) continue;
    const tries = it.in.map(([a, b]) => entry(a, b)).filter(Boolean);
    if (tries.length) return { ...tries[0], tries, loose: true };
  }
  return null;
}

function findNamed(said) {
  {
    const found = named(said);
    if (!found) return null;
    const { app } = found;
    const m = { index: found.index, 0: found.text };
    // its words, without the program's name (so "дискорд" can't count as "диск…" anything)
    const rest = said.slice(0, m.index) + ' ' + said.slice(m.index + m[0].length);
    let hit = app.actions.find(([, re]) => re.test(rest));
    // its words loosely: an intent said in other words ("вырубай уши в дискорде")
    if (!hit) {
      const ws = words(rest);
      const it = INTENTS.find((x) => any(ws, x.words) >= 0 && x.in.some(([a]) => a === app.id));
      const id = it?.in.find(([a]) => a === app.id)[1];
      hit = id && app.actions.find(([a]) => a === id);
    }
    if (!hit) return null;
    const [action, , keys, ru, en] = hit;
    const proc = app.procOf ? (app.procOf.find(([re]) => re.test(m[0]))?.[1] ?? app.proc) : app.proc;
    return { id: app.id, name: app.name, proc, back: app.back, action, keys, ru, en };
  }
  return null;
}

// for her brain: what she can press in which program
export function cheatSheet() {
  return [
    'PROGRAM CONTROLS. You CAN control any program\'s interface: never say you can\'t. For one known control use press_keys with `app` set (she brings it to the front first); for anything else (buttons with no shortcut, menus, typing in a field) use use_computer with the whole job. Known shortcuts:',
    ...APPS.map((a) => `- ${a.name}${a.proc ? ` (app: "${a.proc}")` : ' (app: chrome / msedge / firefox / browser)'}: ${a.actions.map(([id, , keys]) => `${id} ${keys}`).join(', ')}`),
    '- Discord, Telegram and most chat apps: ctrl+k quick switcher (then type_text a name, then press_keys enter) to open a chat.',
  ].join('\n');
}
