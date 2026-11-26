/* ==========================================================================
   CapriFX — Web Audio синтезатор, переходы и ручной 24fps «Импульс Капри»
   ========================================================================== */
(function () {
  'use strict';

  var motionMode = 'full';

  function calm() {
    return motionMode === 'reduced';
  }

  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }

  /* ---- Web Audio API синтезатор (по мотивам src/renderer/js/cpfx.js) ---- */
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
        this.master.gain.value = 0.42;
        this.comp.connect(this.master).connect(this.ctx.destination);
        var n = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, n, n);
        var d = this.noiseBuf.getChannelData(0);
        for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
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
    var vol = opts.vol || 0.05;
    var at = opts.at || 0;
    var attack = opts.attack || 0.003;
    var filter = opts.filter || 0;

    var t = ctx.currentTime + at;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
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
    var vol = opts.vol || 0.035;
    var f0 = opts.f0 || 3000;
    var f1 = opts.f1 !== undefined ? opts.f1 : f0;
    var q = opts.q || 1.2;
    var at = opts.at || 0;
    var t = ctx.currentTime + at;

    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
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
    this.tone({ type: 'square', f0: 2100, f1: 2450, dur: 0.022, vol: 0.015, filter: 4800 });
  };

  Sfx.prototype.click = function () {
    if (!this.on || !this.gate('act', 65)) return;
    this.tone({ type: 'square', f0: 1450, f1: 780, dur: 0.045, vol: 0.045, filter: 4200 });
    this.tone({ type: 'sine', f0: 2700, dur: 0.028, vol: 0.03, at: 0.018 });
  };

  Sfx.prototype.select = function () {
    if (!this.on || !this.gate('act', 65)) return;
    this.tone({ type: 'square', f0: 1200, dur: 0.03, vol: 0.04, filter: 4000 });
    this.tone({ type: 'square', f0: 1850, dur: 0.04, vol: 0.04, at: 0.035, filter: 4000 });
  };

  Sfx.prototype.toggle = function (on) {
    if (!this.on || !this.gate('act', 65)) return;
    if (on) {
      this.tone({ type: 'sine', f0: 540, f1: 1380, dur: 0.08, vol: 0.06 });
      this.tone({ type: 'square', f0: 1960, dur: 0.032, vol: 0.03, at: 0.06, filter: 5000 });
    } else {
      this.tone({ type: 'sine', f0: 1120, f1: 420, dur: 0.085, vol: 0.055 });
    }
  };

  Sfx.prototype.step = function (dir) {
    if (!this.on || !this.gate('act', 65)) return;
    var d = dir === undefined ? 1 : dir;
    this.tone({ type: 'triangle', f0: d > 0 ? 1560 : 1280, f1: d > 0 ? 2040 : 940, dur: 0.038, vol: 0.05 });
  };

  Sfx.prototype.tick = function () {
    if (!this.on || !this.gate('tick', 70)) return;
    this.tone({ type: 'square', f0: 2950, dur: 0.012, vol: 0.025, filter: 5600 });
  };

  Sfx.prototype.tab = function () {
    if (!this.on) return;
    this.noise({ dur: 0.09, vol: 0.045, f0: 3800, f1: 800, q: 2.2 });
    this.tone({ type: 'square', f0: 1980, dur: 0.03, vol: 0.035, at: 0.06, filter: 4800 });
  };

  Sfx.prototype.open = function () {
    if (!this.on || !this.gate('open', 360)) return;
    this.tone({ type: 'sawtooth', f0: 110, f1: 760, dur: 0.22, vol: 0.06, attack: 0.008, filter: 2600 });
    this.tone({ type: 'sine', f0: 1180, dur: 0.14, vol: 0.045, at: 0.22 });
  };

  Sfx.prototype.impulse = function () {
    if (!this.on) return;
    for (var i = 0; i < 3; i++) {
      this.noise({ dur: rnd(0.015, 0.04), vol: rnd(0.025, 0.045), f0: rnd(1400, 6200), q: rnd(2, 5), at: i * 0.04 });
    }
    this.tone({ type: 'sawtooth', f0: 980, f1: 180, dur: 0.18, vol: 0.055, filter: 2800 });
  };

  var sfx = new Sfx();

  /* ---- Каскадное всплытие блоков ---- */
  function rise(container) {
    if (!container || calm()) return;
    var items = container.querySelectorAll('.home-plate, .home-brain-tile, .c-row, .timer-dial, .memory-note, .chat-msg, .mood-panel');
    Array.prototype.slice.call(items, 0, 18).forEach(function (el, idx) {
      el.classList.remove('capri-rise');
      el.style.setProperty('--i', String(idx));
      void el.offsetWidth;
      el.classList.add('capri-rise');
      el.addEventListener('animationend', function onEnd() {
        el.classList.remove('capri-rise');
        el.removeEventListener('animationend', onEnd);
      });
    });
  }

  /* ---- Запуск окна ---- */
  function boot(windowEl, activePageEl) {
    if (!windowEl) return;
    sfx.open();
    if (calm()) return;
    windowEl.classList.remove('is-booting');
    void windowEl.offsetWidth;
    windowEl.classList.add('is-booting');
    setTimeout(function () {
      windowEl.classList.remove('is-booting');
    }, 480);
    if (activePageEl) {
      setTimeout(function () { rise(activePageEl); }, 110);
    }
  }

  /* ---- Ручной 24fps «Импульс Капри» (малиновая молния + осколки без мусора) ---- */
  function strike(hostEl) {
    if (!hostEl) return;
    sfx.impulse();
    if (calm()) return;

    var w = hostEl.clientWidth;
    var h = hostEl.clientHeight;
    if (!w || !h) return;

    var canvas = document.createElement('canvas');
    canvas.className = 'capri-fx-canvas';
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    hostEl.appendChild(canvas);

    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    var palette = ['#F51657', '#F51657', '#26FF7A', '#6E2BFF', '#F8EEF3'];
    var cx = rnd(w * 0.28, w * 0.72);
    var cy = rnd(h * 0.25, h * 0.65);

    var shards = Array.from({ length: 18 }, function () {
      var a = rnd(0, Math.PI * 2);
      var sp = rnd(240, 640);
      return {
        x: cx, y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        len: rnd(12, 34),
        wid: rnd(3, 8),
        rot: a,
        vr: rnd(-7, 7),
        color: palette[Math.floor(Math.random() * palette.length)]
      };
    });

    function buildBolt(x1, y1, x2, y2) {
      var pts = [{ x: x1, y: y1 }];
      var steps = 9;
      for (var i = 1; i < steps; i++) {
        var t = i / steps;
        pts.push({
          x: x1 + (x2 - x1) * t + rnd(-26, 26),
          y: y1 + (y2 - y1) * t + rnd(-22, 22)
        });
      }
      pts.push({ x: x2, y: y2 });
      return pts;
    }

    var start = performance.now();
    var dur = 360;
    var lastFrame = 0;

    function tick(now) {
      var t = (now - start) / dur;
      if (t >= 1) {
        canvas.remove();
        return;
      }
      if (now - lastFrame < 1000 / 24) {
        requestAnimationFrame(tick);
        return;
      }
      var dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
      lastFrame = now;

      ctx.clearRect(0, 0, w, h);

      /* Малиновая молния из короны в центр */
      if (t < 0.72) {
        var pts = buildBolt(120, 42, cx, cy);
        ctx.save();
        ctx.lineJoin = 'miter';
        ctx.strokeStyle = '#6E2BFF';
        ctx.lineWidth = 6 * (1 - t * 0.6);
        ctx.beginPath();
        pts.forEach(function (p, i) { i ? ctx.lineTo(p.x + 3, p.y + 3) : ctx.moveTo(p.x + 3, p.y + 3); });
        ctx.stroke();

        ctx.strokeStyle = t < 0.25 ? '#26FF7A' : '#F51657';
        ctx.lineWidth = 3.2 * (1 - t * 0.5);
        ctx.beginPath();
        pts.forEach(function (p, i) { i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
        ctx.stroke();
        ctx.restore();
      }

      /* Осколки */
      shards.forEach(function (s) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vr * dt;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.moveTo(-s.len * 0.5, 0);
        ctx.lineTo(0, -s.wid * 0.5);
        ctx.lineTo(s.len * 0.5, 0);
        ctx.lineTo(0, s.wid * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });

      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
  }

  function setMotion(mode) {
    motionMode = mode === 'reduced' ? 'reduced' : 'full';
    document.documentElement.dataset.motion = motionMode;
  }

  function setSfx(on) {
    sfx.on = Boolean(on);
    if (sfx.on) sfx.select();
  }

  window.CapriFX = {
    sfx: sfx,
    calm: calm,
    rise: rise,
    boot: boot,
    strike: strike,
    setMotion: setMotion,
    setSfx: setSfx
  };
})();
