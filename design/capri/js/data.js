/* ==========================================================================
   Данные, каталог настроек и состояние Capri
   ========================================================================== */
(function () {
  'use strict';

  var MOODS = {
    calm: ['Спокойствие', [38, 255, 122]],
    angry: ['Злость', [245, 22, 87]],
    joy: ['Радость', [255, 206, 68]],
    laugh: ['Веселье', [255, 141, 49]],
    tease: ['Игривость', [255, 59, 116]],
    curious: ['Любопытство', [110, 43, 255]],
    surprise: ['Удивление', [178, 255, 89]],
    excited: ['Азарт', [255, 88, 60]],
    shy: ['Смущение', [214, 112, 255]],
    sad: ['Грусть', [92, 130, 255]]
  };

  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  var DIALOG_STYLES = [
    'Нейтральный', 'Романтический', 'Деловой', 'Безумный', 'Спокойный',
    'Остроумный', 'Заботливый', 'Цундере', 'Яндере', 'Лицемерие'
  ];

  var SETTINGS_GROUPS = [
    {
      id: 'brain',
      icon: 'brain',
      num: '01',
      label: 'Мозг и LLM',
      sections: [
        {
          title: 'Локальный движок и нагрузка',
          items: [
            { id: 'provider', type: 'stepper', label: 'Источник мозга', hint: 'Локальная Gemma 4 работает бесплатно и без интернета.', options: ['Локально (Gemma 4 E4B)', 'Gemini 2.5', 'Claude', 'OpenRouter', 'Ollama'] },
            { id: 'device', type: 'stepper', label: 'Устройство обработки', hint: 'Авто — видеокарта; при нехватке VRAM переходит на CPU.', options: ['Авто (GPU)', 'Видеокарта', 'Карта + CPU', 'Процессор'] },
            { id: 'speed', type: 'stepper', label: 'Скорость и глубина ответа', hint: 'Low — быстрые ответы; High/Max — больше контекста и рассуждений.', options: ['Low', 'Medium', 'High', 'Extra', 'Max'] },
            { id: 'replyLen', type: 'stepper', label: 'Длина ответов', hint: 'Кратко — 1–2 предложения; Подробно — с шагами и пояснениями.', options: ['Кратко', 'Обычно', 'Подробно'] },
            { id: 'chatMemory', type: 'stepper', label: 'Окно памяти в диалоге', hint: 'Сколько последних сообщений удерживается в оперативном контексте.', options: ['10 сообщ.', '20 сообщ.', '40 сообщ.'] },
            { id: 'talkCheck', type: 'switch', label: 'Доп. проверка диалога', hint: 'Повторная проверка смысла ответа (тратит время и токены).' },
            { id: 'answerCheck', type: 'switch', label: 'Проверка после действий', hint: 'Сверяет отчёт Капри с реальными итогами инструментов ПК.' }
          ]
        },
        {
          title: 'Параметры генерации LLM',
          items: [
            { id: 'useTemp', type: 'switch', label: 'Использовать температуру', hint: 'Выключенный параметр не передаётся модели.' },
            { id: 'temp', type: 'slider', label: 'Температура', hint: 'Ниже — точнее; выше — разнообразнее формулировки.', min: 0, max: 1.5, step: 0.05, decimals: 2, dependsOn: 'useTemp' },
            { id: 'usePenalty', type: 'switch', label: 'Штраф за повторы', hint: 'Уменьшает однотипные обороты речи.' },
            { id: 'penalty', type: 'slider', label: 'Сила штрафа', hint: 'Слишком высокое значение может нарушать связность.', min: 0, max: 1.0, step: 0.05, decimals: 2, dependsOn: 'usePenalty' }
          ]
        }
      ]
    },
    {
      id: 'voice',
      icon: 'voice',
      num: '02',
      label: 'Голос и слух',
      sections: [
        {
          title: 'Микрофон и распознавание (Parakeet v3)',
          items: [
            { id: 'listenMode', type: 'stepper', label: 'Режим микрофона', hint: 'В чате — по кнопке; «Эй, Капри» — по имени; Живой разговор — всегда.', options: ['Выкл', 'В чате', '«Эй, Капри»', 'Живой разговор'] },
            { id: 'micThreshold', type: 'slider', label: 'Порог микрофона', hint: 'Всё ниже черты игнорируется; 0 = автоподстройка под комнату.', min: 0, max: 100, step: 1, decimals: 0, unit: '%', liveMeter: true },
            { id: 'micBoost', type: 'slider', label: 'Усиление микрофона', hint: 'Для тихих микрофонов; при хрипе уменьшите.', min: 50, max: 400, step: 25, decimals: 0, unit: '%' },
            { id: 'bargeIn', type: 'stepper', label: 'Перебивание голосом', hint: 'Когда ваш голос останавливает её речь.', options: ['Чёткая фраза', 'Любой звук', 'Никогда'] },
            { id: 'cleanMic', type: 'switch', label: 'Чистить микрофон', hint: 'Подавление эха и фонового шума Windows.' },
            { id: 'hearPc', type: 'switch', label: 'Слышать звук ПК', hint: 'Запоминает отдельные реплики из видео и звонков.' }
          ]
        },
        {
          title: 'Озвучка и эффекты голоса (Fish Audio)',
          items: [
            { id: 'voiceOn', type: 'switch', label: 'Озвучивать ответы', hint: 'Ответы Капри звучат вслух с учётом её эмоции.' },
            { id: 'voiceModel', type: 'stepper', label: 'Модель голоса', hint: 'Модель синтеза Fish Audio.', options: ['S2.1 Pro', 'S2.1 Free', 'S2 Pro'] },
            { id: 'voicePreset', type: 'stepper', label: 'Характер звучания', hint: 'Пресет обработки голоса конструкта.', options: ['Чистый', 'Конструкт', 'Сломанный', 'Призрак в сети'] },
            { id: 'voiceVol', type: 'slider', label: 'Громкость голоса', hint: 'Громкость синтезированной речи.', min: 0, max: 150, step: 5, decimals: 0, unit: '%' },
            { id: 'sfxVol', type: 'slider', label: 'Громкость эффектов Капри', hint: 'Шаги, молнии и системные сигналы.', min: 0, max: 100, step: 5, decimals: 0, unit: '%' },
            { id: 'voiceSmooth', type: 'switch', label: 'Плавная речь', hint: 'Отключает заикания и цифровую эхо-дорожку.' }
          ]
        }
      ]
    },
    {
      id: 'screen',
      icon: 'screen',
      num: '03',
      label: 'Экран и руки',
      sections: [
        {
          title: 'Зрение и контекст экрана',
          items: [
            { id: 'seeScreen', type: 'stepper', label: 'Видит экран при вопросе', hint: 'Снимок берётся только в момент сообщения — без фоновой нагрузки.', options: ['Никогда', 'Когда указывают', 'Всегда'] },
            { id: 'screenComments', type: 'stepper', label: 'Комментарии к экрану', hint: 'Как часто Капри сама комментирует происходящее.', options: ['Нет', 'В играх', 'Всегда'] },
            { id: 'commentEvery', type: 'stepper', label: 'Интервал взгляда', hint: 'Как часто проверять изменения экрана.', options: ['20 сек', '45 сек', '1.5 мин', '3 мин'] }
          ]
        },
        {
          title: 'Инструменты управления ПК',
          items: [
            { id: 'pcControl', type: 'switch', label: 'Управлять ПК', hint: 'Запуск приложений, работа с файлами, окнами и браузером.' },
            { id: 'fewerConfirms', type: 'switch', label: 'Меньше подтверждений', hint: 'Обычные правки без диалогов; удаление и команды — с подтверждением.' },
            { id: 'pcReact', type: 'switch', label: 'Реагировать на ПК', hint: 'Батарея, USB-устройства, вылеты программ, нагрузка CPU.' },
            { id: 'alwaysWeb', type: 'switch', label: 'Всегда искать в сети', hint: 'Автоматически проверяет свежие факты перед ответом.' }
          ]
        }
      ]
    },
    {
      id: 'look',
      icon: 'look',
      num: '04',
      label: 'Капри и облик',
      sections: [
        {
          title: 'Внешний вид и окна',
          items: [
            { id: 'theme', type: 'stepper', label: 'Тема оформления', hint: 'Определяет визуальный стиль окон и оверлеев.', options: ['Capri', 'Night City', 'Pip-Boy'] },
            { id: 'capriSize', type: 'stepper', label: 'Размер Капри', hint: 'Масштаб персонажа на рабочем столе.', options: ['Маленькая', 'Средняя', 'Большая'] },
            { id: 'fps', type: 'stepper', label: 'Частота кадров', hint: 'Анимация спрайта и переходов интерфейса.', options: ['60 кадров', '30 кадров', 'Аниме (12/24)'] },
            { id: 'motionMode', type: 'stepper', label: 'Анимации окна', hint: 'Переходы, каскад и эффекты.', options: ['Полные', 'Минимум'] },
            { id: 'uiSfx', type: 'switch', label: 'Звуки интерфейса', hint: 'Тактильные щелчки и сигналы этого окна.' },
            { id: 'speakBuiltInPhrases', type: 'switch', label: 'Озвучивать встроенные фразы', hint: 'Короткие встроенные реплики Капри.' },
            { id: 'restPlace', type: 'stepper', label: 'Где отдыхает', hint: 'Позиция Капри в режиме покоя.', options: ['В углу', 'На панели задач'] }
          ]
        },
        {
          title: 'Поведение на рабочем столе',
          items: [
            { id: 'wander', type: 'switch', label: 'Гулять по экрану', hint: 'Свободно перемещается и присаживается на края окон.' },
            { id: 'possess', type: 'switch', label: 'Озорство', hint: 'Может проникать в обычные окна (полноэкранные игры не трогает).' },
            { id: 'jealous', type: 'switch', label: 'Ревновать к другим ИИ', hint: 'Реагирует на открытые вкладки с другими нейросетями.' },
            { id: 'follow', type: 'switch', label: 'Ходить за мной', hint: 'Переходит на активный монитор.' },
            { id: 'browserMiniPlayer', type: 'switch', label: 'Музыкальный мини-плеер', hint: 'Показывает RADIOPORT при закрытии настроек со звуком в браузере.' },
            { id: 'convertWheel', type: 'switch', label: 'Колесо конвертера', hint: 'Быстрое колесо форматов при перетаскивании файлов.' }
          ]
        }
      ]
    },
    {
      id: 'ext',
      icon: 'ext',
      num: '05',
      label: 'Скиллы и плагины',
      sections: []
    },
    {
      id: 'sys',
      icon: 'sys',
      num: '06',
      label: 'Клавиши и загрузки',
      sections: [
        {
          title: 'Профиль и сочетания клавиш',
          items: [
            { id: 'userName', type: 'text', label: 'Звать меня', hint: 'Имя, по которому Капри обращается к вам.' },
            { id: 'lang', type: 'stepper', label: 'Язык интерфейса', hint: 'Язык меню и реплик.', options: ['Русский', 'English', 'Авто'] },
            { id: 'keyToggle', type: 'keybind', label: 'Показать / скрыть Капри', hint: 'Работает поверх любых программ Windows.' },
            { id: 'keyChat', type: 'keybind', label: 'Открыть быстрый чат', hint: 'Мгновенный фокус строки разговора.' },
            { id: 'keyDictate', type: 'keybind', label: 'Голосовая диктовка', hint: 'Запись речи прямо в поле ввода.' },
            { id: 'keyTextfix', type: 'keybind', label: 'Правка выделенного текста', hint: 'Открывает компактное окно правки у курсора.' }
          ]
        }
      ]
    }
  ];

  var DEFAULT_VALUES = {
    provider: 'Локально (Gemma 4 E4B)',
    device: 'Авто (GPU)',
    speed: 'Medium',
    replyLen: 'Обычно',
    chatMemory: '20 сообщ.',
    talkCheck: false,
    answerCheck: true,
    useTemp: true,
    temp: 0.85,
    usePenalty: false,
    penalty: 0.30,
    listenMode: 'В чате',
    micThreshold: 18,
    micBoost: 100,
    bargeIn: 'Чёткая фраза',
    cleanMic: true,
    hearPc: false,
    voiceOn: true,
    voiceModel: 'S2.1 Pro',
    voicePreset: 'Конструкт',
    voiceVol: 85,
    sfxVol: 70,
    voiceSmooth: true,
    seeScreen: 'Когда указывают',
    screenComments: 'В играх',
    commentEvery: '45 сек',
    pcControl: true,
    fewerConfirms: false,
    pcReact: true,
    alwaysWeb: false,
    theme: 'Capri',
    capriSize: 'Средняя',
    fps: '60 кадров',
    motionMode: 'Полные',
    uiSfx: true,
    speakBuiltInPhrases: true,
    restPlace: 'В углу',
    wander: true,
    possess: false,
    jealous: false,
    follow: true,
    browserMiniPlayer: true,
    convertWheel: true,
    userName: 'Romanov',
    lang: 'Русский',
    keyToggle: 'Ctrl+Alt+C',
    keyChat: 'Ctrl+Alt+Space',
    keyDictate: 'Ctrl+Alt+D',
    keyTextfix: 'Ctrl+Alt+E',
    allowSwearing: true,
    adultMode: false,
    dvdMode: false,
    uyuMode: false,
    speakReminders: true,
    dialogStyle: 'Нейтральный'
  };

  var SKILLS = [
    { id: 'code-review', name: 'Строгий код-ревьюер', desc: 'Проверяет архитектуру, типы и крайние случаи перед ответом.', builtin: true, enabled: true },
    { id: 'ru-concise', name: 'Живой короткий тон', desc: 'Отвечает по существу без шаблонных вступлений.', builtin: true, enabled: true },
    { id: 'notes-helper', name: 'Конспект встреч', desc: 'Структурирует заметки по действиям и срокам.', builtin: false, enabled: false }
  ];

  var PLUGINS = [
    { id: 'system', name: 'Система и файлы', desc: 'Встроенные инструменты работы с окнами, папками и архивами.', builtin: true, enabled: true },
    { id: 'browser', name: 'Веб-браузер Капри', desc: 'Управление вкладками, поиском и захватом медиа в мини-плеер.', builtin: true, enabled: true },
    { id: 'checkers', name: 'Шашки с Капри', desc: 'Пользовательский UI-плагин мини-игры в браузере.', builtin: false, enabled: true }
  ];

  var DOWNLOADS = [
    { id: 'engine', name: 'Движок мозга (llama.cpp)', size: '640 МБ', pct: 100, status: 'Установлено · готово' },
    { id: 'gemma', name: 'Gemma 4 E4B (зрение + диалог)', size: '4.1 ГБ', pct: 72, status: 'Загружается · 22.4 МБ/с', active: true },
    { id: 'ears', name: 'Parakeet v3 (слух RU/EN)', size: '510 МБ', pct: 100, status: 'Установлено · используется' }
  ];

  var CHAT_THREADS = [
    {
      id: 't1',
      title: 'Сборка релиза',
      updated: '12:28',
      messages: [
        { who: 'user', time: '12:24', text: 'Проверь последний лог сборки и посмотри, почему просел FPS в плеере.', files: ['build-portable.log (182 КБ)'] },
        { who: 'capri', time: '12:25', text: 'Проверила: лишний рендер идёт на перерисовку волны при свёрнутом окне. Ограничила цикл только видимым состоянием.' },
        { who: 'user', time: '12:27', text: 'Отлично, тогда собирай портативный архив и поставь мне напоминание через 20 минут.' },
        { who: 'capri', time: '12:28', text: 'Таймер поставила. Остался финальный шаг упаковки файлов в ZIP — запускать?', approval: 'Запустить сборку портативной версии Capri (electron-builder)?' }
      ]
    },
    {
      id: 't2',
      title: 'Помощь с кодом',
      updated: 'Вчера',
      messages: [
        { who: 'capri', time: '21:14', text: 'В редакторе кода открыты модули таймера. Могу переписать обработчик паузы или добавить тесты.' }
      ]
    },
    {
      id: 't3',
      title: 'Настройка микрофона',
      updated: '24.11',
      messages: [
        { who: 'capri', time: '18:05', text: 'Порог микрофона сейчас на 18% — шум вентилятора отсекается, а твой голос проходит чисто.' }
      ]
    }
  ];

  var CODE_FILES = [
    {
      name: 'timers.js',
      content: "function createTimer(minutes, label) {\n  const due = Date.now() + minutes * 60000;\n  return { id: 't_' + due, due, label, spoken: true };\n}",
      saved: "function createTimer(minutes, label) {\n  const due = Date.now() + minutes * 60000;\n  return { id: 't_' + due, due, label, spoken: true };\n}"
    },
    {
      name: 'audio.js',
      content: "export function clampVolume(v) {\n  return Math.max(0, Math.min(1, Number(v) || 0));\n}",
      saved: "export function clampVolume(v) {\n  return Math.max(0, Math.min(1, Number(v) || 0));\n}"
    }
  ];

  var NOTES = [
    { id: 'n1', subject: 'user', source: 'Вручную', date: '26.11.2026', text: 'Предпочитает конкретные ответы без воды, с точными цифрами и быстрыми действиями.' },
    { id: 'n2', subject: 'capri', source: 'Из диалога', date: '26.11.2026', text: 'Держит живой, острый и деловой тон без шаблонных извинений.' },
    { id: 'n3', subject: 'user', source: 'Из диалога', date: '25.11.2026', text: 'Работает с Electron, JS и Windows-автоматизацией.' }
  ];

  var TIMERS = [
    { id: 'r1', remainsSec: 285, text: 'Проверить сборку архива' },
    { id: 'r2', remainsSec: 1500, text: 'Перерыв и вода' }
  ];

  var RADIO_TRACKS = [
    { station: 'CAPRICORN FM', title: 'Chromashard Overdrive', artist: 'Trigger Construct', dur: 214 },
    { station: 'SIGNAL // 09', title: 'Neon Fracture', artist: 'Kuro & Capri', dur: 186 },
    { station: 'NIGHT LINK', title: 'Acid Emerald', artist: 'Vex Echo', dur: 242 }
  ];

  var BROWSER_TABS = [
    { id: 'b1', title: 'Night City Radio · Поток', url: 'https://music.youtube.com/watch?v=capricorn', body: 'Воспроизведение аудиопотока активно. Можно свернуть окно браузера и управлять треками прямо из мини-плеера RADIOPORT.' },
    { id: 'b2', title: 'Локальные модели Gemma 4', url: 'http://127.0.0.1:11434/models', body: 'Активный движок: Gemma 4 E4B (GPU). Контекст: 8192 токена, поддержка анализа изображений экрана включена.' },
    { id: 'b3', title: 'Шашки с Капри', url: 'capri-plugin://checkers', body: 'Партия 8×8 · ваш ход чёрными. Капри ждёт ответного хода.' }
  ];

  var EXP_FOLDERS = {
    root: {
      path: 'Этот компьютер',
      files: [
        { name: 'Локальный диск (C:)', modified: '26.11 10:12', type: 'Диск NTFS', size: '412 ГБ', bytes: 412000000000 },
        { name: 'Проекты (E:)', modified: '26.11 12:40', type: 'Диск NVMe', size: '1.8 ТБ', bytes: 1800000000000 }
      ]
    },
    apps: {
      path: 'Установленные программы',
      files: [
        { name: 'Capri Desktop', modified: '26.11 12:20', type: 'v0.9.33', size: '284 МБ', bytes: 284000000 },
        { name: 'Visual Studio Code', modified: '24.11 19:05', type: 'v1.96', size: '410 МБ', bytes: 410000000 },
        { name: 'Node.js LTS', modified: '18.11 14:15', type: 'v22.11', size: '96 МБ', bytes: 96000000 }
      ]
    },
    project: {
      path: 'E:\\Proekt\\capri-desktop-design',
      files: [
        { name: 'package.json', modified: '26.11 12:15', type: 'Конфиг JSON', size: '4.8 КБ', bytes: 4800 },
        { name: 'mainframe.js', modified: '26.11 11:48', type: 'JavaScript', size: '94 КБ', bytes: 94000 },
        { name: 'capri-cutout.png', modified: '25.11 20:10', type: 'Спрайт PNG', size: '77 КБ', bytes: 77000 },
        { name: 'build-portable.log', modified: '26.11 12:22', type: 'Журнал LOG', size: '182 КБ', bytes: 182000 }
      ]
    },
    downloads: {
      path: 'C:\\Users\\Romanov\\Downloads',
      files: [
        { name: 'Capri-Setup-0.9.33.exe', modified: '26.11 12:10', type: 'Установщик', size: '142 МБ', bytes: 142000000 },
        { name: 'gemma-4-e4b-q4.gguf', modified: '25.11 16:40', type: 'Веса LLM', size: '4.1 ГБ', bytes: 4100000000 },
        { name: 'voice-sample.mp3', modified: '24.11 21:03', type: 'Аудио MP3', size: '3.2 МБ', bytes: 3200000 },
        { name: 'meeting-notes.md', modified: '24.11 13:18', type: 'Markdown', size: '12 КБ', bytes: 12000 }
      ]
    },
    models: {
      path: 'E:\\Proekt\\capri-desktop-design\\models',
      files: [
        { name: 'gemma-4-e4b-q4.gguf', modified: '25.11 16:40', type: 'Модель LLM', size: '4.1 ГБ', bytes: 4100000000 },
        { name: 'parakeet-v3-onnx', modified: '22.11 09:30', type: 'Папка модели', size: '510 МБ', bytes: 510000000 }
      ]
    }
  };

  var WHEEL_DATA = {
    files: {
      count: '3 ФАЙЛА',
      hint: 'КОНВЕРТАЦИЯ',
      sectors: [
        { title: 'PNG', sub: 'без потерь' },
        { title: 'WEBP', sub: 'лёгкий' },
        { title: 'JPG', sub: 'фото' },
        { title: 'PDF', sub: 'документ' },
        { title: 'AVIF', sub: 'компакт' },
        { title: 'ZIP', sub: 'архив' }
      ]
    },
    actions: {
      count: 'КАПРИ',
      hint: 'БЫСТРЫЙ ПУСК',
      sectors: [
        { title: 'ЭКРАН', sub: 'снимок' },
        { title: 'ЧАТ', sub: 'диалог' },
        { title: 'ДИКТОВКА', sub: 'голос' },
        { title: 'ФАЙЛЫ', sub: 'проводник' },
        { title: 'ПЛЕЕР', sub: 'radioport' },
        { title: 'СКРЫТЬ', sub: 'свернуть' }
      ]
    }
  };

  var TEXTFIX_MODES = {
    fix: 'Привет, отправь <mark>финальную сборку</mark> до 18:00 — я сразу проверю <mark>отчёт по логам</mark> и выложу обновление.',
    short: '<mark>Отправь сборку</mark> до 18:00, проверю логи и выложу апдейт.',
    formal: 'Прошу направить <mark>итоговую сборку</mark> до 18:00 для проверки <mark>журнала работы</mark> и публикации обновления.',
    en: 'Please send the <mark>final build</mark> before 6:00 PM so I can review the <mark>logs</mark> and publish the update.'
  };

  var PREVIEW_ITEMS = [
    { name: 'capri-cutout.png', meta: 'Спрайт персонажа · 77 КБ · PNG', img: '../../assets/capri/capri-cutout.png' },
    { name: 'face-calm.png', meta: 'Портрет (спокойная) · 92 КБ · PNG', img: '../../assets/capri/face-calm.png' },
    { name: 'face-aside.png', meta: 'Портрет (хитрая) · 90 КБ · PNG', img: '../../assets/capri/face-aside.png' }
  ];

  window.CapriData = {
    MOODS: MOODS,
    BAYER: BAYER,
    DIALOG_STYLES: DIALOG_STYLES,
    SETTINGS_GROUPS: SETTINGS_GROUPS,
    DEFAULT_VALUES: DEFAULT_VALUES,
    SKILLS: SKILLS,
    PLUGINS: PLUGINS,
    DOWNLOADS: DOWNLOADS,
    CHAT_THREADS: CHAT_THREADS,
    CODE_FILES: CODE_FILES,
    NOTES: NOTES,
    TIMERS: TIMERS,
    RADIO_TRACKS: RADIO_TRACKS,
    BROWSER_TABS: BROWSER_TABS,
    EXP_FOLDERS: EXP_FOLDERS,
    WHEEL_DATA: WHEEL_DATA,
    TEXTFIX_MODES: TEXTFIX_MODES,
    PREVIEW_ITEMS: PREVIEW_ITEMS,
    DEFAULT_ROLE: 'Ты — Капри, виртуальный помощник на рабочем столе. Помогаешь с кодом, файлами, поиском, напоминаниями и повседневными задачами на ПК.',
    DEFAULT_CHARACTER: 'Говори смело, живо и без канцелярита. Острый ум, лёгкая дерзость конструкта и реальная помощь по делу.'
  };
})();
