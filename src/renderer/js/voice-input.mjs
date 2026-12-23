// A short history of measured microphone levels, shared by both chat surfaces.
export function createVoiceInput(host, cancel, { stopControl } = {}) {
  const surface = document.createElement('div');
  surface.className = 'voice-input';
  surface.setAttribute('aria-hidden', 'true');
  const wave = document.createElement('div');
  wave.className = 'voice-input__wave';
  wave.setAttribute('aria-hidden', 'true');
  const bars = Array.from({ length: stopControl ? 24 : 48 }, () => {
    const bar = document.createElement('i'); wave.append(bar); return bar;
  });
  let stop = stopControl, clock, timer;
  if (stopControl) {
    const meta = document.createElement('span');
    meta.className = 'voice-input__recording';
    const label = document.createElement('span');
    label.textContent = 'REC';
    clock = document.createElement('time');
    clock.textContent = '00:00';
    clock.setAttribute('aria-hidden', 'true');
    meta.append(label, clock);
    const frame = document.createElement('div');
    frame.className = 'voice-input__frame';
    frame.append(meta, wave);
    surface.append(frame);
    surface.classList.add('voice-input--toolbar-stop');
  } else {
    stop = document.createElement('button');
    stop.className = 'voice-input__cancel'; stop.type = 'button';
    stop.title = stop.ariaLabel = 'Завершить запись';
    const square = document.createElement('span'); square.className = 'panel__stop-square'; square.setAttribute('aria-hidden', 'true');
    stop.append(square);
    stop.onclick = event => { event.stopPropagation(); cancel(); };
    surface.append(wave, stop);
  }
  host.append(surface);
  let active = false, previousFocus = null, last = -Infinity;
  const samples = Array(bars.length).fill(0), inertBefore = new Map();
  const clear = () => { samples.fill(0); bars.forEach(bar => {
    bar.style.setProperty('--voice-scale', '.06');
    bar.classList.remove('voice-peak');
  }); };
  (stopControl ? host : surface).addEventListener('keydown', event => {
    if (active && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
  });
  clear(); surface.inert = true;
  return {
    setActive(next) {
      next = Boolean(next); if (next === active) return;
      active = next;
      if (clock) {
        clearInterval(timer);
        if (next) {
          const startedAt = performance.now();
          clock.textContent = '00:00';
          timer = setInterval(() => {
            const seconds = Math.floor((performance.now() - startedAt) / 1000);
            clock.textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
          }, 250);
        }
      }
      if (next) previousFocus = document.activeElement;
      host.classList.toggle('voice-mode', next);
      surface.inert = !next; surface.setAttribute('aria-hidden', String(!next));
      // Only the input and send button should become inert in the overlay.
      const covered = host.classList.contains('panel__chat')
        ? host.querySelectorAll('.panel__input, .panel__send')
        : [...host.children].filter(child => child !== surface && (!host.classList.contains('composer') || child.matches('.composer__field')));
      for (const child of covered) {
        if (next) { inertBefore.set(child, child.inert); child.inert = true; }
        else { child.inert = inertBefore.get(child) || false; }
      }
      if (next) stop.focus({ preventScroll: true });
      else { inertBefore.clear(); clear(); if (previousFocus?.isConnected && previousFocus !== document.body) previousFocus.focus({ preventScroll: true }); }
    },
    level(value) {
      if (!active || performance.now() - last < 45) return;
      last = performance.now();
      const amplitude = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
      samples.shift(); samples.push(amplitude);
      samples.forEach((sample, i) => {
        const height = Math.max(.06, Math.sqrt(sample));
        bars[i].style.setProperty('--voice-scale', String(height));
        if (stopControl) bars[i].classList.toggle('voice-peak', height >= .72);
      });
    },
  };
}
