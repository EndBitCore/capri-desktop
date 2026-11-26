/* ==========================================================================
   Интерактивная логика макета Capri (без ES-модулей, file:// ready)
   ========================================================================== */
(function () {
  'use strict';

  var FX = window.CapriFX;
  var D = window.CapriData;
  var $ = function (id) { return document.getElementById(id); };

  var TAB_ORDER = ['home', 'chat', 'persona', 'timers', 'settings'];

  var ICONS = {
    all: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><path d="M4 6h16M4 12h16M4 18h16"/><rect x="7" y="4" width="3.5" height="4" fill="currentColor" stroke="none"/><rect x="13.5" y="10" width="3.5" height="4" fill="currentColor" stroke="none"/><rect x="8.5" y="16" width="3.5" height="4" fill="currentColor" stroke="none"/></svg>',
    brain: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="6.5" y="6.5" width="11" height="11"/><rect x="10" y="10" width="4" height="4" fill="currentColor" stroke="none"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/></svg>',
    voice: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="9" y="3.5" width="6" height="10.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg>',
    screen: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="4.5" width="18" height="12.5"/><path d="M8.5 20.5h7M12 17v3.5"/><polygon points="12 7.5 16 10.75 12 14 8 10.75"/></svg>',
    look: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><polygon points="12 3 14.6 9.4 21 12 14.6 14.6 12 21 9.4 14.6 3 12 9.4 9.4"/></svg>',
    ext: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5"/><path d="M12 21v-9m0 0 8-4.5M12 12 4 7.5"/></svg>',
    sys: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="5.5" width="18" height="13"/><path d="M6.5 9.5h2M11 9.5h2M15.5 9.5h2M7.5 14h9"/></svg>',
    chevLeft: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter"><path d="m15 5-7 7 7 7"/></svg>',
    chevRight: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter"><path d="m9 5 7 7-7 7"/></svg>',
    file: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter"><polygon points="12 3.5 14.8 9.2 21 10.1 16.5 14.5 17.6 20.7 12 17.7 6.4 20.7 7.5 14.5 3 10.1 9.2 9.2"/></svg>',
    starFilled: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><polygon points="12 3.5 14.8 9.2 21 10.1 16.5 14.5 17.6 20.7 12 17.7 6.4 20.7 7.5 14.5 3 10.1 9.2 9.2"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><polygon points="7 5 20 12 7 19"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="5" width="4.5" height="14"/><rect x="13.5" y="5" width="4.5" height="14"/></svg>'
  };

  var state = {
    scene: 'mainframe',
    winSize: 'default',
    tab: 'home',
    personaTab: 'mood',
    settingsGroup: 'brain',
    motion: 'full',
    sfx: true,
    capriHidden: false,
    mutedAll: false,
    chatMode: 'dialog',
    sidebarCollapsed: false,
    activeThreadId: 't1',
    effort: 'Medium',
    webSearch: true,
    activeCodeIdx: 0,
    noteSubject: 'user',
    editingNoteId: '',
    moodMotion: true,
    mood: { dominant: 'calm', preview: false, mix: [{ kind: 'calm', weight: 1 }] },
    reminderType: 'timer',
    timerParts: { hours: 0, minutes: 5, seconds: 0 },
    micTestOn: false,
    apiProvider: 'Gemini 2.5',
    values: JSON.parse(JSON.stringify(D.DEFAULT_VALUES)),
    threads: JSON.parse(JSON.stringify(D.CHAT_THREADS)),
    codeFiles: JSON.parse(JSON.stringify(D.CODE_FILES)),
    notes: JSON.parse(JSON.stringify(D.NOTES)),
    timers: JSON.parse(JSON.stringify(D.TIMERS)),
    skills: JSON.parse(JSON.stringify(D.SKILLS)),
    plugins: JSON.parse(JSON.stringify(D.PLUGINS)),
    roleText: D.DEFAULT_ROLE,
    charText: D.DEFAULT_CHARACTER,

    /* Оверлеи, Браузер, Проводник */
    ovState: 'info',
    radioPlaying: false,
    radioTrackIdx: 0,
    radioProgress: 42,
    radioVol: 78,
    browserTabs: JSON.parse(JSON.stringify(D.BROWSER_TABS)),
    browserActiveId: 'b1',
    browserTopOpen: true,
    browserSideOpen: true,
    browserMuted: false,
    browserBookmarked: false,
    expFolder: 'project',
    expSelected: new Set(['package.json']),
    expSortKey: 'name',
    expSortDesc: false,
    expShowHidden: false,
    expShowMap: true,
    wheelMode: 'files',
    wheelHot: -1,
    utilTab: 'textfix',
    textfixMode: 'fix',
    previewIdx: 0,
    cropRatio: 'free'
  };

  /* ---- Оригинальный MoodView (Bayer 4x4) ---- */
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
    canvas.onpointermove = function (e) {
      var r = canvas.getBoundingClientRect();
      self.pointer = { x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 };
    };
    canvas.onpointerleave = function () { self.pointer = { x: 0, y: 0 }; };
  }

  MoodView.prototype.update = function (moodState) {
    var next = {};
    (moodState.mix || [{ kind: 'calm', weight: 1 }]).forEach(function (m) {
      if (D.MOODS[m.kind]) next[m.kind] = m.weight;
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

  MoodView.prototype.tick = function () {
    if (!this.active || !this.motion || FX.calm()) return;
    var self = this;
    this.raf = requestAnimationFrame(function (now) {
      if (now - self.last >= 1000 / 12) {
        var dt = Math.min(0.15, (now - (self.last || now)) / 1000);
        self.last = now;
        self.phase += dt;
        Object.keys(D.MOODS).forEach(function (k) {
          self.current[k] = (self.current[k] || 0) + ((self.target[k] || 0) - (self.current[k] || 0)) * 0.09;
        });
        self.draw();
      }
      self.tick();
    });
  };

  MoodView.prototype.draw = function () {
    var w = this.canvas.width;
    var h = this.canvas.height;
    var img = this.ctx.createImageData(w, h);
    var pxData = img.data;
    var keys = Object.keys(D.MOODS);
    var mix = Object.keys(this.current).filter(function (k) { return this.current[k] > 0.002; }, this).map(function (k) {
      var idx = keys.indexOf(k);
      return {
        weight: this.current[k],
        color: D.MOODS[k][1],
        cx: Math.sin(this.phase * 0.43 + idx * 2.3) * 0.35,
        cy: Math.cos(this.phase * 0.39 + idx * 1.7) * 0.22
      };
    }, this);

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var px = (x / w - 0.5) * 2.7 - this.pointer.x * 0.1;
        var py = (y / h - 0.5) * 2.1 - this.pointer.y * 0.1;
        var field = 0, mass = 0, r = 0, g = 0, b = 0;
        for (var i = 0; i < mix.length; i++) {
          var m = mix[i];
          var dx = px - m.cx, dy = py - m.cy;
          var body = Math.exp(-(dx * dx * 2.8 + dy * dy * 2.1));
          var ripple = 0.82 + Math.sin(px * 8 + this.phase * 0.8 + Math.sin(py * 7 - this.phase * 0.6)) * 0.16;
          var val = body * ripple * m.weight;
          r += m.color[0] * val; g += m.color[1] * val; b += m.color[2] * val;
          mass += val; field += val * 2.9;
        }
        var dither = D.BAYER[(y % 4) * 4 + (x % 4)] / 16;
        var ink = Math.max(0, Math.min(1, (field - 0.19) * 2.2));
        var lit = ink > dither * 0.8;
        var br = 0.58 + Math.min(1, field) * 0.42;
        var off = (y * w + x) * 4;
        pxData[off] = lit ? Math.round(r / Math.max(0.001, mass) * br / 16) * 16 : 10;
        pxData[off + 1] = lit ? Math.round(g / Math.max(0.001, mass) * br / 16) * 16 : 6;
        pxData[off + 2] = lit ? Math.round(b / Math.max(0.001, mass) * br / 16) * 16 : 16;
        pxData[off + 3] = 255;
      }
    }
    this.ctx.putImageData(img, 0, 0);
  };

  var moodView = null;

  /* ---- Безрамные контролы Капри ---- */
  function makeSwitch(isOn, onChange) {
    var box = document.createElement('div');
    box.className = 'c-switch';

    var bOff = document.createElement('button');
    bOff.type = 'button';
    bOff.textContent = 'ВЫКЛ';
    bOff.className = !isOn ? 'is-off-active' : '';

    var bOn = document.createElement('button');
    bOn.type = 'button';
    bOn.textContent = 'ВКЛ';
    bOn.className = isOn ? 'is-on-active' : '';

    function setVal(next) {
      if (isOn === next) return;
      isOn = next;
      bOff.className = !isOn ? 'is-off-active' : '';
      bOn.className = isOn ? 'is-on-active' : '';
      FX.sfx.toggle(isOn);
      if (!FX.calm()) {
        box.classList.remove('is-snapping');
        void box.offsetWidth;
        box.classList.add('is-snapping');
      }
      onChange(isOn);
    }

    bOff.onclick = function () { setVal(false); };
    bOn.onclick = function () { setVal(true); };
    box.append(bOff, bOn);
    return box;
  }

  function makeStepper(options, getVal, onChange) {
    var box = document.createElement('div');
    box.className = 'c-stepper';
    var idx = Math.max(0, options.indexOf(getVal()));

    var arrL = document.createElement('button');
    arrL.type = 'button';
    arrL.className = 'c-stepper__arr';
    arrL.innerHTML = ICONS.chevLeft;
    arrL.setAttribute('aria-label', 'Предыдущее значение');

    var valEl = document.createElement('span');
    valEl.className = 'c-stepper__val';
    valEl.textContent = options[idx];

    var arrR = document.createElement('button');
    arrR.type = 'button';
    arrR.className = 'c-stepper__arr';
    arrR.innerHTML = ICONS.chevRight;
    arrR.setAttribute('aria-label', 'Следующее значение');

    var pips = document.createElement('div');
    pips.className = 'c-stepper__pips';
    options.forEach(function (_, i) {
      var pip = document.createElement('i');
      if (i === idx) pip.className = 'is-on';
      pips.appendChild(pip);
    });

    function step(dir) {
      idx = (idx + dir + options.length) % options.length;
      valEl.textContent = options[idx];
      Array.prototype.forEach.call(pips.children, function (p, i) {
        p.className = i === idx ? 'is-on' : '';
      });
      box.style.setProperty('--sdir', String(dir));
      box.classList.remove('is-stepping');
      void box.offsetWidth;
      box.classList.add('is-stepping');
      FX.sfx.step(dir);
      onChange(options[idx]);
    }

    arrL.onclick = function () { step(-1); };
    arrR.onclick = function () { step(1); };
    box.append(arrL, valEl, arrR, pips);
    return box;
  }

  function makeSlider(opts) {
    var wrap = document.createElement('div');
    wrap.className = 'c-slider' + (opts.compact ? ' is-compact' : '');

    if (opts.liveMeter) {
      var live = document.createElement('span');
      live.className = 'c-slider__live';
      live.style.setProperty('--live', '34%');
      wrap.appendChild(live);
    }

    var fill = document.createElement('span');
    fill.className = 'c-slider__fill';
    var out = document.createElement('output');

    var input = document.createElement('input');
    input.type = 'range';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    input.value = String(opts.value);
    if (opts.disabled) input.disabled = true;
    if (opts.ariaLabel) input.setAttribute('aria-label', opts.ariaLabel);

    function sync(val) {
      var span = opts.max - opts.min || 1;
      var pct = Math.max(0, Math.min(1, (val - opts.min) / span));
      wrap.style.setProperty('--pct', pct.toFixed(4));
      var txt = Number(val).toFixed(opts.decimals || 0);
      out.textContent = (opts.unit || '') ? txt + opts.unit : txt;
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

    wrap.append(fill, out, input);
    return wrap;
  }

  function makeKeybindRecorder(current, onSave) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'c-keybind';
    btn.textContent = current;
    var recording = false;

    btn.onclick = function () {
      recording = true;
      btn.classList.add('is-recording');
      btn.textContent = 'НАЖМИТЕ КЛАВИШИ…';
      FX.sfx.click();
    };
    btn.onblur = function () {
      if (recording) {
        recording = false;
        btn.classList.remove('is-recording');
        btn.textContent = current;
      }
    };
    btn.onkeydown = function (e) {
      if (!recording) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        recording = false;
        btn.classList.remove('is-recording');
        btn.textContent = current;
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta'].indexOf(e.key) >= 0) return;
      var mods = [];
      if (e.ctrlKey) mods.push('Ctrl');
      if (e.altKey) mods.push('Alt');
      if (e.shiftKey) mods.push('Shift');
      var key = e.code === 'Space' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      current = mods.concat([key]).join('+');
      recording = false;
      btn.classList.remove('is-recording');
      btn.textContent = current;
      FX.sfx.select();
      onSave(current);
    };
    return btn;
  }

  /* ---- Навигация, сцены и футер ---- */
  function moveNavSlider() {
    var tabsWrap = $('capri-tabs');
    var active = tabsWrap && tabsWrap.querySelector('.capri-tab.is-active');
    var slider = $('capri-nav-slider');
    if (!tabsWrap || !active || !slider) return;
    var wRect = tabsWrap.getBoundingClientRect();
    var aRect = active.getBoundingClientRect();
    if (!wRect.width || !aRect.width) return;
    slider.style.width = (aRect.width + 20).toFixed(1) + 'px';
    slider.style.transform = 'translateX(' + (aRect.left - wRect.left - 10).toFixed(1) + 'px)';
  }

  var statusTimer = 0;
  function setStatus(msg) {
    $('footer-status').textContent = msg || '';
    clearTimeout(statusTimer);
    if (msg) {
      statusTimer = setTimeout(function () {
        $('footer-status').textContent = '';
      }, 3200);
    }
  }

  function renderFooterActions() {
    $('foot-toggle-capri').classList.toggle('is-active', state.capriHidden);
    $('foot-toggle-lbl').textContent = state.capriHidden ? 'Показать Капри' : 'Скрыть Капри';
    $('foot-mute').classList.toggle('is-muted', state.mutedAll);
    $('foot-mute-lbl').textContent = state.mutedAll ? 'Звук выкл' : 'Без звука';
  }

  function setScene(nextScene) {
    state.scene = nextScene;
    $('scene-mainframe').hidden = nextScene !== 'mainframe';
    $('scene-explorer').hidden = nextScene !== 'explorer';
    $('scene-browser').hidden = nextScene !== 'browser';
    $('scene-desktop').hidden = nextScene !== 'desktop';

    document.querySelectorAll('[data-scene]').forEach(function (b) {
      var on = b.dataset.scene === nextScene;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    FX.sfx.tab();

    if (nextScene === 'mainframe') {
      requestAnimationFrame(moveNavSlider);
      if (moodView) moodView.setActive(state.tab === 'persona' && state.personaTab === 'mood');
    } else {
      if (moodView) moodView.setActive(false);
      if (nextScene === 'desktop') drawRadioWave();
    }
  }

  var switchTimer = null;
  function setTab(nextTab) {
    if (TAB_ORDER.indexOf(nextTab) < 0 || nextTab === state.tab) return;
    var prev = state.tab;
    var dir = TAB_ORDER.indexOf(nextTab) > TAB_ORDER.indexOf(prev) ? 1 : -1;
    var oldPage = document.querySelector('.capri-page[data-page="' + prev + '"]');
    var newPage = document.querySelector('.capri-page[data-page="' + nextTab + '"]');
    state.tab = nextTab;

    document.querySelectorAll('#capri-tabs .capri-tab').forEach(function (b) {
      var on = b.dataset.tab === nextTab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    moveNavSlider();
    FX.sfx.tab();

    clearTimeout(switchTimer);
    function reveal() {
      document.querySelectorAll('.capri-page').forEach(function (p) {
        p.hidden = p.dataset.page !== nextTab;
        p.classList.remove('is-leaving', 'is-entering');
      });
      if (newPage && !FX.calm()) {
        newPage.style.setProperty('--dir', String(dir));
        void newPage.offsetWidth;
        newPage.classList.add('is-entering');
        FX.rise(newPage);
      }
      if (moodView) moodView.setActive(nextTab === 'persona' && state.personaTab === 'mood');
      $('capri-main').scrollTop = 0;
      if (nextTab === 'chat') {
        requestAnimationFrame(function () {
          var s = $('chat-stream');
          if (s) s.scrollTop = s.scrollHeight;
        });
      }
    }

    if (!oldPage || FX.calm()) {
      reveal();
      return;
    }
    oldPage.style.setProperty('--dir', String(dir));
    oldPage.classList.add('is-leaving');
    switchTimer = setTimeout(reveal, 100);
  }

  /* ---- 1. ГЛАВНАЯ ---- */
  function renderHome() {
    var local = state.values.provider.indexOf('Локально') === 0;
    $('crown-model').textContent = local ? 'Gemma 4 · GPU' : state.values.provider;
    $('home-brain-title').textContent = state.values.provider;
    $('home-brain-sub').textContent = (local ? 'Работает на этом ПК' : 'Облачный провайдер') + ' · ' + state.values.device + ' · ' + state.values.speed;
    $('home-btn-local').classList.toggle('is-green', local);
    $('home-btn-api').classList.toggle('is-green', !local);

    $('home-mood-label').textContent = (D.MOODS[state.mood.dominant] && D.MOODS[state.mood.dominant][0]) || 'Спокойствие';
    $('home-hotkey-tag').textContent = state.values.keyToggle;

    $('home-listen-mount').replaceChildren(makeStepper(
      ['Выкл', 'В чате', '«Эй, Капри»', 'Живой разговор'],
      function () { return state.values.listenMode; },
      function (v) { state.values.listenMode = v; renderHome(); renderSettings(); }
    ));

    $('home-voice-mount').replaceChildren(makeSwitch(state.values.voiceOn, function (v) {
      state.values.voiceOn = v;
      renderSettings();
    }));

    $('home-watch-mount').replaceChildren(makeStepper(
      ['Никогда', 'Когда указывают', 'Всегда'],
      function () { return state.values.seeScreen; },
      function (v) { state.values.seeScreen = v; renderSettings(); }
    ));

    $('home-hands-mount').replaceChildren(makeSwitch(state.values.pcControl, function (v) {
      state.values.pcControl = v;
      renderSettings();
    }));

    $('home-dvd-mount').replaceChildren(makeSwitch(state.values.dvdMode, function (v) {
      state.values.dvdMode = v;
      setStatus(v ? 'Режим DVD включён' : 'Режим DVD выключен');
    }));

    $('home-uyu-mount').replaceChildren(makeSwitch(state.values.uyuMode, function (v) {
      state.values.uyuMode = v;
      setStatus(v ? 'Режим ЪУЪ активирован' : 'Режим ЪУЪ выключен');
    }));
  }

  /* ---- 2. ЧАТ + ПРОГРАММИРОВАНИЕ ---- */
  function renderChat() {
    var ws = $('chat-workspace');
    var codeWs = $('code-workspace');
    var isCode = state.chatMode === 'code';
    ws.hidden = isCode;
    codeWs.hidden = !isCode;
    ws.classList.toggle('is-sidebar-collapsed', state.sidebarCollapsed);

    document.querySelectorAll('[data-chatmode]').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.chatmode === state.chatMode);
    });

    var q = ($('chat-topic-search').value || '').trim().toLowerCase();
    var list = $('chat-topic-list');
    var filtered = state.threads.filter(function (t) { return !q || t.title.toLowerCase().indexOf(q) >= 0; });
    if ($('chat-sort').value === 'oldest') filtered = filtered.slice().reverse();

    list.replaceChildren();
    filtered.forEach(function (t) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chat-topic' + (t.id === state.activeThreadId ? ' is-active' : '');
      var b = document.createElement('b'); b.textContent = t.title;
      var sm = document.createElement('small'); sm.textContent = t.updated + ' · ' + t.messages.length + ' сообщ.';
      btn.append(b, sm);
      btn.onclick = function () { state.activeThreadId = t.id; FX.sfx.select(); renderChat(); };
      list.appendChild(btn);
    });

    var active = state.threads.find(function (t) { return t.id === state.activeThreadId; }) || state.threads[0];
    $('chat-active-title').textContent = active ? active.title : 'Диалог';
    $('chat-active-meta').textContent = state.effort + ' · ' + (state.webSearch ? 'Сеть вкл' : 'Оффлайн') + ' · ' + state.values.provider;
    $('chat-effort-val').textContent = state.effort;

    var stream = $('chat-stream');
    stream.replaceChildren();
    if (active) {
      active.messages.forEach(function (m, idx) {
        var box = document.createElement('article');
        box.className = 'chat-msg ' + (m.who === 'user' ? 'is-user' : 'is-her');

        var head = document.createElement('div');
        head.className = 'chat-msg__head';
        var who = document.createElement('span');
        who.className = 'chat-msg__who';
        who.textContent = m.who === 'user' ? state.values.userName || 'Вы' : 'КАПРИ';
        var time = document.createElement('span');
        time.className = 'chat-msg__time';
        time.textContent = m.time || '12:29';
        head.append(who, time);

        var body = document.createElement('p');
        body.className = 'chat-msg__text';
        body.textContent = m.text;
        box.append(head, body);

        if (m.files && m.files.length) {
          m.files.forEach(function (f) {
            var chip = document.createElement('div');
            chip.className = 'chat-file-chip';
            chip.innerHTML = ICONS.file;
            var fn = document.createElement('span');
            fn.textContent = f;
            chip.appendChild(fn);
            box.appendChild(chip);
          });
        }

        if (m.approval) {
          var app = document.createElement('div');
          app.className = 'chat-approval-card';
          var p = document.createElement('div'); p.textContent = m.approval;
          var btns = document.createElement('div'); btns.className = 'chat-approval-card__btns';
          var yes = document.createElement('button'); yes.type = 'button'; yes.className = 'c-btn is-green'; yes.textContent = 'Разрешить';
          yes.onclick = function () {
            delete m.approval;
            active.messages.push({ who: 'capri', time: 'Сейчас', text: 'Подтверждено, запускаю упаковку.' });
            FX.sfx.toggle(true);
            renderChat();
          };
          var no = document.createElement('button'); no.type = 'button'; no.className = 'c-btn is-danger'; no.textContent = 'Отклонить';
          no.onclick = function () { delete m.approval; FX.sfx.toggle(false); renderChat(); };
          btns.append(yes, no);
          app.append(p, btns);
          box.appendChild(app);
        }

        var acts = document.createElement('div');
        acts.className = 'chat-msg__actions';
        var copyBtn = document.createElement('button'); copyBtn.type = 'button'; copyBtn.textContent = 'Копировать';
        copyBtn.onclick = function () { setStatus('Реплика скопирована'); FX.sfx.click(); };
        acts.appendChild(copyBtn);
        if (m.who === 'capri') {
          var speakBtn = document.createElement('button'); speakBtn.type = 'button'; speakBtn.textContent = 'Озвучить';
          speakBtn.onclick = function () { setStatus('Озвучка фразы Капри…'); FX.sfx.select(); };
          acts.appendChild(speakBtn);
        } else {
          var rewindBtn = document.createElement('button'); rewindBtn.type = 'button'; rewindBtn.textContent = '↶ Откат';
          rewindBtn.onclick = function () {
            active.messages = active.messages.slice(0, idx);
            $('chat-input').value = m.text;
            FX.sfx.click();
            renderChat();
          };
          acts.appendChild(rewindBtn);
        }
        box.appendChild(acts);
        stream.appendChild(box);
      });
      stream.scrollTop = stream.scrollHeight;
      requestAnimationFrame(function () { stream.scrollTop = stream.scrollHeight; });
    }

    renderCodeWorkspace();
  }

  function renderCodeWorkspace() {
    var tabs = $('code-file-tabs');
    tabs.replaceChildren();
    state.codeFiles.forEach(function (f, i) {
      var tab = document.createElement('div');
      tab.className = 'code-file-tab' + (i === state.activeCodeIdx ? ' is-active' : '');
      var span = document.createElement('span'); span.textContent = f.name + (f.content !== f.saved ? ' ●' : '');
      tab.onclick = function () { state.activeCodeIdx = i; FX.sfx.select(); renderCodeWorkspace(); };
      var x = document.createElement('button'); x.type = 'button'; x.textContent = '×';
      x.onclick = function (e) {
        e.stopPropagation();
        if (state.codeFiles.length > 1) {
          state.codeFiles.splice(i, 1);
          state.activeCodeIdx = Math.max(0, i - 1);
          renderCodeWorkspace();
        }
      };
      tab.append(span, x);
      tabs.appendChild(tab);
    });

    var file = state.codeFiles[state.activeCodeIdx] || state.codeFiles[0];
    var ed = $('code-editor');
    if (document.activeElement !== ed) ed.value = file.content;
    $('code-filename').textContent = file.name;
    var lines = ed.value.split('\n').length;
    $('code-lines').textContent = Array.from({ length: lines }, function (_, idx) { return idx + 1; }).join('\n');
    $('code-pos').textContent = 'Строк: ' + lines + ' · ' + ed.value.length + ' симв. · UTF-8';
  }

  /* ---- 3. ЛИЧНОСТЬ ---- */
  function renderPersona() {
    document.querySelectorAll('[data-personatab]').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.personatab === state.personaTab);
    });
    document.querySelectorAll('[data-personapane]').forEach(function (p) {
      p.hidden = p.dataset.personapane !== state.personaTab;
    });

    var dom = state.mood.dominant;
    $('mood-name').textContent = (D.MOODS[dom] && D.MOODS[dom][0]) || 'Спокойствие';
    $('mood-status').textContent = state.mood.preview ? 'Задано вручную · влияет на ответы и голос' : 'Автоматически · стиль 25% · диалог 75%';
    $('mood-auto-btn').disabled = !state.mood.preview;
    $('mood-motion-btn').classList.toggle('is-green', state.moodMotion);

    var legend = $('mood-legend');
    legend.replaceChildren();
    state.mood.mix.forEach(function (m) {
      var info = D.MOODS[m.kind] || D.MOODS.calm;
      var chip = document.createElement('span'); chip.className = 'mood-chip';
      chip.style.setProperty('--mood-color', 'rgb(' + info[1].join(',') + ')');
      var dot = document.createElement('i');
      chip.append(dot, document.createTextNode(info[0] + ' ' + Math.round(m.weight * 100) + '%'));
      legend.appendChild(chip);
    });

    var btns = $('mood-buttons');
    btns.replaceChildren();
    Object.keys(D.MOODS).forEach(function (k) {
      var info = D.MOODS[k];
      var active = state.mood.preview && state.mood.mix.some(function (m) { return m.kind === k; });
      var b = document.createElement('button'); b.type = 'button';
      b.className = 'mood-btn' + (active ? ' is-active' : '');
      b.style.setProperty('--mood-color', 'rgb(' + info[1].join(',') + ')');
      var dot = document.createElement('i');
      b.append(dot, document.createTextNode(info[0]));
      b.onclick = function () {
        var blend = $('mood-blend').checked;
        if (!blend || !state.mood.preview) {
          state.mood = { dominant: k, preview: true, mix: [{ kind: k, weight: 1 }] };
        } else {
          var existing = state.mood.mix.find(function (m) { return m.kind === k; });
          if (existing) existing.weight += 0.35;
          else state.mood.mix.push({ kind: k, weight: 0.4 });
          var sum = state.mood.mix.reduce(function (a, m) { return a + m.weight; }, 0);
          state.mood.mix.forEach(function (m) { m.weight = m.weight / sum; });
          state.mood.mix.sort(function (a, b2) { return b2.weight - a.weight; });
          state.mood.dominant = state.mood.mix[0].kind;
        }
        FX.sfx.select();
        renderPersona();
        renderHome();
      };
      btns.appendChild(b);
    });

    if (!moodView) moodView = new MoodView($('mood-organism'));
    moodView.motion = state.moodMotion && !FX.calm();
    moodView.update(state.mood);
    moodView.setActive(state.tab === 'persona' && state.personaTab === 'mood');

    document.querySelectorAll('[data-notesubj]').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.notesubj === state.noteSubject);
    });
    var notesGrid = $('notes-list');
    notesGrid.replaceChildren();
    state.notes.filter(function (n) { return n.subject === state.noteSubject; }).forEach(function (n) {
      var card = document.createElement('article'); card.className = 'memory-note';
      var head = document.createElement('div'); head.className = 'memory-note__head';
      var who = document.createElement('b'); who.textContent = n.subject === 'capri' ? 'О КАПРИ' : 'О ПОЛЬЗОВАТЕЛЕ';
      var meta = document.createElement('small'); meta.textContent = n.source + ' · ' + n.date;
      head.append(who, meta);
      var p = document.createElement('p'); p.textContent = n.text;
      var acts = document.createElement('div'); acts.className = 'memory-note__actions';
      var edit = document.createElement('button'); edit.type = 'button'; edit.className = 'c-btn'; edit.textContent = 'Изменить';
      edit.onclick = function () { state.editingNoteId = n.id; $('note-text').value = n.text; $('note-cancel').hidden = false; $('note-text').focus(); };
      var del = document.createElement('button'); del.type = 'button'; del.className = 'c-btn is-danger'; del.textContent = 'Удалить';
      del.onclick = function () { state.notes = state.notes.filter(function (x) { return x.id !== n.id; }); FX.sfx.click(); renderPersona(); };
      acts.append(edit, del);
      card.append(head, p, acts);
      notesGrid.appendChild(card);
    });

    $('role-style-mount').replaceChildren(makeStepper(
      D.DIALOG_STYLES,
      function () { return state.values.dialogStyle; },
      function (v) { state.values.dialogStyle = v; renderPersona(); }
    ));
    $('role-swear-mount').replaceChildren(makeSwitch(state.values.allowSwearing, function (v) { state.values.allowSwearing = v; renderPersona(); }));
    $('role-adult-mount').replaceChildren(makeSwitch(state.values.adultMode, function (v) { state.values.adultMode = v; renderPersona(); }));
    if (document.activeElement !== $('role-text')) $('role-text').value = state.roleText;
    if (document.activeElement !== $('char-text')) $('char-text').value = state.charText;
    $('role-rules-pre').textContent =
      'Стиль общения: ' + state.values.dialogStyle +
      '\nРечевой режим: ' + (state.values.allowSwearing ? 'Живой / разрешён мат' : 'Нейтральный') +
      '\nРежим 18+: ' + (state.values.adultMode ? 'Включён' : 'Выключен') +
      '\nОтветы: ' + state.values.replyLen + ' (' + state.values.speed + ')';
  }

  /* ---- 4. ТАЙМЕРЫ ---- */
  function fmtSec(sec) {
    var s = Math.max(0, Math.floor(sec));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var r = s % 60;
    return (h > 0 ? String(h).padStart(2, '0') + ':' : '') + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function renderTimers() {
    $('timer-voice-mount').replaceChildren(makeSwitch(state.values.speakReminders, function (v) { state.values.speakReminders = v; }));
    $('timer-type-mount').replaceChildren(makeStepper(
      ['Таймер', 'Напоминание'],
      function () { return state.reminderType === 'timer' ? 'Таймер' : 'Напоминание'; },
      function (v) { state.reminderType = v === 'Таймер' ? 'timer' : 'reminder'; renderTimers(); }
    ));

    var isTimer = state.reminderType === 'timer';
    $('timer-dials').hidden = !isTimer;
    $('timer-presets').hidden = !isTimer;
    $('reminder-at-row').hidden = isTimer;

    var dials = $('timer-dials');
    dials.replaceChildren();
    [['hours', 'Часы', 24], ['minutes', 'Минуты', 60], ['seconds', 'Секунды', 60]].forEach(function (cfg) {
      var key = cfg[0], title = cfg[1], max = cfg[2];
      var fmt = function (d) { return String((state.timerParts[key] + d + max) % max).padStart(2, '0'); };
      var step = function (d) { state.timerParts[key] = (state.timerParts[key] + d + max) % max; FX.sfx.tick(); renderTimers(); };
      var col = document.createElement('div'); col.className = 'timer-dial'; col.tabIndex = 0;
      var sm = document.createElement('small'); sm.textContent = title;
      var prev = document.createElement('button'); prev.type = 'button'; prev.textContent = fmt(-1); prev.onclick = function () { step(-1); };
      var cur = document.createElement('button'); cur.type = 'button'; cur.className = 'is-current'; cur.textContent = fmt(0); cur.onclick = function () { step(1); };
      var next = document.createElement('button'); next.type = 'button'; next.textContent = fmt(1); next.onclick = function () { step(1); };
      col.onwheel = function (e) { e.preventDefault(); step(e.deltaY > 0 ? 1 : -1); };
      col.onkeydown = function (e) { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(e.key === 'ArrowUp' ? -1 : 1); } };
      col.append(sm, prev, cur, next);
      dials.appendChild(col);
    });

    var list = $('reminder-list');
    list.replaceChildren();
    if (!state.timers.length) {
      var empty = document.createElement('li'); empty.className = 'reminder-item';
      empty.innerHTML = '<time>--:--</time><span>Активных таймеров пока нет</span>';
      list.appendChild(empty);
    } else {
      state.timers.forEach(function (r) {
        var li = document.createElement('li'); li.className = 'reminder-item';
        var tm = document.createElement('time'); tm.textContent = fmtSec(r.remainsSec);
        var sp = document.createElement('span'); sp.textContent = r.text;
        var add10 = document.createElement('button'); add10.type = 'button'; add10.className = 'c-btn'; add10.textContent = '+10 мин';
        add10.onclick = function () { r.remainsSec += 600; FX.sfx.select(); renderTimers(); };
        var del = document.createElement('button'); del.type = 'button'; del.className = 'c-btn is-danger'; del.textContent = '✕';
        del.onclick = function () { state.timers = state.timers.filter(function (x) { return x.id !== r.id; }); FX.sfx.click(); renderTimers(); };
        li.append(tm, sp, add10, del);
        list.appendChild(li);
      });
    }
  }

  /* ---- 5. НАСТРОЙКИ ---- */
  function buildSettingRow(item) {
    var row = document.createElement('div');
    row.className = 'c-row';
    row.dataset.settingId = item.id;
    var disabled = Boolean(item.dependsOn && !state.values[item.dependsOn]);
    if (disabled) row.classList.add('is-disabled');

    var info = document.createElement('div'); info.className = 'c-row__info';
    var name = document.createElement('div'); name.className = 'c-row__name'; name.textContent = item.label;
    var hint = document.createElement('div'); hint.className = 'c-row__hint'; hint.textContent = item.hint;
    info.append(name, hint);

    var ctrl = document.createElement('div'); ctrl.className = 'c-row__ctrl';
    if (item.type === 'switch') {
      ctrl.appendChild(makeSwitch(Boolean(state.values[item.id]), function (v) {
        state.values[item.id] = v;
        if (item.id === 'uiSfx') FX.setSfx(v);
        renderHome();
        renderSettings();
      }));
    } else if (item.type === 'stepper') {
      ctrl.appendChild(makeStepper(item.options, function () { return state.values[item.id]; }, function (v) {
        state.values[item.id] = v;
        if (item.id === 'motionMode') {
          state.motion = v === 'Минимум' ? 'reduced' : 'full';
          FX.setMotion(state.motion);
          $('fx-motion').classList.toggle('is-on', state.motion === 'full');
        }
        renderHome();
      }));
    } else if (item.type === 'slider') {
      ctrl.appendChild(makeSlider({
        min: item.min, max: item.max, step: item.step, decimals: item.decimals,
        unit: item.unit || '', value: state.values[item.id], disabled: disabled,
        liveMeter: item.liveMeter, ariaLabel: item.label,
        onChange: function (v) { state.values[item.id] = v; }
      }));
    } else if (item.type === 'text') {
      var inp = document.createElement('input'); inp.type = 'text'; inp.className = 'c-input'; inp.value = state.values[item.id] || '';
      inp.oninput = function () { state.values[item.id] = inp.value; };
      ctrl.appendChild(inp);
    } else if (item.type === 'keybind') {
      ctrl.appendChild(makeKeybindRecorder(state.values[item.id], function (combo) { state.values[item.id] = combo; renderHome(); }));
    }

    row.append(info, ctrl);
    return row;
  }

  function renderSettings() {
    var nav = $('settings-nav');
    nav.replaceChildren();
    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'settings-nav-btn' + (state.settingsGroup === 'all' ? ' is-active' : '');
    allBtn.innerHTML = '<span class="settings-nav-btn__ico" aria-hidden="true">' + ICONS.all + '</span><b>Все настройки</b>';
    allBtn.onclick = function () { state.settingsGroup = 'all'; FX.sfx.select(); renderSettings(); };
    nav.appendChild(allBtn);

    D.SETTINGS_GROUPS.forEach(function (g) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'settings-nav-btn' + (state.settingsGroup === g.id ? ' is-active' : '');
      var ico = document.createElement('span');
      ico.className = 'settings-nav-btn__ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.innerHTML = ICONS[g.icon || g.id] || ICONS.all;
      var bd = document.createElement('b'); bd.textContent = g.label;
      b.append(ico, bd);
      b.onclick = function () { state.settingsGroup = g.id; FX.sfx.select(); renderSettings(); };
      nav.appendChild(b);
    });

    var body = $('settings-body');
    body.replaceChildren();
    var groups = state.settingsGroup === 'all' ? D.SETTINGS_GROUPS : D.SETTINGS_GROUPS.filter(function (g) { return g.id === state.settingsGroup; });

    groups.forEach(function (g) {
      if (g.id === 'ext') {
        var extTitle = document.createElement('div'); extTitle.className = 'settings-group-title'; extTitle.textContent = 'Скиллы и плагины';
        body.appendChild(extTitle);
        var grid = document.createElement('div'); grid.className = 'ext-grid';
        state.skills.concat(state.plugins).forEach(function (ext) {
          var card = document.createElement('div'); card.className = 'ext-card';
          var meta = document.createElement('div');
          var b = document.createElement('b'); b.textContent = ext.name;
          var sm = document.createElement('small'); sm.textContent = ext.desc;
          meta.append(b, sm);
          var toggleBtn = document.createElement('button'); toggleBtn.type = 'button';
          toggleBtn.className = 'c-btn ' + (ext.enabled ? 'is-green' : '');
          toggleBtn.textContent = ext.enabled ? 'Вкл' : 'Выкл';
          toggleBtn.onclick = function () { ext.enabled = !ext.enabled; FX.sfx.toggle(ext.enabled); renderSettings(); };
          card.append(meta, toggleBtn);
          grid.appendChild(card);
        });
        body.appendChild(grid);
        return;
      }

      g.sections.forEach(function (sec) {
        var title = document.createElement('div'); title.className = 'settings-group-title'; title.textContent = sec.title;
        body.appendChild(title);
        sec.items.forEach(function (it) { body.appendChild(buildSettingRow(it)); });
      });

      if (g.id === 'sys') {
        var dlTitle = document.createElement('div'); dlTitle.className = 'settings-group-title'; dlTitle.textContent = 'Локальные пакеты и загрузки';
        body.appendChild(dlTitle);
        D.DOWNLOADS.forEach(function (dl) {
          var card = document.createElement('div'); card.className = 'dl-card';
          var top = document.createElement('div'); top.className = 'dl-card__top';
          top.innerHTML = '<b>' + dl.name + '</b><span style="color:var(--c-green);font-family:var(--font-mono);font-size:12px">' + dl.size + ' · ' + dl.pct + '%</span>';
          var bar = document.createElement('div'); bar.className = 'dl-card__bar';
          bar.innerHTML = '<i style="width:' + dl.pct + '%"></i>';
          var st = document.createElement('div'); st.className = 'c-hint'; st.textContent = dl.status;
          card.append(top, bar, st);
          body.appendChild(card);
        });
      }
    });
  }

  /* ---- Модалки ---- */
  function openApiModal() {
    $('api-modal').hidden = false;
    $('api-provider-mount').replaceChildren(makeStepper(
      ['Gemini 2.5', 'Claude', 'OpenRouter', 'Groq', 'Локальная Gemma 4'],
      function () { return state.apiProvider; },
      function (v) { state.apiProvider = v; }
    ));
    $('api-key-input').focus();
    FX.sfx.open();
  }

  function openSearchModal() {
    $('search-modal').hidden = false;
    $('search-input').value = '';
    renderSearchResults('');
    $('search-input').focus();
    FX.sfx.open();
  }

  function renderSearchResults(q) {
    var res = $('search-results');
    res.replaceChildren();
    var query = q.trim().toLowerCase();
    var hits = [];
    D.SETTINGS_GROUPS.forEach(function (g) {
      g.sections.forEach(function (sec) {
        sec.items.forEach(function (it) {
          if (!query || it.label.toLowerCase().indexOf(query) >= 0 || it.hint.toLowerCase().indexOf(query) >= 0) {
            hits.push({ group: g.id, groupLabel: g.label, item: it });
          }
        });
      });
    });

    hits.slice(0, 8).forEach(function (h) {
      var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'capri-search-item';
      btn.innerHTML = '<span>' + h.item.label + '</span><small>' + h.groupLabel + '</small>';
      btn.onclick = function () {
        $('search-modal').hidden = true;
        state.settingsGroup = h.group;
        setTab('settings');
        renderSettings();
        setTimeout(function () {
          var row = document.querySelector('[data-setting-id="' + h.item.id + '"]');
          if (row) {
            row.scrollIntoView({ block: 'center', behavior: 'smooth' });
            row.classList.add('is-search-hit');
            setTimeout(function () { row.classList.remove('is-search-hit'); }, 1500);
          }
        }, 160);
      };
      res.appendChild(btn);
    });
  }

  /* ---- СЦЕНА 2: ПРОВОДНИК ---- */
  function makeCustomCheck(checked, onChange) {
    var label = document.createElement('label');
    label.className = 'c-check is-sm';
    label.onclick = function (e) { e.stopPropagation(); };
    var inp = document.createElement('input');
    inp.type = 'checkbox';
    inp.checked = checked;
    inp.onchange = function () { onChange(inp.checked); };
    var box = document.createElement('span');
    box.className = 'c-check__box';
    box.setAttribute('aria-hidden', 'true');
    label.append(inp, box);
    return label;
  }

  function renderExplorer() {
    var folder = D.EXP_FOLDERS[state.expFolder] || D.EXP_FOLDERS.project;
    $('exp-path').value = folder.path;
    document.querySelectorAll('#exp-sidebar button').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.folder === state.expFolder);
    });
    var q = ($('exp-search').value || '').trim().toLowerCase();
    var files = folder.files.filter(function (f) { return !q || f.name.toLowerCase().indexOf(q) >= 0; });
    files.sort(function (a, b) {
      var res = state.expSortKey === 'bytes' ? a.bytes - b.bytes : String(a[state.expSortKey] || '').localeCompare(String(b[state.expSortKey] || ''), 'ru');
      return state.expSortDesc ? -res : res;
    });

    $('exp-select-all').checked = files.length > 0 && files.every(function (f) { return state.expSelected.has(f.name); });

    var tbody = $('exp-tbody');
    tbody.replaceChildren();
    files.forEach(function (f) {
      var tr = document.createElement('tr');
      var sel = state.expSelected.has(f.name);
      if (sel) tr.className = 'is-selected';

      var tdCheck = document.createElement('td');
      tdCheck.style.textAlign = 'center';
      tdCheck.appendChild(makeCustomCheck(sel, function (on) {
        if (on) state.expSelected.add(f.name);
        else state.expSelected.delete(f.name);
        FX.sfx.click();
        renderExplorer();
      }));

      var tdName = document.createElement('td');
      var fileWrap = document.createElement('span');
      fileWrap.className = 'exp-file-cell';
      fileWrap.innerHTML = ICONS.file;
      fileWrap.appendChild(document.createTextNode(f.name));
      tdName.appendChild(fileWrap);
      var tdMod = document.createElement('td'); tdMod.textContent = f.modified; tdMod.style.color = 'var(--c-paper-2)';
      var tdType = document.createElement('td'); tdType.textContent = f.type;
      var tdSize = document.createElement('td'); tdSize.textContent = f.size; tdSize.style.textAlign = 'right'; tdSize.style.fontFamily = 'var(--font-mono)';

      tr.append(tdCheck, tdName, tdMod, tdType, tdSize);
      tr.onclick = function () {
        state.expSelected = new Set([f.name]);
        FX.sfx.click();
        renderExplorer();
      };
      tbody.appendChild(tr);
    });

    var map = $('exp-treemap');
    map.hidden = !state.expShowMap;
    $('exp-map-toggle').classList.toggle('is-on', state.expShowMap);
    $('exp-hidden-toggle').classList.toggle('is-on', state.expShowHidden);
    map.replaceChildren();
    files.slice(0, 4).forEach(function (f) {
      var tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'exp-tile' + (state.expSelected.has(f.name) ? ' is-selected' : '');
      tile.innerHTML = '<strong>' + f.name + '</strong><small>' + f.size + '</small>';
      tile.onclick = function () { state.expSelected = new Set([f.name]); FX.sfx.click(); renderExplorer(); };
      map.appendChild(tile);
    });
    $('exp-status').textContent = files.length + ' объект(ов) · Выделено: ' + state.expSelected.size;
  }

  /* ---- СЦЕНА 3: БРАУЗЕР ---- */
  function renderBrowser() {
    var win = $('brw-win');
    win.classList.toggle('top-open', state.browserTopOpen);
    win.classList.toggle('side-open', state.browserSideOpen);
    $('brw-mute-btn').classList.toggle('is-on', state.browserMuted);
    $('brw-bookmark-btn').classList.toggle('is-on', state.browserBookmarked);
    $('brw-bookmark-btn').innerHTML = state.browserBookmarked ? ICONS.starFilled : ICONS.star;

    var list = $('brw-tablist');
    list.replaceChildren();
    state.browserTabs.forEach(function (t) {
      var item = document.createElement('div');
      item.className = 'brw-tab' + (t.id === state.browserActiveId ? ' is-active' : '');
      var sp = document.createElement('span'); sp.textContent = t.title;
      item.onclick = function () { state.browserActiveId = t.id; FX.sfx.select(); renderBrowser(); };
      var x = document.createElement('button'); x.type = 'button'; x.textContent = '×';
      x.onclick = function (e) {
        e.stopPropagation();
        if (state.browserTabs.length > 1) {
          state.browserTabs = state.browserTabs.filter(function (z) { return z.id !== t.id; });
          if (state.browserActiveId === t.id) state.browserActiveId = state.browserTabs[0].id;
          renderBrowser();
        }
      };
      item.append(sp, x);
      list.appendChild(item);
    });

    var active = state.browserTabs.find(function (t) { return t.id === state.browserActiveId; }) || state.browserTabs[0];
    $('brw-address').value = active.url;
    $('brw-page-url').textContent = active.url;
    $('brw-page-title').textContent = active.title;
    $('brw-page-body').textContent = active.body;
  }

  /* ---- СЦЕНА 4: ОВЕРЛЕИ ---- */
  function renderOverlayPanel() {
    var map = {
      info: { state: 'НА СВЯЗИ', line: 'Сигнал ровный. Могу перевести текст, открыть браузер или поставить таймер.', face: '../../assets/capri/face-calm.png', prog: false },
      listen: { state: 'СЛУШАЕТ', line: 'Говори — слушаю микрофон и перевожу в команду.', face: '../../assets/capri/face-aside.png', prog: false },
      think: { state: 'ДУМАЕТ', line: 'Проверяю журнал сборки и свободное место на диске…', face: '../../assets/capri/face-calm.png', prog: true },
      done: { state: 'ГОТОВО', line: 'Архив собран. Задачи и напоминания обновлены.', face: '../../assets/capri/face-calm.png', prog: false },
      alert: { state: 'ТРЕВОГА', line: 'Обнаружен посторонний ИИ в открытой вкладке!', face: '../../assets/capri/face-aside.png', prog: false }
    };
    var cfg = map[state.ovState] || map.info;
    $('ov-panel').dataset.kind = state.ovState;
    $('ov-state').textContent = cfg.state;
    $('ov-line').textContent = cfg.line;
    $('ov-face-img').src = cfg.face;
    $('ov-progress').hidden = !cfg.prog;
    document.querySelectorAll('[data-ov-state]').forEach(function (b) {
      b.classList.toggle('is-green', b.dataset.ovState === state.ovState);
    });
  }

  function renderRadio() {
    var tr = D.RADIO_TRACKS[state.radioTrackIdx];
    $('radio-station').textContent = tr.station;
    $('radio-title').textContent = tr.title;
    $('radio-artist').textContent = tr.artist;
    $('radio-play').innerHTML = state.radioPlaying ? ICONS.pause : ICONS.play;
    $('radio-track-fill').style.width = state.radioProgress + '%';
    var pos = Math.round((state.radioProgress / 100) * tr.dur);
    var f = function (s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    $('radio-pos').textContent = f(pos);
    $('radio-dur').textContent = f(tr.dur);
    $('radio-vol-mount').replaceChildren(makeSlider({
      min: 0, max: 100, step: 1, decimals: 0, unit: '%', value: state.radioVol, compact: true, ariaLabel: 'Громкость',
      onInput: function (v) { state.radioVol = v; drawRadioWave(); }
    }));
    drawRadioWave();
  }

  function drawRadioWave() {
    var c = $('radio-wave');
    if (!c) return;
    var ctx = c.getContext('2d');
    var w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    var bars = 46;
    var bw = w / bars;
    var amp = (state.radioPlaying ? 0.92 : 0.35) * (state.radioVol / 100);
    for (var i = 0; i < bars; i++) {
      var val = Math.abs(Math.sin(i * 0.42 + (state.radioPlaying ? Date.now() * 0.006 : 0.7))) * amp;
      var bh = Math.max(4, val * (h - 8));
      ctx.fillStyle = i % 4 === 0 ? '#26FF7A' : '#F51657';
      ctx.fillRect(i * bw + 1, (h - bh) / 2, bw - 2, bh);
    }
  }

  function renderWheel() {
    var cfg = D.WHEEL_DATA[state.wheelMode];
    $('w-count').textContent = cfg.count;
    $('w-hint').textContent = state.wheelHot >= 0 ? cfg.sectors[state.wheelHot].title : cfg.hint;

    var g = $('capri-wheel-sectors');
    g.replaceChildren();
    var n = cfg.sectors.length;
    var step = (Math.PI * 2) / n;
    var rIn = 76, rOut = 192;

    cfg.sectors.forEach(function (sec, i) {
      var a0 = -Math.PI / 2 + i * step + 0.04;
      var a1 = -Math.PI / 2 + (i + 1) * step - 0.04;
      var am = (a0 + a1) / 2;
      var p = function (r, a) { return (220 + Math.cos(a) * r).toFixed(1) + ',' + (220 + Math.sin(a) * r).toFixed(1); };
      var d = 'M' + p(rIn, a0) + ' L' + p(rOut, a0) + ' L' + p(rOut + 12, am) + ' L' + p(rOut, a1) + ' L' + p(rIn, a1) + ' Z';

      var grp = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      grp.setAttribute('class', 'w-shard' + (state.wheelHot === i ? ' is-hot' : ''));
      grp.style.setProperty('--px', (Math.cos(am) * 7).toFixed(1) + 'px');
      grp.style.setProperty('--py', (Math.sin(am) * 7).toFixed(1) + 'px');

      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);

      var tx = 220 + Math.cos(am) * 136;
      var ty = 220 + Math.sin(am) * 136;
      var t1 = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t1.setAttribute('x', tx.toFixed(1));
      t1.setAttribute('y', (ty - 9).toFixed(1));
      t1.textContent = sec.title;

      var t2 = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t2.setAttribute('x', tx.toFixed(1));
      t2.setAttribute('y', (ty + 13).toFixed(1));
      t2.setAttribute('class', 'w-sub');
      t2.textContent = sec.sub;

      grp.append(path, t1, t2);
      grp.onmouseenter = function () { state.wheelHot = i; FX.sfx.hover(); renderWheel(); };
      grp.onclick = function () { FX.sfx.select(); $('w-hint').textContent = 'ВЫБРАНО: ' + sec.title; };
      g.appendChild(grp);
    });
  }

  function renderUtils() {
    document.querySelectorAll('[data-utiltab]').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.utiltab === state.utilTab);
    });
    document.querySelectorAll('[data-utilpane]').forEach(function (p) {
      p.hidden = p.dataset.utilpane !== state.utilTab;
    });
    document.querySelectorAll('[data-fixmode]').forEach(function (b) {
      b.classList.toggle('is-green', b.dataset.fixmode === state.textfixMode);
    });
    $('textfix-out').innerHTML = D.TEXTFIX_MODES[state.textfixMode];

    var prev = D.PREVIEW_ITEMS[state.previewIdx];
    $('prev-title').textContent = prev.name;
    $('prev-meta').textContent = prev.meta;
    $('prev-img').src = prev.img;

    document.querySelectorAll('[data-cropratio]').forEach(function (b) {
      b.classList.toggle('is-green', b.dataset.cropratio === state.cropRatio);
    });
    var dims = { free: ['180px', '110px'], '1:1': ['124px', '124px'], '16:9': ['220px', '124px'] }[state.cropRatio];
    $('crop-box').style.width = dims[0];
    $('crop-box').style.height = dims[1];
  }

  /* ---- Привязка событий ---- */
  function createNewChat() {
    var id = 't' + Date.now();
    state.threads.unshift({ id: id, title: 'Новый диалог', updated: 'Сейчас', messages: [{ who: 'capri', time: 'Сейчас', text: 'Я на связи. Чем займёмся?' }] });
    state.activeThreadId = id;
    state.chatMode = 'dialog';
    setTab('chat');
    renderChat();
    setTimeout(function () { $('chat-input').focus(); }, 160);
  }

  function toggleMuteAll() {
    state.mutedAll = !state.mutedAll;
    state.sfx = !state.mutedAll;
    FX.setSfx(state.sfx);
    $('fx-sfx').classList.toggle('is-on', state.sfx);
    renderFooterActions();
    setStatus(state.mutedAll ? 'Звук и озвучка отключены' : 'Звук включён');
  }

  function toggleCapriVisible() {
    state.capriHidden = !state.capriHidden;
    FX.sfx.toggle(!state.capriHidden);
    renderFooterActions();
    setStatus(state.capriHidden ? 'Капри свёрнута в биочип' : 'Капри вернулась на экран');
  }

  function bindEvents() {
    document.querySelectorAll('[data-scene]').forEach(function (b) {
      b.onclick = function () { setScene(b.dataset.scene); };
    });

    $('fx-winsize').onclick = function () {
      var order = ['default', 'compact', 'wide'];
      var labels = { default: '1120×780', compact: '900×680', wide: '1260×820' };
      state.winSize = order[(order.indexOf(state.winSize) + 1) % order.length];
      var wrap = $('capri-window-wrap');
      wrap.classList.toggle('is-compact', state.winSize === 'compact');
      wrap.classList.toggle('is-wide', state.winSize === 'wide');
      $('fx-winsize').textContent = labels[state.winSize];
      setTimeout(moveNavSlider, 260);
      FX.sfx.select();
    };

    $('fx-boot').onclick = function () {
      setScene('mainframe');
      FX.boot($('capri-window'), document.querySelector('.capri-page:not([hidden])'));
    };
    $('fx-impulse').onclick = function () { FX.strike($('capri-window')); };
    $('fx-motion').onclick = function () {
      state.motion = state.motion === 'full' ? 'reduced' : 'full';
      FX.setMotion(state.motion);
      $('fx-motion').classList.toggle('is-on', state.motion === 'full');
    };
    $('fx-sfx').onclick = toggleMuteAll;

    document.querySelectorAll('#capri-tabs .capri-tab').forEach(function (b) {
      b.onclick = function () { setTab(b.dataset.tab); };
    });
    $('nav-prev').onclick = function () { setTab(TAB_ORDER[(TAB_ORDER.indexOf(state.tab) - 1 + TAB_ORDER.length) % TAB_ORDER.length]); };
    $('nav-next').onclick = function () { setTab(TAB_ORDER[(TAB_ORDER.indexOf(state.tab) + 1) % TAB_ORDER.length]); };

    $('open-search').onclick = openSearchModal;
    $('open-browser-btn').onclick = function () { setScene('browser'); };
    $('open-explorer-btn').onclick = function () { setScene('explorer'); };
    $('open-overlay-btn').onclick = function () { setScene('desktop'); };
    $('home-open-overlays').onclick = function () { setScene('desktop'); };
    $('window-close-btn').onclick = function () { FX.boot($('capri-window'), document.querySelector('.capri-page:not([hidden])')); };

    /* Футер: частые действия */
    $('foot-toggle-capri').onclick = toggleCapriVisible;
    $('foot-mute').onclick = toggleMuteAll;
    $('foot-new-chat').onclick = createNewChat;
    $('foot-stop').onclick = function () { FX.sfx.click(); setStatus('Текущая операция остановлена (F8)'); };
    $('foot-quit').onclick = function () { FX.sfx.click(); setStatus('Завершение работы Capri'); };

    /* Главная */
    $('home-open-chat').onclick = function () { setTab('chat'); };
    $('home-btn-local').onclick = function () { state.values.provider = 'Локально (Gemma 4 E4B)'; FX.sfx.select(); renderHome(); };
    $('home-btn-api').onclick = openApiModal;
    $('home-mic-test').onclick = function () {
      state.micTestOn = !state.micTestOn;
      $('home-mic-test').classList.toggle('is-green', state.micTestOn);
      FX.sfx.toggle(state.micTestOn);
    };
    document.querySelectorAll('[data-quick]').forEach(function (b) {
      b.onclick = function () {
        var q = b.dataset.quick;
        if (q === 'talk') setTab('chat');
        else if (q === 'bring') { FX.strike($('capri-window')); setStatus('Капри переместилась на активный экран'); }
        else toggleCapriVisible();
      };
    });

    /* Чат */
    $('chat-sidebar-toggle').onclick = function () { state.sidebarCollapsed = !state.sidebarCollapsed; FX.sfx.click(); renderChat(); };
    $('chat-new-btn').onclick = createNewChat;
    $('chat-forget-btn').onclick = function () {
      var t = state.threads.find(function (x) { return x.id === state.activeThreadId; });
      if (t) { t.messages = []; FX.sfx.click(); renderChat(); }
    };
    $('chat-topic-search').oninput = renderChat;
    $('chat-sort').onchange = renderChat;
    document.querySelectorAll('[data-chatmode]').forEach(function (b) {
      b.onclick = function () { state.chatMode = b.dataset.chatmode; FX.sfx.tab(); renderChat(); };
    });
    $('chat-web').onclick = function () { state.webSearch = !state.webSearch; $('chat-web').classList.toggle('is-on', state.webSearch); FX.sfx.toggle(state.webSearch); renderChat(); };
    $('chat-effort-btn').onclick = function (e) { e.stopPropagation(); $('chat-effort-popover').hidden = !$('chat-effort-popover').hidden; FX.sfx.click(); };
    document.querySelectorAll('#effort-segments button').forEach(function (b) {
      b.onclick = function () {
        state.effort = b.dataset.effort;
        document.querySelectorAll('#effort-segments button').forEach(function (x) { x.classList.toggle('is-active', x === b); });
        $('chat-effort-popover').hidden = true;
        FX.sfx.select();
        renderChat();
      };
    });
    $('chat-attach').onclick = function () {
      var t = state.threads.find(function (x) { return x.id === state.activeThreadId; });
      if (t) { t.messages.push({ who: 'user', time: 'Сейчас', text: 'Проверь этот файл:', files: ['notes-export.md (12 КБ)'] }); FX.sfx.select(); renderChat(); }
    };
    $('chat-form').onsubmit = function (e) {
      e.preventDefault();
      var val = $('chat-input').value.trim();
      if (!val) return;
      var t = state.threads.find(function (x) { return x.id === state.activeThreadId; });
      if (!t) return;
      t.messages.push({ who: 'user', time: 'Сейчас', text: val });
      $('chat-input').value = '';
      renderChat();
      setTimeout(function () {
        t.messages.push({ who: 'capri', time: 'Сейчас', text: 'Приняла (' + state.effort + '): обработала «' + val + '».' });
        FX.sfx.select();
        renderChat();
      }, 240);
    };
    $('chat-input').onkeydown = function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('chat-form').dispatchEvent(new Event('submit')); }
    };

    /* Программирование */
    $('code-editor').oninput = function () { state.codeFiles[state.activeCodeIdx].content = $('code-editor').value; renderCodeWorkspace(); };
    $('code-new').onclick = function () {
      state.codeFiles.push({ name: 'snippet-' + (state.codeFiles.length + 1) + '.js', content: '// Новый файл\n', saved: '' });
      state.activeCodeIdx = state.codeFiles.length - 1;
      FX.sfx.select();
      renderCodeWorkspace();
    };
    $('code-save').onclick = function () {
      var f = state.codeFiles[state.activeCodeIdx];
      f.saved = f.content;
      setStatus('Файл ' + f.name + ' сохранён');
      FX.sfx.toggle(true);
      renderCodeWorkspace();
    };
    $('code-replace-btn').onclick = function () {
      var f = state.codeFiles[state.activeCodeIdx];
      var find = $('code-find').value, rep = $('code-replace').value;
      if (find) { f.content = f.content.split(find).join(rep); $('code-editor').value = f.content; FX.sfx.select(); renderCodeWorkspace(); }
    };
    $('code-gen-btn').onclick = function () {
      var prompt = $('code-request').value.trim() || 'Добавь паузу';
      var f = state.codeFiles[state.activeCodeIdx];
      f.content += '\n// ' + prompt + '\nexport const paused = false;\n';
      $('code-editor').value = f.content;
      FX.sfx.select();
      renderCodeWorkspace();
    };

    /* Личность */
    document.querySelectorAll('[data-personatab]').forEach(function (b) {
      b.onclick = function () { state.personaTab = b.dataset.personatab; FX.sfx.tab(); renderPersona(); };
    });
    $('mood-motion-btn').onclick = function () { state.moodMotion = !state.moodMotion; FX.sfx.toggle(state.moodMotion); renderPersona(); };
    $('mood-auto-btn').onclick = function () {
      state.mood = { dominant: 'calm', preview: false, mix: [{ kind: 'calm', weight: 1 }] };
      FX.sfx.select();
      renderPersona();
      renderHome();
    };
    document.querySelectorAll('[data-notesubj]').forEach(function (b) {
      b.onclick = function () { state.noteSubject = b.dataset.notesubj; FX.sfx.select(); renderPersona(); };
    });
    $('note-save').onclick = function () {
      var txt = $('note-text').value.trim();
      if (!txt) return;
      if (state.editingNoteId) {
        var n = state.notes.find(function (x) { return x.id === state.editingNoteId; });
        if (n) n.text = txt;
        state.editingNoteId = '';
        $('note-cancel').hidden = true;
      } else {
        state.notes.unshift({ id: 'n' + Date.now(), subject: state.noteSubject, source: 'Вручную', date: '26.11.2026', text: txt });
      }
      $('note-text').value = '';
      FX.sfx.select();
      renderPersona();
    };
    $('note-cancel').onclick = function () { state.editingNoteId = ''; $('note-text').value = ''; $('note-cancel').hidden = true; };
    $('role-save').onclick = function () {
      state.roleText = $('role-text').value;
      state.charText = $('char-text').value;
      setStatus('Роль и характер сохранены');
      FX.sfx.toggle(true);
      renderPersona();
    };
    $('role-reset').onclick = function () {
      state.roleText = D.DEFAULT_ROLE;
      state.charText = D.DEFAULT_CHARACTER;
      $('role-text').value = state.roleText;
      $('char-text').value = state.charText;
      FX.sfx.click();
      renderPersona();
    };

    /* Таймеры */
    document.querySelectorAll('[data-preset]').forEach(function (b) {
      b.onclick = function () { state.timerParts = { hours: 0, minutes: Number(b.dataset.preset), seconds: 0 }; FX.sfx.select(); renderTimers(); };
    });
    $('reminder-start').onclick = function () {
      var sec = state.timerParts.hours * 3600 + state.timerParts.minutes * 60 + state.timerParts.seconds;
      var txt = $('reminder-text').value.trim() || 'Сигнал таймера Капри';
      state.timers.unshift({ id: 'r' + Date.now(), remainsSec: Math.max(30, sec), text: txt });
      $('reminder-text').value = '';
      FX.sfx.toggle(true);
      renderTimers();
    };

    /* Настройки и Модалки */
    $('settings-defaults').onclick = function () {
      state.values = JSON.parse(JSON.stringify(D.DEFAULT_VALUES));
      FX.sfx.select();
      renderHome();
      renderSettings();
      setStatus('Настройки сброшены по умолчанию');
    };

    $('api-modal-scrim').onclick = function () { $('api-modal').hidden = true; };
    $('api-cancel-btn').onclick = function () { $('api-modal').hidden = true; };
    $('api-key-toggle').onclick = function () {
      var inp = $('api-key-input');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      $('api-key-toggle').textContent = inp.type === 'password' ? 'Показать' : 'Скрыть';
    };
    $('api-key-input').oninput = function () {
      var v = $('api-key-input').value.trim();
      if (v.indexOf('sk-or-') === 0) state.apiProvider = 'OpenRouter';
      else if (v.indexOf('sk-ant-') === 0) state.apiProvider = 'Claude';
      else if (v.indexOf('AIza') === 0) state.apiProvider = 'Gemini 2.5';
      else if (v.indexOf('gsk_') === 0) state.apiProvider = 'Groq';
    };
    $('api-connect-btn').onclick = function () {
      state.values.provider = state.apiProvider;
      $('api-modal-status').textContent = 'Подключено: ' + state.apiProvider;
      renderHome();
      setTimeout(function () { $('api-modal').hidden = true; }, 450);
      FX.sfx.toggle(true);
    };

    $('search-scrim').onclick = function () { $('search-modal').hidden = true; };
    $('search-close').onclick = function () { $('search-modal').hidden = true; };
    $('search-input').oninput = function () { renderSearchResults($('search-input').value); };

    /* Сцена 2: Проводник */
    document.querySelectorAll('#exp-sidebar button').forEach(function (b) {
      b.onclick = function () {
        state.expFolder = b.dataset.folder;
        state.expSelected = new Set();
        FX.sfx.select();
        renderExplorer();
      };
    });
    $('exp-select-all').onchange = function () {
      var folder = D.EXP_FOLDERS[state.expFolder] || D.EXP_FOLDERS.project;
      if ($('exp-select-all').checked) state.expSelected = new Set(folder.files.map(function (f) { return f.name; }));
      else state.expSelected.clear();
      FX.sfx.click();
      renderExplorer();
    };
    $('exp-search').oninput = renderExplorer;
    $('exp-hidden-toggle').onclick = function () { state.expShowHidden = !state.expShowHidden; FX.sfx.toggle(state.expShowHidden); renderExplorer(); };
    $('exp-map-toggle').onclick = function () { state.expShowMap = !state.expShowMap; FX.sfx.toggle(state.expShowMap); renderExplorer(); };
    $('exp-up').onclick = function () { state.expFolder = 'root'; state.expSelected = new Set(); FX.sfx.click(); renderExplorer(); };
    $('exp-close-btn').onclick = function () { setScene('mainframe'); };
    document.querySelectorAll('#exp-thead th[data-sort]').forEach(function (th) {
      th.onclick = function () {
        var k = th.dataset.sort;
        state.expSortDesc = state.expSortKey === k ? !state.expSortDesc : false;
        state.expSortKey = k;
        FX.sfx.click();
        renderExplorer();
      };
    });

    /* Сцена 3: Браузер */
    $('brw-toggle-top').onclick = function () { state.browserTopOpen = !state.browserTopOpen; FX.sfx.click(); renderBrowser(); };
    $('brw-toggle-side').onclick = function () { state.browserSideOpen = !state.browserSideOpen; FX.sfx.click(); renderBrowser(); };
    $('brw-reveal-top').onclick = function () { state.browserTopOpen = true; renderBrowser(); };
    $('brw-reveal-side').onclick = function () { state.browserSideOpen = true; renderBrowser(); };
    $('brw-close-btn').onclick = function () { setScene('mainframe'); };
    $('brw-mute-btn').onclick = function () { state.browserMuted = !state.browserMuted; FX.sfx.toggle(!state.browserMuted); renderBrowser(); };
    $('brw-bookmark-btn').onclick = function () { state.browserBookmarked = !state.browserBookmarked; FX.sfx.select(); renderBrowser(); };
    $('brw-home-btn').onclick = function () { state.browserActiveId = state.browserTabs[0].id; FX.sfx.click(); renderBrowser(); };
    $('brw-dl-btn').onclick = function () { state.settingsGroup = 'sys'; setScene('mainframe'); setTab('settings'); renderSettings(); };
    $('brw-player-btn').onclick = function () { state.radioPlaying = true; setScene('desktop'); renderRadio(); };
    $('brw-nav-form').onsubmit = function (e) {
      e.preventDefault();
      var url = $('brw-address').value.trim();
      var active = state.browserTabs.find(function (t) { return t.id === state.browserActiveId; });
      if (active && url) { active.url = url; active.title = url.replace(/^https?:\/\//, ''); FX.sfx.select(); renderBrowser(); }
    };
    document.querySelectorAll('#brw-bookmarks button').forEach(function (b) {
      b.onclick = function () {
        var idx = Number(b.dataset.bm);
        if (state.browserTabs[idx]) { state.browserActiveId = state.browserTabs[idx].id; FX.sfx.select(); renderBrowser(); }
      };
    });
    $('brw-new-tab').onclick = function () {
      var id = 'b' + Date.now();
      state.browserTabs.push({ id: id, title: 'Новая вкладка', url: 'https://duckduckgo.com', body: 'Введите адрес или поисковый запрос в строку сверху.' });
      state.browserActiveId = id;
      FX.sfx.select();
      renderBrowser();
    };

    /* Сцена 4: Оверлеи */
    document.querySelectorAll('[data-ov-state]').forEach(function (b) {
      b.onclick = function () { state.ovState = b.dataset.ovState; FX.sfx.select(); renderOverlayPanel(); };
    });
    $('ov-chat-form').onsubmit = function (e) {
      e.preventDefault();
      var v = $('ov-chat-input').value.trim();
      if (!v) return;
      $('ov-quote').textContent = '› ' + v;
      $('ov-line').textContent = 'Приняла «' + v + '» — выполняю прямо с рабочего стола.';
      $('ov-chat-input').value = '';
      FX.sfx.select();
    };
    $('radio-menu-toggle').onclick = function () { $('radio-menu').hidden = !$('radio-menu').hidden; FX.sfx.click(); };
    $('radio-menu-browser').onclick = function () { $('radio-menu').hidden = true; setScene('browser'); };
    $('radio-menu-close').onclick = function () { $('radio-menu').hidden = true; state.radioPlaying = false; renderRadio(); };
    $('radio-play').onclick = function () { state.radioPlaying = !state.radioPlaying; FX.sfx.toggle(state.radioPlaying); renderRadio(); };
    $('radio-prev').onclick = function () { state.radioTrackIdx = (state.radioTrackIdx - 1 + D.RADIO_TRACKS.length) % D.RADIO_TRACKS.length; FX.sfx.step(-1); renderRadio(); };
    $('radio-next').onclick = function () { state.radioTrackIdx = (state.radioTrackIdx + 1) % D.RADIO_TRACKS.length; FX.sfx.step(1); renderRadio(); };
    $('radio-track').onclick = function (e) {
      var r = $('radio-track').getBoundingClientRect();
      state.radioProgress = Math.max(0, Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100)));
      FX.sfx.click();
      renderRadio();
    };
    $('w-mode-btn').onclick = function () {
      state.wheelMode = state.wheelMode === 'files' ? 'actions' : 'files';
      state.wheelHot = -1;
      FX.sfx.tab();
      renderWheel();
    };
    document.querySelectorAll('[data-utiltab]').forEach(function (b) {
      b.onclick = function () { state.utilTab = b.dataset.utiltab; FX.sfx.tab(); renderUtils(); };
    });
    document.querySelectorAll('[data-fixmode]').forEach(function (b) {
      b.onclick = function () { state.textfixMode = b.dataset.fixmode; FX.sfx.select(); renderUtils(); };
    });
    $('prev-prev').onclick = function () { state.previewIdx = (state.previewIdx - 1 + D.PREVIEW_ITEMS.length) % D.PREVIEW_ITEMS.length; FX.sfx.step(-1); renderUtils(); };
    $('prev-next').onclick = function () { state.previewIdx = (state.previewIdx + 1) % D.PREVIEW_ITEMS.length; FX.sfx.step(1); renderUtils(); };
    document.querySelectorAll('[data-cropratio]').forEach(function (b) {
      b.onclick = function () { state.cropRatio = b.dataset.cropratio; FX.sfx.select(); renderUtils(); };
    });

    /* Клавиатура */
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.effort-wrap')) $('chat-effort-popover').hidden = true;
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('search-modal').hidden) { $('search-modal').hidden = true; return; }
        if (!$('api-modal').hidden) { $('api-modal').hidden = true; return; }
      }
      if (e.key === 'F1') { e.preventDefault(); state.settingsGroup = 'sys'; setScene('mainframe'); setTab('settings'); renderSettings(); return; }
      if (e.key === 'F2') { e.preventDefault(); setScene('mainframe'); openApiModal(); return; }
      if (e.key === 'F3') { e.preventDefault(); setScene(state.scene === 'mainframe' ? 'desktop' : 'mainframe'); return; }
      if (e.key === 'F8') { e.preventDefault(); $('foot-stop').click(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); setScene('mainframe'); createNewChat(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') { e.preventDefault(); toggleMuteAll(); return; }
      var tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '/' && state.scene === 'mainframe') { e.preventDefault(); openSearchModal(); return; }
      if (e.key.toLowerCase() === 'q' && state.scene === 'mainframe') $('nav-prev').click();
      if (e.key.toLowerCase() === 'e' && state.scene === 'mainframe') $('nav-next').click();
    });

    window.addEventListener('resize', moveNavSlider);
  }

  function startTimersTick() {
    setInterval(function () {
      state.timers.forEach(function (t) { if (t.remainsSec > 0) t.remainsSec--; });
      if (state.tab === 'timers' && state.scene === 'mainframe') {
        var times = document.querySelectorAll('#reminder-list time');
        state.timers.forEach(function (t, i) { if (times[i]) times[i].textContent = fmtSec(t.remainsSec); });
      }
      if (state.tab === 'home' && state.scene === 'mainframe') {
        var bar = $('home-mic-bar');
        if (bar) bar.style.width = (state.micTestOn ? 25 + Math.random() * 68 : 14 + Math.random() * 14).toFixed(0) + '%';
      }
      if (state.scene === 'desktop' && state.radioPlaying) {
        drawRadioWave();
      }
    }, 350);
  }

  function init() {
    bindEvents();
    renderFooterActions();
    renderHome();
    renderChat();
    renderPersona();
    renderTimers();
    renderSettings();
    renderExplorer();
    renderBrowser();
    renderOverlayPanel();
    renderRadio();
    renderWheel();
    renderUtils();

    moveNavSlider();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(moveNavSlider);
    }
    FX.boot($('capri-window'), document.querySelector('.capri-page:not([hidden])'));
    startTimersTick();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
