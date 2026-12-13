var audio = {
        on: true,
        ctx: null,
        comp: null,
        master: null,
        last: {},
        ac: function () {
          if (!this.ctx) {
            var AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            try {
              this.ctx = new AudioCtx();
              this.comp = this.ctx.createDynamicsCompressor();
              this.comp.threshold.value = -20;
              this.comp.ratio.value = 5;
              this.master = this.ctx.createGain();
              this.master.gain.value = 0.38;
              this.comp.connect(this.master).connect(this.ctx.destination);
            } catch (e) {
              this.ctx = null;
              return null;
            }
          }
          if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(function () {});
          }
          return this.ctx;
        },
        gate: function (name, ms) {
          var now = performance.now();
          if (now - (this.last[name] || 0) < ms) return false;
          this.last[name] = now;
          return true;
        },
        tone: function (opts) {
          if (!this.on) return;
          var ctx = this.ac();
          if (!ctx) return;
          var type = opts.type || 'sine';
          var f0 = opts.f0 || 660;
          var f1 = opts.f1 !== undefined ? opts.f1 : f0;
          var dur = opts.dur || 0.08;
          var vol = opts.vol || 0.04;
          var at = opts.at || 0;
          var attack = opts.attack || 0.008;
          var t = ctx.currentTime + at;

          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          var lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = opts.filter || 3200;

          osc.type = type;
          osc.frequency.setValueAtTime(f0, t);
          if (f1 !== f0) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
          }

          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(vol, t + attack);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

          osc.connect(lp).connect(gain).connect(this.comp);
          osc.start(t);
          osc.stop(t + dur + 0.02);
        },
        hover: function () {
          if (!this.on || !this.gate('hover', 65)) return;
          this.tone({ type: 'sine', f0: 1180, f1: 1420, dur: 0.036, vol: 0.014, attack: 0.005, filter: 2400 });
        },
        select: function () {
          if (!this.on || !this.gate('act', 55)) return;
          this.tone({ type: 'triangle', f0: 520, f1: 780, dur: 0.065, vol: 0.045, filter: 2600 });
          this.tone({ type: 'sine', f0: 1040, dur: 0.055, vol: 0.028, at: 0.025, filter: 3000 });
        },
        swap: function () {
          if (!this.on || !this.gate('swap', 120)) return;
          this.tone({ type: 'sine', f0: 440, f1: 660, dur: 0.09, vol: 0.045 });
          this.tone({ type: 'sine', f0: 880, f1: 587, dur: 0.11, vol: 0.04, at: 0.055 });
        },
        translate: function () {
          if (!this.on || !this.gate('tr', 180)) return;
          this.tone({ type: 'sine', f0: 523.25, dur: 0.14, vol: 0.035, at: 0 });
          this.tone({ type: 'sine', f0: 659.25, dur: 0.15, vol: 0.032, at: 0.045 });
          this.tone({ type: 'sine', f0: 783.99, dur: 0.18, vol: 0.03, at: 0.09 });
        },
        copy: function () {
          if (!this.on || !this.gate('copy', 120)) return;
          this.tone({ type: 'sine', f0: 880, dur: 0.07, vol: 0.045 });
          this.tone({ type: 'sine', f0: 1318.5, dur: 0.11, vol: 0.045, at: 0.05 });
        },
        toggle: function (on) {
          if (!this.on && !on) return;
          var was = this.on;
          this.on = true;
          if (on) {
            this.tone({ type: 'sine', f0: 480, f1: 920, dur: 0.09, vol: 0.045 });
          } else {
            this.tone({ type: 'sine', f0: 760, f1: 380, dur: 0.09, vol: 0.04 });
          }
          this.on = was;
        }
      };

