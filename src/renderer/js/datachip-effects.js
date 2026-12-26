      var interfaceSound = null;
      import('./sound-palette.mjs').then(function (module) { interfaceSound = module.interfaceAudio; module.typingFeedback(document); sfx.boot(); }).catch(function () {});
      var sfx = {
        hover: function () { interfaceSound?.play('hover'); },
        click: function () { interfaceSound?.play('click'); },
        boot: function () { interfaceSound?.play('open'); }
      };

      /* ---- Потусторонний фон ---- */
      var canvas = document.getElementById('liminal-canvas');
      var cctx = canvas.getContext('2d');
      var particles = [];
      var lastFrame = 0;

      function initParticles() {
        var w = canvas.width = canvas.offsetWidth || 1000;
        var h = canvas.height = canvas.offsetHeight || 660;
        var colors = ['rgba(245,22,87,0.19)', 'rgba(38,255,122,0.10)', 'rgba(110,43,255,0.15)'];
        particles = Array.from({ length: 18 }, function (_, i) {
          return {
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 16,
            vy: -7 - Math.random() * 16,
            size: 2 + Math.random() * 6,
            rot: Math.random() * Math.PI,
            vr: (Math.random() - 0.5) * 0.9,
            color: colors[i % colors.length],
            shard: i % 3 === 0
          };
        });
      }

      function drawLiminal(now) {
        if (!document.hidden && document.documentElement.dataset.motion !== 'reduced' && now - lastFrame >= 1000 / 24) {
          var dt = Math.min(0.08, (now - (lastFrame || now)) / 1000);
          lastFrame = now;
          var w = canvas.width;
          var h = canvas.height;
          cctx.clearRect(0, 0, w, h);

          particles.forEach(function (p) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.vr * dt;
            if (p.y < -20) { p.y = h + 20; p.x = Math.random() * w; }
            if (p.x < -20) p.x = w + 20;
            if (p.x > w + 20) p.x = -20;

            cctx.save();
            cctx.translate(p.x, p.y);
            cctx.rotate(p.rot);
            cctx.fillStyle = p.color;
            if (p.shard) {
              cctx.beginPath();
              cctx.moveTo(0, -p.size * 1.4);
              cctx.lineTo(p.size * 0.65, 0);
              cctx.lineTo(0, p.size * 1.4);
              cctx.lineTo(-p.size * 0.65, 0);
              cctx.closePath();
              cctx.fill();
            } else {
              cctx.fillRect(-p.size * 0.4, -p.size * 0.4, p.size * 0.8, p.size * 0.8);
            }
            cctx.restore();
          });
        }
        requestAnimationFrame(drawLiminal);
      }


initParticles();
window.addEventListener('resize', () => {
  const oldWidth = canvas.width, oldHeight = canvas.height;
  canvas.width = canvas.offsetWidth || oldWidth;
  canvas.height = canvas.offsetHeight || oldHeight;
  for (const particle of particles) {
    particle.x *= canvas.width / oldWidth;
    particle.y *= canvas.height / oldHeight;
  }
});
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(drawLiminal);
document.addEventListener('pointerover', e => { if (e.target.closest('button,.tile-card')) sfx.hover(); });
document.addEventListener('click', e => { if (e.target.closest('button,.tile-card')) sfx.click(); });
const windowFrame = document.getElementById('appWindow');
let arrival;
window.chip.onVisibility?.((visible, motion) => {
  document.documentElement.dataset.motion = motion || 'auto';
  arrival?.remove();
  if (!visible || motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  arrival = document.createElement('div');
  arrival.className = 'vault-arrival';
  arrival.setAttribute('aria-hidden', 'true');
  arrival.addEventListener('animationend', event => event.currentTarget.remove(), {once:true});
  windowFrame.append(arrival);
});
