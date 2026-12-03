// A short history of measured microphone levels, shared by both chat surfaces.
export function createVoiceInput(host, cancel) {
  const surface = document.createElement('div');
  surface.className = 'voice-input';
  surface.setAttribute('aria-hidden', 'true');
  const wave = document.createElement('div');
  wave.className = 'voice-input__wave';
  wave.setAttribute('aria-hidden', 'true');
  const bars = Array.from({ length: 48 }, () => {
    const bar = document.createElement('i'); wave.append(bar); return bar;
  });
  const stop = document.createElement('button');
  stop.className = 'voice-input__cancel'; stop.type = 'button';
  stop.title = stop.ariaLabel = 'Завершить запись';
  const square = document.createElement('span'); square.className = 'panel__stop-square'; square.setAttribute('aria-hidden', 'true');
  stop.append(square); surface.append(wave, stop); host.append(surface);
  let active = false, previousFocus = null, last = -Infinity;
  const samples = Array(48).fill(0), inertBefore = new Map();
  const clear = () => { samples.fill(0); bars.forEach(bar => bar.style.setProperty('--voice-scale', '.06')); };
  stop.onclick = event => { event.stopPropagation(); cancel(); };
  surface.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); }
  });
  clear(); surface.inert = true;
  return {
    setActive(next) {
      next = Boolean(next); if (next === active) return;
      active = next;
      if (next) previousFocus = document.activeElement;
      host.classList.toggle('voice-mode', next);
      surface.inert = !next; surface.setAttribute('aria-hidden', String(!next));
      // The desktop recorder replaces only the text field; its toolbar stays usable.
      for (const child of host.children) if (child !== surface && (host.classList.contains('composer') ? child.matches('.composer__field') : !host.classList.contains('panel__chat') || child.matches('.panel__input, .panel__send'))) {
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
      samples.forEach((sample, i) => bars[i].style.setProperty('--voice-scale', String(Math.max(.06, Math.sqrt(sample)))));
    },
  };
}
