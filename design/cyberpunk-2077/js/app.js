/* Интерактивная логика макета Capri · Cyberpunk 2077 */
(function () {
  'use strict';

  var FX = window.CP2077FX;
  var $ = function (id) { return document.getElementById(id); };

  var TAB_ORDER = ['home', 'chat', 'settings', 'timers', 'memory', 'role'];

  /* ---- 10 оригинальных эмоций из src/renderer/js/mood-view.js ---- */
  var MOODS = {
    calm: ['Спокойствие', [56, 205, 199]],
    angry: ['Злость', [245, 32, 65]],
    joy: ['Радость', [255, 198, 43]],
    laugh: ['Веселье', [255, 141, 49]],
    tease: ['Игривость', [230, 62, 168]],
    curious: ['Любопытство', [109, 157, 255]],
    surprise: ['Удивление', [202, 238, 84]],
    excited: ['Азарт', [255, 95, 41]],
    shy: ['Смущение', [185, 107, 232]],
    sad: ['Грусть', [73, 82, 209]]
  };
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  function MoodView(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.current = { calm: 1 };
    this.target = { calm: 1 };
    this.active = false;
    this.raf = 0;
    this.last = 0;
    this.motion = true;
    this.pointer = { x: 0, y: 0 };
    this.phase = 0;
    var self = this;
    canvas.onpointermove = function (event) {
      var r = canvas.getBoundingClientRect();
      self.pointer = {
        x: (event.clientX - r.left) / r.width - 0.5,
        y: (event.clientY - r.top) / r.height - 0.5
      };
    };
    canvas.onpointerleave = function () {
      self.pointer = { x: 0, y: 0 };
    };
  }

  MoodView.prototype.update = function (moodState) {
    var mixList = (moodState && moodState.mix) || [{ kind: 'calm', weight: 1 }];
    var next = {};
    mixList.forEach(function (m) {
      if (MOODS[m.kind]) next[m.kind] = m.weight;
    });
    this.target = next;
    if (!this.motion || FX.calm()) {
      this.current = Object.assign({}, this.target);
      this.draw();
    }
  };

  MoodView.prototype.setActive = function (on) {
    this.active = on;
    cancelAnimationFrame(this.raf);
    if (on) {
      this.draw();
      this.tick();
    }
  };

  MoodView.prototype.setMotion = function (on) {
    this.motion = on;
    this.setActive(this.active);
  };

  MoodView.prototype.tick = function () {
    if (!this.active || !this.motion || FX.calm()) return;
    var self = this;
    this.raf = requestAnimationFrame(function (now) {
      if (now - self.last >= 1000 / 12) {
        var dt = Math.min(0.15, (now - (self.last || now)) / 1000);
        self.last = now;
        self.phase += dt;
        Object.keys(MOODS).forEach(function (kind) {
          self.current[kind] = (self.current[kind] || 0) + ((self.target[kind] || 0) - (self.current[kind] || 0)) * 0.07;
        });
        self.draw();
      }
      self.tick();
    });
  };

  MoodView.prototype.draw = function () {
    var w = this.canvas.width;
    var h = this.canvas.height;
    var time = this.phase;
    var image = this.ctx.createImageData(w, h);
    var pixels = image.data;
    var keys = Object.keys(MOODS);
    var mix = Object.keys(this.current)
      .filter(function (k) { return this.current[k] > 0.002; }, this)
      .map(function (kind) {
        var idx = keys.indexOf(kind);
        return {
          weight: this.current[kind],
          color: MOODS[kind][1],
          cx: Math.sin(time * 0.43 + idx * 2.3) * 0.35,
          cy: Math.cos(time * 0.39 + idx * 1.7) * 0.22
        };
      }, this);

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var px = (x / w - 0.5) * 2.7 - this.pointer.x * 0.1;
        var py = (y / h - 0.5) * 2.1 - this.pointer.y * 0.1;
        var field = 0;
        var mass = 0;
        var r = 0;
        var g = 0;
        var b = 0;
        for (var i = 0; i < mix.length; i++) {
          var m = mix[i];
          var dx = px - m.cx;
          var dy = py - m.cy;
          var body = Math.exp(-(dx * dx * 2.8 + dy * dy * 2.1));
          var ripple = 0.82 + Math.sin(px * 8 + time * 0.8 + Math.sin(py * 7 - time * 0.6)) * 0.16;
          var value = body * ripple * m.weight;
          r += m.color[0] * value;
          g += m.color[1] * value;
          b += m.color[2] * value;
          mass += value;
          field += value * 2.9;
        }
        var dither = BAYER[(y % 4) * 4 + (x % 4)] / 16;
        var ink = Math.max(0, Math.min(1, (field - 0.19) * 2.2));
        var lit = ink > dither * 0.8;
        var brightness = 0.55 + Math.min(1, field) * 0.4;
        var offset = (y * w + x) * 4;
        pixels[offset] = lit ? Math.round(r / Math.max(0.001, mass) * brightness / 16) * 16 : 7;
        pixels[offset + 1] = lit ? Math.round(g / Math.max(0.001, mass) * brightness / 16) * 16 : 15;
        pixels[offset + 2] = lit ? Math.round(b / Math.max(0.001, mass) * brightness / 16) * 16 : 24;
        pixels[offset + 3] = 255;
      }
    }
    this.ctx.putImageData(image, 0, 0);
  };

  /* ---- Состояние приложения ---- */
  var state = {
    scene: 'mainframe',
    tab: 'settings',
    settingsCat: 'brain',
    motion: 'full',
    sfx: true,
    effort: 'Medium',
    webSearch: true,
    chatMode: 'dialog',
    activeTopicId: 't1',
    micTestActive: false,
    radioPlaying: false,
    radioTrackIdx: 0,
    radioProgress: 38,
    radioVolume: 78,
    reminderType: 'timer',
    timerParts: { hours: 0, minutes: 5, seconds: 0 },
    moodMotion: true,
    mood: {
      dominant: 'calm',
      preview: false,
      styleWeight: 0.25,
      mix: [{ kind: 'calm', weight: 1 }]
    },
    editingNoteId: '',
    noteSubject: 'user',
    apiProvider: 'Локальная модель (Gemma 4 E4B)',
    wideWindow: false,
    wheelMode: 'files',
    wheelHotIdx: -1,
    expFolder: 'project',
    expSelected: 'preview.html',
    values: {
      provider: 'Локально (Gemma 4 E4B)',
      device: 'Авто (GPU)',
      speed: 'Medium',
      replyLen: 'Обычно',
      useTemp: true,
      temp: 0.85,
      usePenalty: false,
      penalty: 0.30,
      listenMode: 'В чате',
      earsModel: 'Parakeet v3 (RU/EN)',
      micThreshold: 18,
      cleanMic: true,
      hearPc: false,
      voiceOn: true,
      seeScreen: 'Когда указывают',
      screenComments: 'В играх',
      pcControl: true,
      fewerConfirms: false,
      pcReact: true,
      alwaysWeb: false,
      theme: 'Night City',
      capriSize: 'Средняя',
      fps: '60 кадров',
      uiEffects: true,
      uiSfx: true,
      restPlace: 'В углу',
      wander: true,
      possess: false,
      jealous: false,
      follow: true,
      dvdMode: false,
      uyuMode: false,
      speakReminders: true,
      dialogStyle: 'Нейтральный',
      personality: 'Капри',
      userName: '',
      lang: 'Русский',
      keyToggle: 'Ctrl + Alt + C',
      keyChat: 'Ctrl + Alt + Space',
      keyDictate: 'Ctrl + Alt + D'
    },
    collapsedGroups: {}
  };

  var DEFAULT_VALUES = JSON.parse(JSON.stringify(state.values));

  /* ---- Настройки (9 логичных разделов: Мозг + LLM объединены в Мозг) ---- */
  var SETTINGS_CATALOG = [
    {
      id: 'brain',
      label: 'Мозг',
      groups: [
        {
          id: 'g-engine',
          title: 'Мозг на этом ПК',
          collapsible: false,
          items: [
            { id: 'device', type: 'select', label: 'Устройство обработки', hint: 'Авто: видеокарта, если не поместится — перейдёт на процессор.', options: ['Авто (GPU)', 'Видеокарта', 'Видеокарта + CPU', 'Процессор'] },
            { id: 'speed', type: 'select', label: 'Скорость ответа и нагрузка', hint: 'Low — быстрые короткие ответы; Medium — баланс; High/Max — глубже рассуждения.', options: ['Low', 'Medium', 'High', 'Extra', 'Max'] },
            { id: 'replyLen', type: 'select', label: 'Её ответы', hint: 'Кратко — 1–2 предложения; Обычно — несколько; Подробно — развёрнуто.', options: ['Кратко', 'Обычно', 'Подробно'] }
          ]
        },
        {
          id: 'g-llm',
          title: 'Параметры генерации LLM',
          collapsible: true,
          items: [
            { id: 'useTemp', type: 'switch', label: 'Использовать температуру', hint: 'Выключенный параметр не передаётся в запрос к модели.' },
            { id: 'temp', type: 'range', label: 'Температура', hint: 'Ниже — предсказуемее слова; выше — больше разнообразия.', min: 0, max: 1.5, step: 0.05, decimals: 2, dependsOn: 'useTemp' },
            { id: 'usePenalty', type: 'switch', label: 'Использовать штраф за повтор', hint: 'Снижает повторяемость одинаковых оборотов речи.' },
            { id: 'penalty', type: 'range', label: 'Штраф за повтор', hint: '0 — без штрафа; слишком высокий может ухудшать связность.', min: 0, max: 1.0, step: 0.05, decimals: 2, dependsOn: 'usePenalty' }
          ]
        }
      ]
    },
    {
      id: 'hear',
      label: 'Слух',
      groups: [
        {
          id: 'g-hear',
          title: 'Микрофон и речь',
          collapsible: false,
          items: [
            { id: 'listenMode', type: 'select', label: 'Режим микрофона', hint: 'В чате — по кнопке; «Эй, Капри» — по имени; Живой разговор — всегда.', options: ['Выкл', 'В чате', '«Эй, Капри»', 'Живой разговор'] },
            { id: 'earsModel', type: 'select', label: 'Модель слуха', hint: 'Parakeet v3 понимает русский и английский сразу, локально.', options: ['Parakeet v3 (RU/EN)', 'Авто'] },
            { id: 'micThreshold', type: 'range', label: 'Порог микрофона', hint: 'Всё, что тише черты, игнорируется как фоновый шум комнаты.', min: 0, max: 100, step: 1, decimals: 0 },
            { id: 'micTest', type: 'micTest', label: 'Проверка микрофона', hint: 'Живой индикатор входного сигнала.' },
            { id: 'cleanMic', type: 'switch', label: 'Чистить микрофон', hint: 'Подавление эха и шума средствами Windows.' },
            { id: 'hearPc', type: 'switch', label: 'Слышать звук ПК', hint: 'Периодически распознаёт речь из видео и звонков.' }
          ]
        }
      ]
    },
    {
      id: 'watch',
      label: 'Экран',
      groups: [
        {
          id: 'g-watch',
          title: 'Экран',
          collapsible: false,
          items: [
            { id: 'seeScreen', type: 'select', label: 'Видит экран при обращении', hint: 'Снимок передаётся только в момент вашего вопроса, без фоновых лагов.', options: ['Никогда', 'Когда указывают', 'Всегда'] },
            { id: 'screenComments', type: 'select', label: 'Комментарии к экрану', hint: 'Как часто Капри комментирует происходящее на экране.', options: ['Нет', 'В играх', 'Всегда'] }
          ]
        }
      ]
    },
    {
      id: 'hands',
      label: 'Действия',
      groups: [
        {
          id: 'g-hands',
          title: 'Её руки',
          collapsible: false,
          items: [
            { id: 'pcControl', type: 'switch', label: 'Управлять ПК', hint: 'Приложения, файлы, документы, печать и проверка.' },
            { id: 'fewerConfirms', type: 'switch', label: 'Меньше подтверждений', hint: 'Обычные правки без лишних окон; удаление и команды — с подтверждением.' },
            { id: 'pcReact', type: 'switch', label: 'Реагировать на ПК', hint: 'Батарея, флешка, запуск игры, высокая нагрузка.' },
            { id: 'alwaysWeb', type: 'switch', label: 'Всегда искать в интернете', hint: 'Сверяется с сетью перед ответом.' }
          ]
        }
      ]
    },
    {
      id: 'look',
      label: 'Внешний вид',
      groups: [
        {
          id: 'g-look',
          title: 'Внешний вид',
          collapsible: false,
          items: [
            { id: 'theme', type: 'select', label: 'Тема', hint: 'Определяет стиль окон и внешний вид интерфейса.', options: ['Night City', 'Capri'] },
            { id: 'capriSize', type: 'select', label: 'Размер Капри', hint: 'Масштаб персонажа на рабочем столе.', options: ['Маленькая', 'Средняя', 'Большая'] },
            { id: 'fps', type: 'select', label: 'Кадры', hint: 'Плавность анимаций и спрайтов.', options: ['60 кадров', '30 кадров', 'Аниме (12/24)'] },
            { id: 'uiEffects', type: 'switch', label: 'Эффекты интерфейса', hint: 'Анимации переходов, декодирование заголовков и глитч-сигналы.' },
            { id: 'uiSfx', type: 'switch', label: 'Звуки меню', hint: 'Щелчки и сигналы этого окна.' },
            { id: 'restPlace', type: 'select', label: 'Где отдыхает', hint: 'Где Капри находится в режиме покоя.', options: ['В углу', 'На панели задач'] }
          ]
        }
      ]
    },
    {
      id: 'habits',
      label: 'Поведение',
      groups: [
        {
          id: 'g-habits',
          title: 'Поведение',
          collapsible: false,
          items: [
            { id: 'wander', type: 'switch', label: 'Гулять', hint: 'Ходит сама по себе по экрану.' },
            { id: 'possess', type: 'switch', label: 'Озорство', hint: 'Перехватывает обычные окна; полноэкранные программы не трогает.' },
            { id: 'jealous', type: 'switch', label: 'Ревновать', hint: 'Реагирует на открытые вкладки с другими ИИ.' },
            { id: 'follow', type: 'switch', label: 'Ходить за мной', hint: 'Переходит на активный монитор.' }
          ]
        }
      ]
    },
    {
      id: 'profile',
      label: 'Профиль',
      groups: [
        {
          id: 'g-profile',
          title: 'Пользователь',
          collapsible: false,
          items: [
            { id: 'userName', type: 'text', label: 'Звать меня', hint: 'Имя, которое Капри использует при обращении к вам.' },
            { id: 'lang', type: 'select', label: 'Язык', hint: 'Язык интерфейса и ответов.', options: ['Русский', 'English', 'Авто'] }
          ]
        }
      ]
    },
    {
      id: 'keys',
      label: 'Клавиши',
      groups: [
        {
          id: 'g-keys',
          title: 'Сочетания клавиш',
          collapsible: false,
          items: [
            { id: 'keyToggle', type: 'shortcut', label: 'Показать / скрыть Капри', hint: 'Работает в любой программе поверх окон.' },
            { id: 'keyChat', type: 'shortcut', label: 'Открыть чат', hint: 'Быстрый переход к диалогу.' },
            { id: 'keyDictate', type: 'shortcut', label: 'Диктовка', hint: 'Запись голоса прямо в строку ввода.' }
          ]
        }
      ]
    },
    {
      id: 'downloads',
      label: 'Загрузки',
      groups: [
        {
          id: 'g-dl',
          title: 'Локальные файлы',
          collapsible: false,
          items: [
            { id: 'dlList', type: 'downloads', label: 'Пакеты', hint: 'Движок, локальный мозг и модель слуха.' }
          ]
        }
      ]
    }
  ];

  var dlItems = [
    { id: 'engine', name: 'Движок мозга (llama.cpp)', size: '640 МБ', pct: 100, status: 'Скачано', meta: 'Готово к работе' },
    { id: 'gemma', name: 'Gemma 4 E4B — видит экран', size: '4.1 ГБ', pct: 64, status: 'Скачиваю · 18.4 МБ/с', active: true, meta: 'Осталось ~2 мин' },
    { id: 'ears', name: 'Уши: русский + английский (Parakeet v3)', size: '510 МБ', pct: 100, status: 'Скачано', meta: 'Готово к работе' }
  ];

  var chatTopics = [
    {
      id: 't1',
      title: 'Основной диалог',
      messages: [
        { who: 'user', text: 'Проверь текущий интерфейс: настрой верхнее меню и ползунки под игру, и верни оригинальные оверлеи.' },
        { who: 'capri', text: 'Готово. В верхнем меню голубое выделение плавно скользит вдоль вогнутой линии, в настройках стоят точные ползунки и селекторы, а во второй сцене — мои оригинальные оверлеи.' }
      ]
    },
    {
      id: 't2',
      title: 'Помощь с кодом',
      messages: [
        { who: 'user', text: 'Надо сохранить все переходы и звуки, но чтобы они не мешали.' },
        { who: 'capri', text: 'Хорошо: плавный запуск, переключение вкладок, декодирование заголовков и Web Audio звуки остались на месте. В любой момент их можно переключить в режим «Минимум».' }
      ]
    },
    {
      id: 't3',
      title: 'Плеер и оверлей',
      messages: [
        { who: 'capri', text: 'Во вкладке «Окна и оверлей Капри» показаны панель речи, мини-плеер RADIOPORT с меню, секторное колесо и Проводник.' }
      ]
    }
  ];

  var remindersList = [
    { id: 'r1', at: Date.now() + 5 * 60000, text: 'Проверить духовку' },
    { id: 'r2', at: Date.now() + 25 * 60000, text: 'Сделать перерыв' }
  ];

  var notesList = [
    { id: 'n1', subject: 'user', source: 'manual', date: '26.11.2026', text: 'Предпочитает точный дизайн в стиле Cyberpunk 2077 без лишних фоновых полос.' },
    { id: 'n2', subject: 'capri', source: 'dialog', date: '26.11.2026', text: 'Отвечает кратко, понятно и по делу.' }
  ];

  var DEFAULT_ROLE_TEXT = 'Ты — Капри, цифровой помощник на рабочем столе. Помогаешь с вопросами, кодом, файлами, напоминаниями и повседневными задачами на ПК.';
  var DEFAULT_CHARACTER_TEXT = 'Говори живо, естественно и по делу. Сохраняй лёгкий характер без лишнего пафоса и шаблонных фраз.';
  var roleState = { role: DEFAULT_ROLE_TEXT, character: DEFAULT_CHARACTER_TEXT };

  var RADIO_TRACKS = [
    { station: 'NIGHT CITY RADIO', title: 'I Really Want to Stay at Your House', artist: 'Rosa Walton & Hallie Coggins', dur: 246 },
    { station: 'MORRO ROCK', title: 'Never Fade Away', artist: 'SAMURAI', dur: 198 },
    { station: 'VEXELSTROM', title: 'Resist and Disorder', artist: 'Rezodrone', dur: 224 }
  ];

  var WHEEL_DATA = {
    files: {
      count: '3 ФАЙЛА',
      hint: 'ВЫБЕРИТЕ ФОРМАТ',
      hint2: 'КОНВЕРТАЦИЯ',
      sectors: [
        { title: 'PNG', sub: 'без потерь' },
        { title: 'WEBP', sub: 'сжатый' },
        { title: 'JPG', sub: 'фото' },
        { title: 'PDF', sub: 'документ' },
        { title: 'AVIF', sub: 'компакт' },
        { title: 'ZIP', sub: 'архив' }
      ]
    },
    actions: {
      count: 'КАПРИ',
      hint: 'БЫСТРОЕ ДЕЙСТВИЕ',
      hint2: 'НАЖМИТЕ СЕКТОР',
      sectors: [
        { title: 'ЭКРАН', sub: 'снимок' },
        { title: 'ЧАТ', sub: 'диалог' },
        { title: 'ДИКТОВКА', sub: 'голос' },
        { title: 'ФАЙЛЫ', sub: 'поиск' },
        { title: 'ПЛЕЕР', sub: 'музыка' },
        { title: 'СКРЫТЬ', sub: 'окно' }
      ]
    }
  };

  var EXP_FOLDERS = {
    project: {
      path: 'E:\\Proekt\\capri-desktop-design',
      files: [
        { name: 'preview.html', type: 'HTML документ', size: '24 КБ' },
        { name: 'mainframe.js', type: 'JavaScript', size: '94 КБ' },
        { name: 'mood-view.js', type: 'JavaScript', size: '3 КБ' },
        { name: 'capri-cutout.png', type: 'Изображение PNG', size: '76 КБ' }
      ]
    },
    downloads: {
      path: 'C:\\Users\\Romanov\\Downloads',
      files: [
        { name: 'Capri-Setup-0.9.33.exe', type: 'Установщик', size: '142 МБ' },
        { name: 'notes-export.md', type: 'Markdown', size: '8 КБ' }
      ]
    },
    models: {
      path: 'E:\\Proekt\\capri-desktop-design\\models',
      files: [
        { name: 'gemma-4-e4b-q4.gguf', type: 'Веса модели', size: '4.1 ГБ' },
        { name: 'parakeet-v3-onnx', type: 'Папка модели', size: '510 МБ' }
      ]
    }
  };

  var moodView = null;

  /* ---- Точные игровые хелперы контролов CP2077 ---- */
  function createArrowSvg(dir) {
    var d = dir < 0 ? 'M7.5 1 L1.5 6 L7.5 11 Z' : 'M1.5 1 L7.5 6 L1.5 11 Z';
    return '<svg viewBox="0 0 9 12" width="9" height="12" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="miter"/></svg>';
  }

  function makeSelector(options, getVal, onChange) {
    var sel = document.createElement('div');
    sel.className = 'cp-selector';
    var curIdx = Math.max(0, options.indexOf(getVal()));

    var arrL = document.createElement('button');
    arrL.type = 'button';
    arrL.className = 'cp-selector__arr';
    arrL.innerHTML = createArrowSvg(-1);
    arrL.setAttribute('aria-label', 'Предыдущее значение');

    var valEl = document.createElement('span');
    valEl.className = 'cp-selector__val';
    valEl.textContent = options[curIdx];

    var arrR = document.createElement('button');
    arrR.type = 'button';
    arrR.className = 'cp-selector__arr';
    arrR.innerHTML = createArrowSvg(1);
    arrR.setAttribute('aria-label', 'Следующее значение');

    var pips = document.createElement('div');
    pips.className = 'cp-selector__pips';
    options.forEach(function (_, idx) {
      var pip = document.createElement('i');
      if (idx === curIdx) pip.className = 'is-on';
      pips.appendChild(pip);
    });

    function step(dir) {
      curIdx = (curIdx + dir + options.length) % options.length;
      valEl.textContent = options[curIdx];
      Array.prototype.forEach.call(pips.children, function (p, i) {
        p.className = i === curIdx ? 'is-on' : '';
      });
      sel.style.setProperty('--sdir', String(dir));
      sel.classList.remove('cp-slide');
      void sel.offsetWidth;
      sel.classList.add('cp-slide');
      FX.sfx.step(dir);
      onChange(options[curIdx]);
    }

    arrL.onclick = function () { step(-1); };
    arrR.onclick = function () { step(1); };
    sel.append(arrL, valEl, arrR, pips);
    return sel;
  }

  function makeSwitch(isOn, onChange) {
    var box = document.createElement('div');
    box.className = 'cp-switch';

    var btnOff = document.createElement('button');
    btnOff.type = 'button';
    btnOff.textContent = 'ВЫКЛ';
    btnOff.className = !isOn ? 'is-off-active' : '';

    var btnOn = document.createElement('button');
    btnOn.type = 'button';
    btnOn.textContent = 'ВКЛ';
    btnOn.className = isOn ? 'is-on-active' : '';

    function toggle(nextVal) {
      if (isOn === nextVal) return;
      isOn = nextVal;
      btnOff.className = !isOn ? 'is-off-active' : '';
      btnOn.className = isOn ? 'is-on-active' : '';
      FX.sfx.toggle(isOn);
      if (!FX.calm()) {
        box.classList.remove('cp-flip');
        void box.offsetWidth;
        box.classList.add('cp-flip');
      }
      onChange(isOn);
    }

    btnOff.onclick = function () { toggle(false); };
    btnOn.onclick = function () { toggle(true); };
    box.append(btnOff, btnOn);
    return box;
  }

  function makeSlider(opts) {
    var wrap = document.createElement('div');
    wrap.className = 'cp-slider' + (opts.compact ? ' is-compact' : '');

    var thumb = document.createElement('span');
    thumb.className = 'cp-slider__thumb';

    var out = document.createElement('output');

    var input = document.createElement('input');
    input.type = 'range';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    input.value = String(opts.value);
    if (opts.ariaLabel) input.setAttribute('aria-label', opts.ariaLabel);
    if (opts.disabled) input.disabled = true;

    function sync(val) {
      var span = opts.max - opts.min || 1;
      var pct = Math.max(0, Math.min(1, (val - opts.min) / span));
      wrap.style.setProperty('--pct', pct.toFixed(4));
      out.textContent = opts.format ? opts.format(val) : Number(val).toFixed(opts.decimals || 0);
      out.classList.toggle('is-over-thumb', pct >= 0.38 && pct <= 0.62);
    }

    sync(opts.value);
    input.oninput = function () {
      var v = Number(input.value);
      sync(v);
      if (opts.onInput) opts.onInput(v);
    };
    input.onchange = function () {
      FX.sfx.step(1);
      if (opts.onChange) opts.onChange(Number(input.value));
    };

    wrap.append(thumb, out, input);
    return wrap;
  }

  /* ---- Плавно переезжающее голубое выделение по вогнутой кривой ---- */
  function moveMainTabPill() {
    var tabsWrap = $('main-tabs');
    var activeTab = tabsWrap && tabsWrap.querySelector('.cp-tab.is-active');
    var pill = $('main-tab-pill');
    if (!tabsWrap || !activeTab || !pill) return;

    var wrapRect = tabsWrap.getBoundingClientRect();
    var tabRect = activeTab.getBoundingClientRect();
    if (!wrapRect.width || !tabRect.width) return;

    var x = tabRect.left - wrapRect.left;
    var centerRatio = (x + tabRect.width / 2) / wrapRect.width; // 0..1
    var arcY = parseFloat(getComputedStyle(activeTab).getPropertyValue('--arc-y')) || 0;
    var tilt = (centerRatio - 0.5) * -2.2;

    pill.style.width = tabRect.width.toFixed(1) + 'px';
    pill.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + arcY.toFixed(1) + 'px, 0) rotate(' + tilt.toFixed(2) + 'deg)';
  }

  function moveSettingsSubPill() {
    var nav = $('settings-subnav');
    var active = nav && nav.querySelector('.settings-subtab.is-active');
    var pill = $('settings-sub-pill');
    if (!nav || !active || !pill) return;
    var navRect = nav.getBoundingClientRect();
    var btnRect = active.getBoundingClientRect();
    if (!navRect.width || !btnRect.width) return;

    var x = btnRect.left - navRect.left;
    var y = btnRect.top - navRect.top;
    pill.style.width = btnRect.width.toFixed(1) + 'px';
    pill.style.height = btnRect.height.toFixed(1) + 'px';
    pill.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, 0)';
  }

  /* ---- Переключение сцен и вкладок ---- */
  function setScene(nextScene) {
    state.scene = nextScene;
    var isMain = nextScene === 'mainframe';
    $('scene-mainframe').hidden = !isMain;
    $('scene-desktop').hidden = isMain;
    document.querySelectorAll('[data-scene]').forEach(function (btn) {
      var on = btn.dataset.scene === nextScene;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    FX.sfx.tab();
    if (isMain) {
      requestAnimationFrame(function () {
        moveMainTabPill();
        moveSettingsSubPill();
      });
      if (moodView) moodView.setActive(state.tab === 'memory');
    } else {
      if (moodView) moodView.setActive(false);
      renderRadioWave();
    }
  }

  var tabSwitchTimer = null;
  function setTab(nextTab) {
    if (!TAB_ORDER.includes(nextTab) || nextTab === state.tab) return;
    var prevTab = state.tab;
    var dir = TAB_ORDER.indexOf(nextTab) > TAB_ORDER.indexOf(prevTab) ? 1 : -1;
    var oldPage = document.querySelector('.cp-page[data-page="' + prevTab + '"]');
    var newPage = document.querySelector('.cp-page[data-page="' + nextTab + '"]');

    state.tab = nextTab;
    document.querySelectorAll('#main-tabs .cp-tab').forEach(function (btn) {
      var on = btn.dataset.tab === nextTab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    moveMainTabPill();
    FX.sfx.tab();

    clearTimeout(tabSwitchTimer);
    function revealNew() {
      document.querySelectorAll('.cp-page').forEach(function (p) {
        p.hidden = p.dataset.page !== nextTab;
        p.classList.remove('cp-out', 'cp-in');
      });
      if (newPage && !FX.calm()) {
        newPage.style.setProperty('--dir', String(dir));
        void newPage.offsetWidth;
        newPage.classList.add('cp-in');
        FX.rise(newPage);
      }
      if (nextTab === 'settings') requestAnimationFrame(moveSettingsSubPill);
      if (moodView) moodView.setActive(nextTab === 'memory');
      $('cp-main').scrollTop = 0;
    }

    if (!oldPage || FX.calm()) {
      revealNew();
      return;
    }
    oldPage.style.setProperty('--dir', String(dir));
    oldPage.classList.add('cp-out');
    tabSwitchTimer = setTimeout(revealNew, 110);
  }

  function stepTab(step) {
    var idx = TAB_ORDER.indexOf(state.tab);
    setTab(TAB_ORDER[(idx + step + TAB_ORDER.length) % TAB_ORDER.length]);
  }

  /* ---- Главная ---- */
  function renderHome() {
    $('top-brain-model').textContent = state.values.provider;
    $('home-model-name').textContent = state.values.provider.indexOf('Локально') === 0 ? 'Gemma 4 E4B' : state.values.provider;
    $('home-model-sub').textContent = 'Работает на этом ПК · ' + state.values.device;

    $('home-btn-local').classList.toggle('is-active', state.values.provider.indexOf('Локально') === 0);
    $('home-btn-api').classList.toggle('is-active', state.values.provider.indexOf('Локально') !== 0);

    $('sum-device').textContent = state.values.device;
    $('sum-hear').textContent = state.values.listenMode;
    $('sum-mood').textContent = (MOODS[state.mood.dominant] && MOODS[state.mood.dominant][0]) || 'Спокойствие';
    $('sum-hotkey').textContent = state.values.keyToggle;

    $('home-listen-mount').replaceChildren(makeSelector(
      ['Выкл', 'В чате', '«Эй, Капри»', 'Живой разговор'],
      function () { return state.values.listenMode; },
      function (val) { state.values.listenMode = val; renderHome(); renderSettings(); }
    ));

    $('home-voice-mount').replaceChildren(makeSwitch(state.values.voiceOn, function (val) {
      state.values.voiceOn = val;
    }));

    $('home-watch-mount').replaceChildren(makeSelector(
      ['Никогда', 'Когда указывают', 'Всегда'],
      function () { return state.values.seeScreen; },
      function (val) { state.values.seeScreen = val; renderSettings(); }
    ));

    $('home-pccontrol-mount').replaceChildren(makeSwitch(state.values.pcControl, function (val) {
      state.values.pcControl = val;
      renderSettings();
    }));

    $('home-dvd-mount').replaceChildren(makeSwitch(state.values.dvdMode, function (val) {
      state.values.dvdMode = val;
    }));

    $('home-uyu-mount').replaceChildren(makeSwitch(state.values.uyuMode, function (val) {
      state.values.uyuMode = val;
    }));
  }

  /* ---- Настройки ---- */
  function renderSettingsSubnav() {
    var nav = $('settings-subnav');
    var pill = document.createElement('span');
    pill.className = 'settings-subnav__pill';
    pill.id = 'settings-sub-pill';
    pill.setAttribute('aria-hidden', 'true');

    var buttons = SETTINGS_CATALOG.map(function (cat) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'settings-subtab' + (cat.id === state.settingsCat ? ' is-active' : '');
      btn.textContent = cat.label;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(cat.id === state.settingsCat));
      btn.onclick = function () {
        state.settingsCat = cat.id;
        FX.sfx.select();
        renderSettings();
        FX.rise($('settings-list'));
      };
      return btn;
    });

    nav.replaceChildren.apply(nav, [pill].concat(buttons));
    requestAnimationFrame(moveSettingsSubPill);
  }

  function buildSettingsControl(item) {
    if (item.type === 'switch') {
      return makeSwitch(Boolean(state.values[item.id]), function (nextVal) {
        state.values[item.id] = nextVal;
        if (item.id === 'uiEffects') {
          state.motion = nextVal ? 'full' : 'reduced';
          syncMotionUI();
        }
        if (item.id === 'uiSfx') {
          state.sfx = nextVal;
          syncSfxUI();
        }
        renderSettings();
        renderHome();
      });
    }

    if (item.type === 'range') {
      return makeSlider({
        value: state.values[item.id],
        min: item.min,
        max: item.max,
        step: item.step,
        decimals: item.decimals || 0,
        disabled: Boolean(item.dependsOn && !state.values[item.dependsOn]),
        ariaLabel: item.label,
        onInput: function (v) { state.values[item.id] = v; }
      });
    }

    if (item.type === 'select') {
      return makeSelector(item.options, function () { return state.values[item.id]; }, function (val) {
        state.values[item.id] = val;
        renderHome();
      });
    }

    if (item.type === 'text') {
      var textInput = document.createElement('input');
      textInput.type = 'text';
      textInput.className = 'cp-input';
      textInput.placeholder = 'Введите имя';
      textInput.value = state.values[item.id] || '';
      textInput.oninput = function () { state.values[item.id] = textInput.value; };
      return textInput;
    }

    if (item.type === 'shortcut') {
      var keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = 'cp-btn is-cyan';
      keyBtn.style.width = '100%';
      keyBtn.textContent = state.values[item.id];
      keyBtn.onclick = function () {
        FX.sfx.click();
        keyBtn.textContent = 'Нажмите сочетание…';
        setTimeout(function () { keyBtn.textContent = state.values[item.id]; }, 1100);
      };
      return keyBtn;
    }

    if (item.type === 'micTest') {
      var micBox = document.createElement('div');
      micBox.style.display = 'flex';
      micBox.style.alignItems = 'center';
      micBox.style.gap = '10px';
      micBox.style.width = '100%';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cp-btn' + (state.micTestActive ? ' is-cyan' : '');
      btn.textContent = state.micTestActive ? 'Стоп' : 'Тест';

      var meter = document.createElement('div');
      meter.className = 'mic-live-meter';
      var bar = document.createElement('i');
      bar.id = 'mic-test-bar';
      meter.appendChild(bar);

      btn.onclick = function () {
        state.micTestActive = !state.micTestActive;
        FX.sfx.toggle(state.micTestActive);
        renderSettings();
      };
      micBox.append(btn, meter);
      return micBox;
    }

    return document.createElement('span');
  }

  function renderDownloadsPanel(container) {
    dlItems.forEach(function (item) {
      var card = document.createElement('div');
      card.className = 'dl-item' + (item.active ? ' is-active' : '');

      var head = document.createElement('div');
      head.className = 'dl-item__head';
      var title = document.createElement('b');
      title.textContent = item.name + ' · ' + item.size;
      var st = document.createElement('span');
      st.textContent = item.status;
      head.append(title, st);

      var bar = document.createElement('div');
      bar.className = 'dl-bar';
      var fill = document.createElement('div');
      fill.className = 'dl-bar__fill';
      fill.style.width = item.pct + '%';
      var pct = document.createElement('div');
      pct.className = 'dl-bar__pct';
      pct.textContent = item.pct + '%';
      bar.append(fill, pct);

      var feed = document.createElement('div');
      feed.className = 'dl-hex-feed';
      var meta = document.createElement('span');
      meta.textContent = item.meta;

      var actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'cp-btn is-cyan';
      actionBtn.textContent = item.pct < 100 ? 'Докачать (+15%)' : 'Проверить';
      actionBtn.onclick = function () {
        FX.sfx.click();
        if (item.pct < 100) {
          item.pct = Math.min(100, item.pct + 15);
          if (item.pct === 100) {
            item.active = false;
            item.status = 'Скачано';
            item.meta = 'Готово к работе';
          }
          renderSettings();
        } else {
          $('footer-status').textContent = 'Файл проверен: ' + item.name;
        }
      };

      feed.append(meta, actionBtn);
      card.append(head, bar, feed);
      container.appendChild(card);
    });
  }

  function renderSettings() {
    renderSettingsSubnav();
    var list = $('settings-list');
    list.replaceChildren();

    var cat = SETTINGS_CATALOG.find(function (c) { return c.id === state.settingsCat; }) || SETTINGS_CATALOG[0];
    cat.groups.forEach(function (group, gIdx) {
      var collapsed = Boolean(state.collapsedGroups[group.id]);
      if (gIdx > 0 || group.collapsible) {
        var bar = document.createElement('div');
        bar.className = 'cp-group-bar';
        var title = document.createElement('span');
        title.textContent = group.title;
        bar.appendChild(title);

        if (group.collapsible) {
          var tog = document.createElement('button');
          tog.type = 'button';
          tog.className = 'cp-group-toggle';
          tog.textContent = collapsed ? '+' : '−';
          tog.setAttribute('aria-expanded', String(!collapsed));
          tog.onclick = function () {
            state.collapsedGroups[group.id] = !collapsed;
            FX.sfx.click();
            renderSettings();
          };
          bar.appendChild(tog);
        }
        list.appendChild(bar);
      }
      if (collapsed) return;

      group.items.forEach(function (item) {
        if (item.type === 'downloads') {
          renderDownloadsPanel(list);
          return;
        }
        var row = document.createElement('div');
        row.className = 'cp-row';
        row.dataset.settingId = item.id;
        if (item.dependsOn && !state.values[item.dependsOn]) row.classList.add('is-disabled');

        var name = document.createElement('span');
        name.className = 'cp-row__name';
        name.textContent = item.label;

        var ctrl = document.createElement('div');
        ctrl.className = 'cp-row__ctrl';
        ctrl.appendChild(buildSettingsControl(item));
        row.append(name, ctrl);

        row.addEventListener('mouseenter', function () {
          FX.sfx.hover();
          if (item.hint) $('settings-hover-hint').textContent = item.hint;
          if (!FX.calm()) {
            row.classList.remove('cp-hit');
            void row.offsetWidth;
            row.classList.add('cp-hit');
          }
        });

        list.appendChild(row);
      });
    });
  }

  /* ---- Чат ---- */
  function renderChat() {
    var topicList = $('chat-topic-list');
    topicList.replaceChildren();
    var q = ($('chat-topic-search').value || '').trim().toLowerCase();

    chatTopics.filter(function (tp) {
      return !q || tp.title.toLowerCase().includes(q);
    }).forEach(function (tp) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chat-topic-row' + (tp.id === state.activeTopicId ? ' is-active' : '');
      var title = document.createElement('span');
      title.className = 'chat-topic-row__title';
      title.textContent = tp.title;
      btn.appendChild(title);
      btn.onclick = function () {
        state.activeTopicId = tp.id;
        FX.sfx.select();
        renderChat();
      };
      topicList.appendChild(btn);
    });

    var active = chatTopics.find(function (tp) { return tp.id === state.activeTopicId; }) || chatTopics[0];
    $('chat-active-title').textContent = active.title;
    $('chat-active-meta').textContent = state.effort + ' · ' + (state.webSearch ? 'Сеть вкл' : 'Оффлайн') + ' · Gemma 4 E4B';

    var stream = $('chat-stream');
    stream.replaceChildren();
    active.messages.forEach(function (msg) {
      var wrap = document.createElement('div');
      wrap.className = 'chat-msg ' + (msg.who === 'user' ? 'is-user' : 'is-capri');
      var who = document.createElement('span');
      who.className = 'chat-msg__who';
      who.textContent = msg.who === 'user' ? (state.values.userName || 'Вы') : 'Капри';
      var bubble = document.createElement('div');
      bubble.className = 'chat-msg__bubble';
      bubble.textContent = msg.text;
      wrap.append(who, bubble);
      stream.appendChild(wrap);
    });
    stream.scrollTop = stream.scrollHeight;
  }

  /* ---- Таймеры ---- */
  function renderDials() {
    var root = $('timer-dials');
    var cols = [
      ['hours', 'Часы', 100],
      ['minutes', 'Минуты', 60],
      ['seconds', 'Секунды', 60]
    ];
    root.replaceChildren.apply(root, cols.map(function (cfg, index) {
      var key = cfg[0];
      var title = cfg[1];
      var total = cfg[2];
      var col = document.createElement('div');
      col.className = 'timer-dial';
      col.tabIndex = 0;

      var fmt = function (delta) {
        return String((state.timerParts[key] + delta + total) % total).padStart(2, '0');
      };
      var change = function (delta) {
        state.timerParts[key] = (state.timerParts[key] + delta + total) % total;
        FX.sfx.tick();
        renderDials();
        if (root.children[index]) root.children[index].focus();
      };

      var label = document.createElement('small');
      label.textContent = title;

      var prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.textContent = fmt(-1);
      prevBtn.onclick = function () { change(-1); };

      var curBtn = document.createElement('button');
      curBtn.type = 'button';
      curBtn.className = 'selected';
      curBtn.textContent = fmt(0);
      curBtn.title = 'Нажмите или прокрутите';
      curBtn.onclick = function () { change(1); };

      var nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.textContent = fmt(1);
      nextBtn.onclick = function () { change(1); };

      col.append(label, prevBtn, curBtn, nextBtn);
      col.onwheel = function (e) {
        e.preventDefault();
        change(e.deltaY > 0 ? 1 : -1);
      };
      col.onkeydown = function (e) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          change(e.key === 'ArrowUp' ? -1 : 1);
        }
      };
      return col;
    }));
  }

  function renderReminders() {
    $('reminder-voice-mount').replaceChildren(makeSwitch(state.values.speakReminders, function (val) {
      state.values.speakReminders = val;
    }));

    $('reminder-type-mount').replaceChildren(makeSelector(
      ['Таймер', 'Напоминание'],
      function () { return state.reminderType === 'timer' ? 'Таймер' : 'Напоминание'; },
      function (val) {
        state.reminderType = val === 'Таймер' ? 'timer' : 'reminder';
        renderReminders();
      }
    ));

    var isTimer = state.reminderType === 'timer';
    $('timer-dials').hidden = !isTimer;
    $('timer-presets').hidden = !isTimer;
    $('reminder-at-field').hidden = isTimer;

    renderDials();

    $('timer-presets').replaceChildren.apply($('timer-presets'), [[1, '1:00'], [5, '5:00'], [10, '10:00'], [15, '15:00']].map(function (p) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = p[1];
      btn.onclick = function () {
        state.timerParts.hours = 0;
        state.timerParts.minutes = p[0];
        state.timerParts.seconds = 0;
        FX.sfx.select();
        renderDials();
      };
      return btn;
    }));

    var list = $('reminder-list');
    list.replaceChildren();
    if (!remindersList.length) {
      var empty = document.createElement('li');
      empty.className = 'is-empty';
      empty.textContent = 'Активных таймеров нет.';
      list.appendChild(empty);
      return;
    }

    remindersList.forEach(function (r) {
      var li = document.createElement('li');
      var timeEl = document.createElement('time');
      timeEl.textContent = new Date(r.at).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
      var textEl = document.createElement('span');
      textEl.textContent = r.text;

      var snoozeBtn = document.createElement('button');
      snoozeBtn.type = 'button';
      snoozeBtn.className = 'cp-ghost-act';
      snoozeBtn.textContent = '+10 мин';
      snoozeBtn.onclick = function () {
        r.at += 600000;
        FX.sfx.select();
        renderReminders();
      };

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'cp-ghost-act is-danger';
      delBtn.textContent = '✕';
      delBtn.title = 'Удалить';
      delBtn.onclick = function () {
        remindersList = remindersList.filter(function (x) { return x.id !== r.id; });
        FX.sfx.click();
        renderReminders();
      };

      li.append(timeEl, textEl, snoozeBtn, delBtn);
      list.appendChild(li);
    });
  }

  /* ---- Память и Настроение ---- */
  function normalizeMix(mix) {
    var sum = mix.reduce(function (acc, m) { return acc + m.weight; }, 0) || 1;
    return mix
      .map(function (m) { return { kind: m.kind, weight: m.weight / sum }; })
      .sort(function (a, b) { return b.weight - a.weight; });
  }

  function renderMood() {
    var mState = state.mood;
    $('mood-name').textContent = (MOODS[mState.dominant] && MOODS[mState.dominant][0]) || 'Спокойствие';
    $('mood-motion').setAttribute('aria-pressed', String(state.moodMotion));
    $('mood-motion').classList.toggle('is-on', state.moodMotion);
    $('mood-test-status').textContent = mState.preview
      ? 'Задано вручную · влияет на ответы'
      : 'Автоматически · стиль ' + Math.round(mState.styleWeight * 100) + '% · диалог и события';
    $('mood-test-auto').disabled = !mState.preview;

    $('mood-legend').replaceChildren.apply($('mood-legend'), mState.mix.filter(function (p) { return p.weight > 0.025; }).slice(0, 5).map(function (part) {
      var info = MOODS[part.kind] || MOODS.calm;
      var chip = document.createElement('span');
      chip.className = 'mood-chip';
      chip.textContent = info[0] + ' ' + Math.round(part.weight * 100) + '%';
      chip.style.setProperty('--mood-color', 'rgb(' + info[1].join(',') + ')');
      return chip;
    }));

    $('mood-test-buttons').replaceChildren.apply($('mood-test-buttons'), Object.keys(MOODS).map(function (kind) {
      var info = MOODS[kind];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = info[0];
      btn.style.setProperty('--mood-color', 'rgb(' + info[1].join(',') + ')');
      var active = Boolean(mState.preview && mState.mix.some(function (p) { return p.kind === kind; }));
      btn.setAttribute('aria-pressed', String(active));
      btn.onclick = function () {
        var blend = $('mood-test-blend').checked;
        if (!blend || !mState.preview) {
          mState.mix = [{ kind: kind, weight: 1 }];
        } else {
          var found = mState.mix.find(function (p) { return p.kind === kind; });
          if (found) found.weight += 0.35;
          else mState.mix.push({ kind: kind, weight: 0.45 });
          mState.mix = normalizeMix(mState.mix);
        }
        mState.preview = true;
        mState.dominant = mState.mix[0].kind;
        FX.sfx.select();
        renderMood();
        renderHome();
      };
      return btn;
    }));

    if (!moodView && $('mood-organism')) {
      moodView = new MoodView($('mood-organism'));
    }
    if (moodView) {
      moodView.motion = state.moodMotion && !FX.calm();
      moodView.update(mState);
      moodView.setActive(state.scene === 'mainframe' && state.tab === 'memory');
    }
  }

  function syncNoteSubjectUI() {
    document.querySelectorAll('#note-subj-tabs [data-note-subj]').forEach(function (btn) {
      var on = btn.dataset.noteSubj === state.noteSubject;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });
  }

  function renderNotes() {
    syncNoteSubjectUI();
    var box = $('notes-list');
    box.replaceChildren();
    if (!notesList.length) {
      var hint = document.createElement('p');
      hint.className = 'cp-section-hint';
      hint.textContent = 'Заметок пока нет.';
      box.appendChild(hint);
      return;
    }

    notesList.forEach(function (note) {
      var card = document.createElement('article');
      card.className = 'journal-item';

      var head = document.createElement('div');
      head.className = 'journal-item__head';
      head.innerHTML = '<span>' + (note.subject === 'capri' ? 'О Капри' : 'О пользователе') + '</span><span>' + (note.source === 'manual' ? 'Вручную' : 'Из диалога') + ' · ' + note.date + '</span>';

      var p = document.createElement('p');
      p.textContent = note.text;

      var acts = document.createElement('div');
      acts.className = 'journal-item__actions';

      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'cp-ghost-act';
      editBtn.textContent = 'Изменить';
      editBtn.onclick = function () {
        state.editingNoteId = note.id;
        state.noteSubject = note.subject;
        syncNoteSubjectUI();
        $('note-text').value = note.text;
        $('note-cancel').hidden = false;
        $('note-text').focus();
      };

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'cp-ghost-act is-danger';
      delBtn.textContent = 'Удалить';
      delBtn.onclick = function () {
        notesList = notesList.filter(function (n) { return n.id !== note.id; });
        FX.sfx.click();
        renderNotes();
      };

      acts.append(editBtn, delBtn);
      card.append(head, p, acts);
      box.appendChild(card);
    });
  }

  /* ---- Роль ---- */
  function renderRole() {
    $('role-style-mount').replaceChildren(makeSelector(
      ['Нейтральный', 'Романтический', 'Деловой', 'Безумный'],
      function () { return state.values.dialogStyle; },
      function (val) { state.values.dialogStyle = val; }
    ));

    $('role-personality-mount').replaceChildren(makeSelector(
      ['Капри', 'Спокойная', 'Остроумная', 'Заботливая', 'Свой характер'],
      function () { return state.values.personality; },
      function (val) { state.values.personality = val; }
    ));

    $('role-text').value = roleState.role;
    $('character-text').value = roleState.character;
  }

  /* ---- Сцена 2: Оригинальные оверлеи Capri ---- */
  function renderRadio() {
    var track = RADIO_TRACKS[state.radioTrackIdx];
    $('radio-station').textContent = track.station;
    $('radio-title').textContent = track.title;
    $('radio-artist').textContent = track.artist;
    $('radio-dur').textContent = formatClock(track.dur);
    $('radio-pos').textContent = formatClock(Math.round((state.radioProgress / 100) * track.dur));
    $('radio-track').firstElementChild.style.width = state.radioProgress + '%';
    $('radio-play').textContent = state.radioPlaying ? '⏸' : '▶';
  }

  function renderRadioVolume() {
    $('radio-vol-mount').replaceChildren(makeSlider({
      value: state.radioVolume,
      min: 0,
      max: 100,
      step: 1,
      compact: true,
      ariaLabel: 'Громкость плеера',
      format: function (v) { return Math.round(v) + '%'; },
      onInput: function (v) { state.radioVolume = v; }
    }));
  }

  function formatClock(sec) {
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function renderRadioWave() {
    var canvas = $('radio-wave');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    var bars = 46;
    var gap = w / bars;
    var t = performance.now() * 0.005;
    for (var i = 0; i < bars; i++) {
      var amp = state.radioPlaying
        ? (0.25 + 0.65 * Math.abs(Math.sin(t + i * 0.38) * Math.cos(t * 0.6 - i * 0.19)))
        : (0.1 + 0.08 * Math.sin(i * 0.7));
      var bh = Math.max(4, amp * (h - 8));
      ctx.fillStyle = i % 3 === 0 ? '#5ef2ff' : '#f2554e';
      ctx.fillRect(i * gap + 1, h - bh - 3, Math.max(2, gap - 3), bh);
    }
  }

  /* Оригинальное секторное SVG-колесо */
  function buildOrigWheel() {
    var ns = 'http://www.w3.org/2000/svg';
    var ticksGroup = $('orig-wheel-ticks');
    var sectorsGroup = $('orig-wheel-sectors');
    var data = WHEEL_DATA[state.wheelMode];

    $('w-count').textContent = data.count;
    $('w-hint').textContent = data.hint;
    $('w-hint2').textContent = data.hint2;

    ticksGroup.replaceChildren();
    for (var t = 0; t < 36; t++) {
      var ang = (t * 10) * Math.PI / 180;
      var r1 = t % 3 === 0 ? 184 : 189;
      var r2 = 194;
      var line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', (220 + Math.cos(ang) * r1).toFixed(1));
      line.setAttribute('y1', (220 + Math.sin(ang) * r1).toFixed(1));
      line.setAttribute('x2', (220 + Math.cos(ang) * r2).toFixed(1));
      line.setAttribute('y2', (220 + Math.sin(ang) * r2).toFixed(1));
      ticksGroup.appendChild(line);
    }

    sectorsGroup.replaceChildren();
    var total = data.sectors.length;
    var step = (Math.PI * 2) / total;
    var gap = 0.045;
    var rIn = 74;
    var rOut = 180;

    data.sectors.forEach(function (sec, idx) {
      var a0 = -Math.PI / 2 + idx * step + gap;
      var a1 = -Math.PI / 2 + (idx + 1) * step - gap;
      var amid = (a0 + a1) / 2;

      var x1 = 220 + Math.cos(a0) * rOut;
      var y1 = 220 + Math.sin(a0) * rOut;
      var x2 = 220 + Math.cos(a1) * rOut;
      var y2 = 220 + Math.sin(a1) * rOut;
      var x3 = 220 + Math.cos(a1) * rIn;
      var y3 = 220 + Math.sin(a1) * rIn;
      var x4 = 220 + Math.cos(a0) * rIn;
      var y4 = 220 + Math.sin(a0) * rIn;

      var d = [
        'M', x1.toFixed(1), y1.toFixed(1),
        'A', rOut, rOut, 0, 0, 1, x2.toFixed(1), y2.toFixed(1),
        'L', x3.toFixed(1), y3.toFixed(1),
        'A', rIn, rIn, 0, 0, 0, x4.toFixed(1), y4.toFixed(1),
        'Z'
      ].join(' ');

      var g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'w-sector' + (state.wheelHotIdx === idx ? ' is-hot' : ''));
      g.style.setProperty('--px', (Math.cos(amid) * 6).toFixed(1) + 'px');
      g.style.setProperty('--py', (Math.sin(amid) * 6).toFixed(1) + 'px');

      var path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);

      var tx = 220 + Math.cos(amid) * 128;
      var ty = 220 + Math.sin(amid) * 128;

      var label = document.createElementNS(ns, 'text');
      label.setAttribute('x', tx.toFixed(1));
      label.setAttribute('y', (ty - 7).toFixed(1));
      label.textContent = sec.title;

      var sub = document.createElementNS(ns, 'text');
      sub.setAttribute('class', 'w-sub');
      sub.setAttribute('x', tx.toFixed(1));
      sub.setAttribute('y', (ty + 11).toFixed(1));
      sub.textContent = sec.sub;

      g.append(path, label, sub);

      g.addEventListener('mouseenter', function () {
        state.wheelHotIdx = idx;
        FX.sfx.hover();
        Array.prototype.forEach.call(sectorsGroup.children, function (el, i) {
          el.classList.toggle('is-hot', i === idx);
        });
        $('w-hint').textContent = sec.title + ' · ' + sec.sub;
      });
      g.addEventListener('click', function () {
        FX.sfx.select();
        $('w-help').textContent = 'Выбрано: ' + sec.title + ' (' + sec.sub + ')';
      });

      sectorsGroup.appendChild(g);
    });

    $('w-page-dots').replaceChildren.apply($('w-page-dots'), ['files', 'actions'].map(function (m) {
      var dot = document.createElement('span');
      dot.className = 'w-page-dot' + (state.wheelMode === m ? ' on' : '');
      return dot;
    }));
  }

  /* Оригинальный Проводник Capri */
  function renderExplorer() {
    var folder = EXP_FOLDERS[state.expFolder] || EXP_FOLDERS.project;
    $('exp-path').value = folder.path;

    document.querySelectorAll('#exp-sidebar button').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.folder === state.expFolder);
    });

    var q = ($('exp-search').value || '').trim().toLowerCase();
    var filtered = folder.files.filter(function (f) {
      return !q || f.name.toLowerCase().includes(q) || f.type.toLowerCase().includes(q);
    });

    var tbody = $('exp-tbody');
    tbody.replaceChildren();
    filtered.forEach(function (file) {
      var tr = document.createElement('tr');
      if (state.expSelected === file.name) tr.className = 'is-selected';
      tr.innerHTML = '<td>' + file.name + '</td><td>' + file.type + '</td><td>' + file.size + '</td>';
      tr.onclick = function () {
        state.expSelected = file.name;
        FX.sfx.click();
        renderExplorer();
      };
      tbody.appendChild(tr);
    });

    $('exp-status').textContent = 'Выбрано: ' + (state.expSelected || '—') + ' · Элементов: ' + filtered.length;
  }

  /* ---- Модалки ---- */
  function renderApiProviderSelector() {
    var mount = $('api-provider-mount');
    if (!mount) return;
    mount.replaceChildren(makeSelector(
      ['Локальная модель (Gemma 4 E4B)', 'Google Gemini', 'Groq', 'Свой OpenAI-совместимый сервер'],
      function () { return state.apiProvider; },
      function (val) { state.apiProvider = val; }
    ));
  }

  function openApiModal() {
    renderApiProviderSelector();
    $('api-modal').hidden = false;
    $('api-modal-status').textContent = '';
    FX.sfx.open();
  }

  function closeApiModal() {
    if ($('api-modal').hidden) return;
    $('api-modal').hidden = true;
    FX.sfx.close();
  }

  function openSearch() {
    $('search-modal').hidden = false;
    $('search-input').value = '';
    renderSearchResults('');
    $('search-input').focus();
    FX.sfx.open();
  }

  function closeSearch() {
    if ($('search-modal').hidden) return;
    $('search-modal').hidden = true;
    FX.sfx.close();
  }

  function renderSearchResults(query) {
    var q = query.trim().toLowerCase();
    var box = $('search-results');
    box.replaceChildren();
    var matches = [];
    SETTINGS_CATALOG.forEach(function (cat) {
      cat.groups.forEach(function (g) {
        g.items.forEach(function (item) {
          if (!q || item.label.toLowerCase().includes(q) || (item.hint && item.hint.toLowerCase().includes(q))) {
            matches.push({ cat: cat, item: item });
          }
        });
      });
    });

    if (!matches.length) {
      var empty = document.createElement('div');
      empty.style.padding = '8px';
      empty.style.color = 'var(--cp-muted)';
      empty.textContent = 'Ничего не найдено';
      box.appendChild(empty);
      return;
    }

    matches.slice(0, 12).forEach(function (m) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-res-btn';
      btn.innerHTML = '<span>' + m.item.label + '</span><small>' + m.cat.label + '</small>';
      btn.onclick = function () {
        closeSearch();
        state.settingsCat = m.cat.id;
        setTab('settings');
        renderSettings();
        setTimeout(function () {
          var targetRow = document.querySelector('.cp-row[data-setting-id="' + m.item.id + '"]');
          if (targetRow) {
            targetRow.scrollIntoView({ block: 'center' });
            targetRow.classList.add('is-search-hit');
            setTimeout(function () { targetRow.classList.remove('is-search-hit'); }, 1500);
          }
        }, 140);
      };
      box.appendChild(btn);
    });
  }

  function syncMotionUI() {
    var isFull = state.motion === 'full';
    FX.setMotion(state.motion, $('cp-window'));
    var btn = $('fx-motion');
    btn.textContent = 'Эффекты: ' + (isFull ? 'Полные' : 'Минимум');
    btn.classList.toggle('is-on', isFull);
    btn.setAttribute('aria-pressed', String(isFull));
    if (moodView) {
      moodView.motion = state.moodMotion && isFull;
      moodView.setActive(state.scene === 'mainframe' && state.tab === 'memory');
    }
  }

  function syncSfxUI() {
    FX.setSfx(state.sfx);
    var btn = $('fx-sfx');
    btn.textContent = 'Звук: ' + (state.sfx ? 'Вкл' : 'Выкл');
    btn.classList.toggle('is-on', state.sfx);
    btn.setAttribute('aria-pressed', String(state.sfx));
  }

  /* ---- Привязка событий ---- */
  function bindEvents() {
    document.querySelectorAll('[data-scene]').forEach(function (btn) {
      btn.onclick = function () { setScene(btn.dataset.scene); };
    });

    $('fx-winsize').onclick = function () {
      state.wideWindow = !state.wideWindow;
      $('cp-window-wrap').classList.toggle('is-wide', state.wideWindow);
      $('fx-winsize').textContent = state.wideWindow ? 'Окно: 1240×820' : 'Окно: 980×820';
      $('fx-winsize').classList.toggle('is-on', !state.wideWindow);
      FX.sfx.tab();
      setTimeout(function () {
        moveMainTabPill();
        moveSettingsSubPill();
      }, 240);
    };

    $('fx-boot').onclick = function () {
      if (state.scene !== 'mainframe') setScene('mainframe');
      FX.boot($('cp-window'), document.querySelector('.cp-page[data-page="' + state.tab + '"]'));
    };

    $('fx-glitch').onclick = function () {
      if (state.scene !== 'mainframe') setScene('mainframe');
      FX.burst($('cp-window'), 1.2);
    };

    $('fx-motion').onclick = function () {
      state.motion = state.motion === 'full' ? 'reduced' : 'full';
      state.values.uiEffects = state.motion === 'full';
      syncMotionUI();
      if (state.tab === 'settings') renderSettings();
    };

    $('fx-sfx').onclick = function () {
      state.sfx = !state.sfx;
      state.values.uiSfx = state.sfx;
      syncSfxUI();
      if (state.tab === 'settings') renderSettings();
    };

    document.querySelectorAll('#main-tabs .cp-tab').forEach(function (btn) {
      btn.onclick = function () { setTab(btn.dataset.tab); };
    });
    $('nav-prev').onclick = function () { stepTab(-1); };
    $('nav-next').onclick = function () { stepTab(1); };

    // Главная
    $('home-btn-local').onclick = function () {
      state.values.provider = 'Локально (Gemma 4 E4B)';
      FX.sfx.select();
      renderHome();
    };
    $('home-btn-api').onclick = openApiModal;
    $('home-mic-test').onclick = function () {
      state.micTestActive = !state.micTestActive;
      $('home-mic-test').textContent = state.micTestActive ? 'Остановить тест' : 'Тест микрофона';
      $('home-mic-test').classList.toggle('is-cyan', state.micTestActive);
      FX.sfx.toggle(state.micTestActive);
    };
    $('home-open-chat').onclick = function () { setTab('chat'); };
    $('home-quick-actions').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-quick]');
      if (!btn) return;
      FX.sfx.click();
      if (btn.dataset.quick === 'desktop') return setScene('desktop');
      if (btn.dataset.quick === 'talk') return setTab('chat');
      if (btn.dataset.quick === 'hide') {
        var hidden = btn.textContent === 'Показать Капри';
        btn.textContent = hidden ? 'Скрыть Капри' : 'Показать Капри';
        $('footer-status').textContent = hidden ? 'Капри показана на экране' : 'Капри скрыта с экрана';
      } else {
        $('footer-status').textContent = 'Капри перемещена в центр экрана';
      }
    });

    // Шапка и футер
    $('open-search').onclick = openSearch;
    $('open-browser-demo').onclick = function () {
      FX.sfx.click();
      $('footer-status').textContent = 'Браузер Capri открывается отдельным окном в этом же стиле.';
    };
    $('open-explorer-demo').onclick = function () { setScene('desktop'); };
    $('window-close-demo').onclick = function () {
      var win = $('cp-window');
      FX.sfx.close();
      if (FX.calm()) return;
      win.classList.add('cp-closing');
      setTimeout(function () {
        win.classList.remove('cp-closing');
        FX.boot(win, document.querySelector('.cp-page[data-page="' + state.tab + '"]'));
      }, 420);
    };

    $('hint-downloads').onclick = function () {
      state.settingsCat = 'downloads';
      setTab('settings');
      renderSettings();
    };
    $('hint-api').onclick = openApiModal;
    $('hint-desktop').onclick = function () { setScene('desktop'); };
    $('hint-close').onclick = function () { $('window-close-demo').click(); };

    // Настройки
    $('side-btn-api').onclick = openApiModal;
    $('side-btn-dl').onclick = function () { $('hint-downloads').click(); };
    $('side-btn-overlay').onclick = function () { setScene('desktop'); };
    $('settings-defaults').onclick = function () {
      state.values = JSON.parse(JSON.stringify(DEFAULT_VALUES));
      FX.sfx.toggle(true);
      renderSettings();
      renderHome();
      $('footer-status').textContent = 'Настройки сброшены к значениям по умолчанию.';
    };

    // Чат
    $('chat-topic-search').oninput = renderChat;
    $('chat-new-btn').onclick = function () {
      var id = 't' + (chatTopics.length + 1);
      chatTopics.unshift({
        id: id,
        title: 'Новый диалог #' + (chatTopics.length + 1),
        messages: [{ who: 'capri', text: 'Новый диалог создан. Чем помочь?' }]
      });
      state.activeTopicId = id;
      FX.sfx.select();
      renderChat();
    };
    document.querySelectorAll('[data-chatmode]').forEach(function (btn) {
      btn.onclick = function () {
        state.chatMode = btn.dataset.chatmode;
        document.querySelectorAll('[data-chatmode]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        var isCode = state.chatMode === 'code';
        $('chat-stream').hidden = isCode;
        $('chat-code-pane').hidden = !isCode;
        FX.sfx.click();
      };
    });
    $('code-sample-run').onclick = function () {
      FX.sfx.select();
      $('footer-status').textContent = 'Проверка кода выполнена.';
    };
    $('chat-web').onclick = function () {
      state.webSearch = !state.webSearch;
      $('chat-web').classList.toggle('is-on', state.webSearch);
      $('chat-web').textContent = state.webSearch ? 'Сеть: Вкл' : 'Сеть: Выкл';
      $('chat-web').setAttribute('aria-pressed', String(state.webSearch));
      FX.sfx.toggle(state.webSearch);
      renderChat();
    };
    $('chat-effort-btn').onclick = function () {
      var pop = $('chat-effort-popover');
      pop.hidden = !pop.hidden;
      $('chat-effort-btn').setAttribute('aria-expanded', String(!pop.hidden));
      FX.sfx.click();
    };
    $('effort-segments').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-effort]');
      if (!btn) return;
      state.effort = btn.dataset.effort;
      $('chat-effort-val').textContent = state.effort;
      document.querySelectorAll('#effort-segments button').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      $('chat-effort-popover').hidden = true;
      $('chat-effort-btn').setAttribute('aria-expanded', 'false');
      FX.sfx.select();
      renderChat();
    });
    $('chat-dictate').onclick = function () {
      $('chat-input').value = 'Поставь таймер на 5 минут.';
      FX.sfx.select();
      $('chat-input').focus();
    };
    $('chat-form').onsubmit = function (e) {
      e.preventDefault();
      var txt = $('chat-input').value.trim();
      if (!txt) return;
      var active = chatTopics.find(function (tp) { return tp.id === state.activeTopicId; });
      active.messages.push({ who: 'user', text: txt });
      $('chat-input').value = '';
      FX.sfx.click();
      renderChat();

      setTimeout(function () {
        active.messages.push({ who: 'capri', text: 'Принято: «' + txt + '». Выполняю.' });
        FX.sfx.select();
        renderChat();
      }, 320);
    };
    $('chat-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('chat-form').requestSubmit();
      }
    });

    // Таймеры
    $('reminder-start').onclick = function () {
      var isTimer = state.reminderType === 'timer';
      var dur = (state.timerParts.hours * 3600 + state.timerParts.minutes * 60 + state.timerParts.seconds) * 1000;
      var at = isTimer ? Date.now() + dur : new Date($('reminder-at').value).getTime();
      if (!Number.isFinite(at) || at <= Date.now() || (isTimer && dur <= 0)) {
        $('footer-status').textContent = 'Укажите время в будущем.';
        return;
      }
      var text = $('reminder-text').value.trim() || (isTimer ? 'Таймер завершён' : '');
      if (!text) {
        $('footer-status').textContent = 'Напишите, о чём напомнить.';
        return;
      }
      remindersList.unshift({ id: 'r' + Date.now(), at: at, text: text });
      $('reminder-text').value = '';
      $('footer-status').textContent = 'Напоминание создано.';
      FX.sfx.toggle(true);
      renderReminders();
    };

    // Память и настроение
    $('mood-motion').onclick = function () {
      state.moodMotion = !state.moodMotion;
      FX.sfx.toggle(state.moodMotion);
      renderMood();
    };
    $('mood-test-auto').onclick = function () {
      state.mood = { dominant: 'calm', preview: false, styleWeight: 0.25, mix: [{ kind: 'calm', weight: 1 }] };
      FX.sfx.click();
      renderMood();
      renderHome();
    };
    $('note-cancel').onclick = function () {
      state.editingNoteId = '';
      $('note-text').value = '';
      $('note-cancel').hidden = true;
    };
    $('note-subj-tabs').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-note-subj]');
      if (!btn) return;
      state.noteSubject = btn.dataset.noteSubj;
      syncNoteSubjectUI();
      FX.sfx.select();
    });
    $('note-save').onclick = function () {
      var text = $('note-text').value.trim();
      if (!text) return;
      var subj = state.noteSubject;
      if (state.editingNoteId) {
        notesList.forEach(function (n) {
          if (n.id === state.editingNoteId) {
            n.subject = subj;
            n.text = text;
          }
        });
        state.editingNoteId = '';
        $('note-cancel').hidden = true;
      } else {
        notesList.unshift({ id: 'n' + Date.now(), subject: subj, source: 'manual', date: '26.11.2026', text: text });
      }
      $('note-text').value = '';
      FX.sfx.select();
      renderNotes();
    };

    // Роль
    $('role-save').onclick = function () {
      roleState.role = $('role-text').value;
      roleState.character = $('character-text').value;
      $('role-status').textContent = 'Сохранено: следующий ответ уже учитывает изменения.';
      FX.sfx.toggle(true);
    };
    $('role-reset').onclick = function () {
      roleState.role = DEFAULT_ROLE_TEXT;
      roleState.character = DEFAULT_CHARACTER_TEXT;
      $('role-status').textContent = 'Возвращены стандартные роль и характер.';
      FX.sfx.click();
      renderRole();
    };

    // Модалка API и Поиск
    $('api-modal-scrim').onclick = closeApiModal;
    $('api-cancel-btn').onclick = closeApiModal;
    $('api-key-toggle').onclick = function () {
      var inp = $('api-key-input');
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      $('api-key-toggle').textContent = show ? 'Скрыть' : 'Показать';
    };
    $('api-connect-btn').onclick = function () {
      state.values.provider = state.apiProvider;
      $('api-modal-status').textContent = 'Подключено: ' + state.values.provider;
      FX.sfx.toggle(true);
      renderHome();
    };
    $('search-close').onclick = closeSearch;
    $('search-input').oninput = function () { renderSearchResults($('search-input').value); };

    // Сцена 2: Панель Капри
    $('ov-state-btns').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-ov-state]');
      if (!btn) return;
      var kind = btn.dataset.ovState;
      $('capri-panel-demo').dataset.kind = kind;
      $('ov-state-btns').querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('is-cyan', b === btn);
      });
      if (kind === 'info') {
        $('ov-state').textContent = 'НА СВЯЗИ';
        $('ov-line').textContent = 'Сигнал ровный. Могу проверить окно, запустить таймер или открыть плеер.';
      } else if (kind === 'listen') {
        $('ov-state').textContent = 'СЛУШАЕТ';
        $('ov-line').textContent = 'Говори, я записываю и сразу переведу речь в команду.';
      } else {
        $('ov-state').textContent = 'ГОТОВО';
        $('ov-line').textContent = 'Проверка выполнена. Все изменения сохранены.';
      }
      FX.sfx.select();
    });

    $('ov-chat-form').onsubmit = function (e) {
      e.preventDefault();
      var txt = $('ov-chat-input').value.trim();
      if (!txt) return;
      $('ov-quote').textContent = '«' + txt + '»';
      $('ov-line').textContent = 'Приняла: «' + txt + '». Выполняю.';
      $('ov-ticker-verb').textContent = 'ОТВЕЧАЕТ';
      $('ov-ticker-target').textContent = txt;
      $('ov-chat-input').value = '';
      FX.sfx.click();
    };

    $('ov-web-btn').onclick = function () {
      var on = $('ov-web-btn').getAttribute('aria-pressed') !== 'true';
      $('ov-web-btn').setAttribute('aria-pressed', String(on));
      $('ov-web-btn').style.opacity = on ? '1' : '0.45';
      FX.sfx.toggle(on);
    };

    // Сцена 2: Мини-плеер
    $('radio-menu-toggle').onclick = function () {
      var menu = $('radio-menu');
      menu.hidden = !menu.hidden;
      $('radio-menu-toggle').setAttribute('aria-expanded', String(!menu.hidden));
      FX.sfx.click();
    };
    $('radio-menu-browser').onclick = function () { $('radio-menu').hidden = true; FX.sfx.select(); };
    $('radio-menu-source').onclick = function () { $('radio-menu').hidden = true; FX.sfx.select(); };
    $('radio-menu-close').onclick = function () {
      state.radioPlaying = false;
      $('radio-menu').hidden = true;
      renderRadio();
      FX.sfx.close();
    };
    $('radio-play').onclick = function () {
      state.radioPlaying = !state.radioPlaying;
      FX.sfx.toggle(state.radioPlaying);
      renderRadio();
    };
    $('radio-prev').onclick = function () {
      state.radioTrackIdx = (state.radioTrackIdx - 1 + RADIO_TRACKS.length) % RADIO_TRACKS.length;
      state.radioProgress = 12;
      FX.sfx.step(-1);
      renderRadio();
    };
    $('radio-next').onclick = function () {
      state.radioTrackIdx = (state.radioTrackIdx + 1) % RADIO_TRACKS.length;
      state.radioProgress = 8;
      FX.sfx.step(1);
      renderRadio();
    };
    $('radio-track').onclick = function (e) {
      var rect = $('radio-track').getBoundingClientRect();
      state.radioProgress = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
      FX.sfx.click();
      renderRadio();
    };

    // Сцена 2: Секторное колесо и Проводник
    $('w-mode-btn').onclick = function () {
      state.wheelMode = state.wheelMode === 'files' ? 'actions' : 'files';
      state.wheelHotIdx = -1;
      FX.sfx.tab();
      buildOrigWheel();
    };

    $('exp-sidebar').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-folder]');
      if (!btn) return;
      state.expFolder = btn.dataset.folder;
      state.expSelected = EXP_FOLDERS[state.expFolder].files[0].name;
      FX.sfx.select();
      renderExplorer();
    });
    $('exp-search').oninput = renderExplorer;
    $('exp-up').onclick = function () {
      state.expFolder = 'project';
      FX.sfx.click();
      renderExplorer();
    };

    // Глобальные горячие клавиши
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('search-modal').hidden) return closeSearch();
        if (!$('api-modal').hidden) return closeApiModal();
        if (state.scene === 'mainframe') $('window-close-demo').click();
        return;
      }
      if (e.key === 'F1') { e.preventDefault(); $('hint-downloads').click(); return; }
      if (e.key === 'F2') { e.preventDefault(); openApiModal(); return; }
      if (e.key === 'F3') { e.preventDefault(); setScene(state.scene === 'mainframe' ? 'desktop' : 'mainframe'); return; }

      if (e.target.closest('input, textarea, select')) return;
      if (e.key === '/' && state.scene === 'mainframe') { e.preventDefault(); openSearch(); return; }
      if (state.scene === 'mainframe') {
        if (e.key === 'q' || e.key === 'Q' || e.key === 'й' || e.key === 'Й' || e.key === '1' || e.key === 'ArrowLeft') {
          e.preventDefault();
          stepTab(-1);
        } else if (e.key === 'e' || e.key === 'E' || e.key === 'у' || e.key === 'У' || e.key === '3' || e.key === 'ArrowRight') {
          e.preventDefault();
          stepTab(1);
        }
      } else if (e.key === ' ') {
        e.preventDefault();
        $('radio-play').click();
      }
    });

    window.addEventListener('resize', function () {
      moveMainTabPill();
      moveSettingsSubPill();
    });
  }

  function startLoops() {
    setInterval(function () {
      if (state.micTestActive) {
        var val = (14 + Math.random() * 76).toFixed(0) + '%';
        var b1 = $('mic-test-bar');
        var b2 = $('home-mic-bar');
        if (b1) b1.style.width = val;
        if (b2) b2.style.width = val;
      }
      if (state.radioPlaying) {
        state.radioProgress = (state.radioProgress + 0.5) % 100;
        if (state.scene === 'desktop') renderRadio();
      }
    }, 1000);

    setInterval(function () {
      if (state.scene === 'desktop') renderRadioWave();
    }, 110);
  }

  function init() {
    renderHome();
    renderSettings();
    renderChat();
    renderReminders();
    renderMood();
    renderNotes();
    renderRole();
    renderApiProviderSelector();
    renderRadio();
    renderRadioVolume();
    renderRadioWave();
    buildOrigWheel();
    renderExplorer();
    bindEvents();
    startLoops();

    requestAnimationFrame(function () {
      moveMainTabPill();
      moveSettingsSubPill();
    });
    FX.scheduleBurst($('cp-window'));
    setTimeout(function () {
      FX.rise(document.querySelector('.cp-page[data-page="settings"]'));
    }, 160);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
