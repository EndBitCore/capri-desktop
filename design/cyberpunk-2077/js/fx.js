/* Движок эффектов и Web Audio звуков Capri (без ES-модулей, совместим с file://) */
(function () {
  'use strict';

  var motionMode = 'full';
  var glitchTimer = 0;
  var GLYPHS = 'ABCDEFGHJKLMNPRSTUVXYZ0123456789#$%&@<>/\\[]{}=+*?ЖЯФЭЮБДЛИ';
  var decoding = new WeakMap();

  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }

  function pickOne(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function calm() {
    return motionMode === 'reduced';
  }

  /* ---- Web Audio API синтезатор звуков (как в src/renderer/js/cpfx.js) ---- */
  function Sfx() {
    this.on = true;
    this.ctx = null;
    this.comp = null;
    this.master = null;
    this.noiseBuf = null;
    this.last = {};
  }

  Sfx.prototype.ac = function () {
    if (!this.ctx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.comp = this.ctx.createDynamicsCompressor();
        this.comp.threshold.value = -18;
        this.comp.ratio.value = 6;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.45;
        this.comp.connect(this.master).connect(this.ctx.destination);
        var n = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, n, n);
        var data = this.noiseBuf.getChannelData(0);
        for (var i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
      } catch (e) {
        this.ctx = null;
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(function () {});
    }
    return this.ctx;
  };

  Sfx.prototype.gate = function (name, ms) {
    var now = performance.now();
    if (now - (this.last[name] || 0) < ms) return false;
    this.last[name] = now;
    return true;
  };

  Sfx.prototype.tone = function (opts) {
    var ctx = this.ac();
    if (!ctx) return;
    var type = opts.type || 'square';
    var f0 = opts.f0 || 1000;
    var f1 = opts.f1 !== undefined ? opts.f1 : f0;
    var dur = opts.dur || 0.05;
    var vol = opts.vol || 0.06;
    var at = opts.at || 0;
    var attack = opts.attack || 0.003;
    var filter = opts.filter || 0;

    var t = ctx.currentTime + at;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    var out = o.connect(g);
    if (filter) {
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = filter;
      out = out.connect(lp);
    }
    out.connect(this.comp);
    o.start(t);
    o.stop(t + dur + 0.02);
  };

  Sfx.prototype.noise = function (opts) {
    var ctx = this.ac();
    if (!ctx || !this.noiseBuf) return;
    var dur = opts.dur || 0.04;
    var vol = opts.vol || 0.04;
    var f0 = opts.f0 || 3000;
    var f1 = opts.f1 !== undefined ? opts.f1 : f0;
    var q = opts.q || 1.2;
    var at = opts.at || 0;
    var t = ctx.currentTime + at;

    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    var bp = ctx.createBiquadFilter();
    bp.type = opts.type || 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(this.comp);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.02);
  };

  Sfx.prototype.hover = function () {
    if (!this.on || !this.gate('hover', 55)) return;
    this.tone({ type: 'square', f0: 2350, f1: 2650, dur: 0.026, vol: 0.018, filter: 5000 });
    this.noise({ dur: 0.016, vol: 0.014, f0: 6800, q: 0.8 });
  };

  Sfx.prototype.click = function () {
    if (!this.on || !this.gate('interaction', 75)) return;
    this.tone({ type: 'square', f0: 1500, f1: 720, dur: 0.05, vol: 0.055, filter: 4200 });
    this.tone({ type: 'sine', f0: 2900, dur: 0.03, vol: 0.035, at: 0.02 });
  };

  Sfx.prototype.select = function () {
    if (!this.on || !this.gate('interaction', 75)) return;
    this.tone({ type: 'square', f0: 1250, dur: 0.032, vol: 0.045, filter: 4000 });
    this.tone({ type: 'square', f0: 1870, dur: 0.045, vol: 0.045, at: 0.04, filter: 4000 });
  };

  Sfx.prototype.toggle = function (on) {
    if (!this.on || !this.gate('interaction', 75)) return;
    if (on) {
      this.tone({ type: 'sine', f0: 520, f1: 1350, dur: 0.085, vol: 0.065 });
      this.tone({ type: 'square', f0: 1900, dur: 0.038, vol: 0.032, at: 0.065, filter: 5000 });
    } else {
      this.tone({ type: 'sine', f0: 1150, f1: 430, dur: 0.09, vol: 0.065 });
      this.noise({ dur: 0.028, vol: 0.026, f0: 2500, at: 0.055 });
    }
  };

  Sfx.prototype.step = function (dir) {
    if (!this.on || !this.gate('interaction', 75)) return;
    var d = dir === undefined ? 1 : dir;
    this.tone({ type: 'triangle', f0: d > 0 ? 1600 : 1300, f1: d > 0 ? 2100 : 950, dur: 0.042, vol: 0.055 });
    this.noise({ dur: 0.018, vol: 0.018, f0: 5000 });
  };

  Sfx.prototype.tick = function () {
    if (!this.on || !this.gate('interaction', 70)) return;
    this.tone({ type: 'square', f0: 3100, dur: 0.012, vol: 0.03, filter: 6000 });
  };

  Sfx.prototype.tab = function () {
    if (!this.on) return;
    this.noise({ dur: 0.12, vol: 0.06, f0: 4200, f1: 700, q: 2.5 });
    this.tone({ type: 'sawtooth', f0: 210, f1: 95, dur: 0.1, vol: 0.03, filter: 1400 });
    this.tone({ type: 'square', f0: 2100, dur: 0.032, vol: 0.035, at: 0.09, filter: 5000 });
  };

  Sfx.prototype.open = function () {
    if (!this.on || !this.gate('open', 400)) return;
    this.tone({ type: 'sawtooth', f0: 95, f1: 740, dur: 0.24, vol: 0.065, attack: 0.008, filter: 2600 });
    this.tone({ type: 'square', f0: 1450, f1: 2200, dur: 0.045, vol: 0.04, at: 0.24, filter: 4500 });
    this.tone({ type: 'sine', f0: 1100, dur: 0.16, vol: 0.05, at: 0.29 });
  };

  Sfx.prototype.close = function () {
    if (!this.on || !this.gate('close', 350)) return;
    this.tone({ type: 'sawtooth', f0: 660, f1: 60, dur: 0.34, vol: 0.065, filter: 2200 });
    this.tone({ type: 'square', f0: 1600, f1: 180, dur: 0.06, vol: 0.04, at: 0.28, filter: 3600 });
  };

  Sfx.prototype.glitch = function () {
    if (!this.on) return;
    var n = 3 + Math.floor(Math.random() * 3);
    for (var i = 0; i < n; i++) {
      this.noise({ dur: rnd(0.008, 0.03), vol: rnd(0.015, 0.03), f0: rnd(900, 7500), q: rnd(2, 7), at: rnd(0, 0.16) });
    }
  };

  var sfx = new Sfx();

  /* ---- Декодирование заголовков из глифов ---- */
  function decode(el, opts) {
    if (!el || calm()) return;
    var dur = (opts && opts.dur) || 360;
    var delay = (opts && opts.delay) || 0;
    var prev = decoding.get(el);
    var final = prev && el.textContent === prev.wrote ? prev.final : el.textContent;
    if (!final || !final.trim()) return;
    if (prev) cancelAnimationFrame(prev.raf);

    var job = { raf: 0, wrote: null, final: final };
    decoding.set(el, job);
    var start = performance.now() + delay;
    var len = final.length;

    function tick(now) {
      if (job.wrote !== null && el.textContent !== job.wrote) {
        decoding.delete(el);
        return;
      }
      var k = Math.max(0, (now - start) / dur);
      if (k >= 1) {
        el.textContent = final;
        decoding.delete(el);
        return;
      }
      var out = '';
      for (var i = 0; i < len; i++) {
        var ch = final[i];
        var at = (i / len) * 0.72;
        if (ch === ' ' || k > at + 0.28) out += ch;
        else if (k > at) out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        else out += now < start ? ch : (Math.random() < 0.35 ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : ch);
      }
      el.textContent = out;
      job.wrote = out;
      job.raf = requestAnimationFrame(tick);
    }

    job.raf = requestAnimationFrame(tick);
  }

  /* ---- Каскадное всплытие строк на странице ---- */
  function rise(container) {
    if (!container || calm()) return;
    var selector = '.cp-group-bar, .cp-row, .home-block, .chat-topic-row, .timer-dial, .mood-card, .journal-item, .dl-item';
    var items = Array.prototype.slice.call(container.querySelectorAll(selector)).slice(0, 22);
    items.forEach(function (item, idx) {
      item.classList.remove('cp-rise');
      item.style.setProperty('--i', String(idx));
    });
    void container.offsetWidth;
    items.forEach(function (item) {
      item.classList.add('cp-rise');
      item.addEventListener('animationend', function onEnd(e) {
        if (e.animationName === 'cp-rise') {
          item.classList.remove('cp-rise');
          item.removeEventListener('animationend', onEnd);
        }
      });
    });

    var titles = container.querySelectorAll('.cp-group-bar > span, .telemetry-panel__title');
    titles.forEach(function (title, i) {
      decode(title, { dur: 320, delay: i * 45 });
    });
  }

  /* ---- Вспышка глитч-полос (деликатная, не мешает вводу текста) ---- */
  function burst(frameEl, power) {
    if (!frameEl || calm()) return;
    var activeTag = document.activeElement && document.activeElement.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
    var layer = frameEl.querySelector('.cp-noise');
    if (!layer) return;

    var p = power || 1;
    var n = Math.round(rnd(2, 4) * p);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) {
      var band = document.createElement('i');
      band.style.top = rnd(4, 92).toFixed(1) + '%';
      band.style.height = rnd(2, 18).toFixed(0) + 'px';
      band.style.setProperty('--dx', rnd(-22, 22).toFixed(0) + 'px');
      band.className = pickOne(['inv', 'cy', 'rd', 'cy']);
      frag.appendChild(band);
    }
    layer.replaceChildren(frag);
    frameEl.classList.remove('cp-glitching');
    void frameEl.offsetWidth;
    frameEl.classList.add('cp-glitching');
    sfx.glitch();

    setTimeout(function () {
      frameEl.classList.remove('cp-glitching');
      layer.replaceChildren();
    }, 240);
  }

  function scheduleBurst(frameEl) {
    clearTimeout(glitchTimer);
    if (calm() || !frameEl) return;
    glitchTimer = setTimeout(function () {
      if (!document.hidden && !calm()) {
        burst(frameEl, 1);
      }
      scheduleBurst(frameEl);
    }, rnd(14000, 24000));
  }

  function boot(frameEl, pageEl) {
    if (!frameEl) return;
    sfx.open();
    if (calm()) return;
    frameEl.classList.remove('cp-boot', 'cp-closing');
    void frameEl.offsetWidth;
    frameEl.classList.add('cp-boot');
    setTimeout(function () {
      frameEl.classList.remove('cp-boot');
    }, 620);
    if (pageEl) {
      setTimeout(function () {
        rise(pageEl);
      }, 130);
    }
  }

  function setMotion(mode, frameEl) {
    motionMode = mode === 'reduced' ? 'reduced' : 'full';
    document.documentElement.dataset.motion = motionMode;
    if (motionMode === 'reduced') clearTimeout(glitchTimer);
    else if (frameEl) scheduleBurst(frameEl);
  }

  function setSfx(enabled) {
    sfx.on = Boolean(enabled);
    if (sfx.on) sfx.select();
  }

  window.CP2077FX = {
    sfx: sfx,
    calm: calm,
    decode: decode,
    rise: rise,
    burst: burst,
    scheduleBurst: scheduleBurst,
    boot: boot,
    setMotion: setMotion,
    setSfx: setSfx
  };
})();
