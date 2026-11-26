(() => {
  const terminal = document.querySelector('.terminal');
  const screen = document.querySelector('.screen');
  const signal = document.querySelector('.signal');
  const filterMap = document.querySelector('#distortion-map');
  const distortion = document.querySelector('#distortion');
  const controls = 'button, a[href], input, textarea, select, label';
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 112;
  const context = canvas.getContext('2d');
  const map = context.createImageData(canvas.width, canvas.height);
  let scale = 0;
  let pointerDown;
  let rangeDrag;
  let ignoreRangeClick = false;
  let hovered;

  for (let y = 0; y < map.height; y++) {
    const v = 2 * y / (map.height - 1) - 1;
    for (let x = 0; x < map.width; x++) {
      const u = 2 * x / (map.width - 1) - 1;
      const pixel = (y * map.width + x) * 4;
      map.data[pixel] = 128 + 83 * u * (v * v + .2 * u * u);
      map.data[pixel + 1] = 128 + 113 * v * (u * u + .07 * v * v);
      map.data[pixel + 3] = 255;
    }
  }
  context.putImageData(map, 0, 0);
  filterMap.setAttribute('href', canvas.toDataURL());
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    scale = Math.min(47, width * .076);
    filterMap.setAttribute('width', width);
    filterMap.setAttribute('height', height);
    distortion.setAttribute('scale', scale);
  }).observe(signal);

  const clamp = (value, max) => Math.max(0, Math.min(value, max));
  const opticsEnabled = () => terminal.dataset.optics === 'on' && scale > 0;

  // feDisplacementMap already maps a displayed pixel to its undistorted source.
  // Sample the same texture here to find the DOM coordinate underneath that pixel.
  function sourcePoint(clientX, clientY, bounds) {
    const x = clamp((clientX - bounds.left) / bounds.width * map.width - .5, map.width - 1);
    const y = clamp((clientY - bounds.top) / bounds.height * map.height - .5, map.height - 1);
    const col = Math.floor(x);
    const row = Math.floor(y);
    const right = Math.min(col + 1, map.width - 1);
    const bottom = Math.min(row + 1, map.height - 1);
    const fractionX = x - col;
    const fractionY = y - row;
    const offset = (i, j) => (j * map.width + i) * 4;
    const sample = channel => {
      const top = map.data[offset(col, row) + channel] * (1 - fractionX) + map.data[offset(right, row) + channel] * fractionX;
      const bottomValue = map.data[offset(col, bottom) + channel] * (1 - fractionX) + map.data[offset(right, bottom) + channel] * fractionX;
      return scale * ((top * (1 - fractionY) + bottomValue * fractionY) / 255 - .5);
    };
    return { x: clientX + sample(0), y: clientY + sample(1) };
  }

  function controlAt(element) {
    const control = element instanceof Element ? element.closest(controls) : null;
    return control && signal.contains(control) ? control : null;
  }

  function hit(event) {
    if (!opticsEnabled()) return null;
    const bounds = signal.getBoundingClientRect();
    const { clientX, clientY } = event;
    if (clientX < bounds.left || clientX >= bounds.right || clientY < bounds.top || clientY >= bounds.bottom) return null;
    const point = sourcePoint(clientX, clientY, bounds);
    return { point, control: controlAt(document.elementFromPoint(point.x, point.y)) };
  }

  function updateHover(control) {
    if (hovered === control) return;
    hovered?.removeAttribute('data-crt-hover');
    hovered = control?.matches(':disabled') ? null : control;
    hovered?.setAttribute('data-crt-hover', '');
    const target = hovered instanceof HTMLLabelElement ? hovered.control : hovered;
    const editable = target?.matches('textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="file"])');
    signal.style.setProperty('--crt-cursor', target ? (editable ? 'text' : 'pointer') : 'auto');
  }

  function updateRange(drag, sourceX) {
    const { input, left, width, min, max, step } = drag;
    const fraction = clamp((sourceX - left) / width, 1);
    const exact = min + fraction * (max - min);
    const value = step ? min + Math.round((exact - min) / step) * step : exact;
    const oldValue = input.value;
    input.value = String(Number(value.toFixed(12)));
    if (input.value !== oldValue) {
      drag.changed = true;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function beginRange(input, event, point) {
    const bounds = input.getBoundingClientRect();
    const style = getComputedStyle(input);
    const thumb = parseFloat(style.getPropertyValue('--thumb-width')) * parseFloat(style.fontSize) || 0;
    rangeDrag = {
      input, id: event.pointerId, left: bounds.left + thumb / 2, width: Math.max(1, bounds.width - thumb),
      min: Number(input.min || 0), max: Number(input.max || 100), step: input.step === 'any' ? 0 : Number(input.step || 1),
    };
    input.focus({ preventScroll: true });
    signal.setPointerCapture(event.pointerId);
    updateRange(rangeDrag, point.x);
  }

  function finishRange(event, cancelled) {
    if (rangeDrag?.id !== event.pointerId) return;
    const drag = rangeDrag;
    rangeDrag = null;
    if (!cancelled) {
      const point = sourcePoint(event.clientX, event.clientY, signal.getBoundingClientRect());
      updateRange(drag, point.x);
    }
    if (drag.changed) drag.input.dispatchEvent(new Event('change', { bubbles: true }));
    ignoreRangeClick = !cancelled;
    if (signal.hasPointerCapture(event.pointerId)) signal.releasePointerCapture(event.pointerId);
  }

  screen.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointerDown = null;
    ignoreRangeClick = false;
    const mapped = hit(event);
    if (!mapped) return;
    const { control, point } = mapped;
    pointerDown = { control, id: event.pointerId };
    if (control?.matches('input[type="range"]:enabled')) {
      event.preventDefault();
      beginRange(control, event, point);
    } else if (control !== controlAt(event.target)) {
      event.preventDefault();
      if (control && !control.matches(':disabled')) (control.control ?? control).focus({ preventScroll: true });
    }
  }, true);

  screen.addEventListener('pointermove', event => {
    if (rangeDrag?.id === event.pointerId) {
      const point = sourcePoint(event.clientX, event.clientY, signal.getBoundingClientRect());
      updateRange(rangeDrag, point.x);
    }
    const control = opticsEnabled() ? hit(event)?.control : controlAt(event.target);
    updateHover(event.pointerType === 'touch' ? null : control ?? null);
  }, true);
  screen.addEventListener('pointerleave', () => updateHover(null));
  screen.addEventListener('pointerup', event => finishRange(event, false), true);
  screen.addEventListener('pointercancel', event => {
    pointerDown = null;
    finishRange(event, true);
  }, true);
  signal.addEventListener('lostpointercapture', event => finishRange(event, true));

  screen.addEventListener('click', event => {
    if (!event.isTrusted || (!event.detail && !event.pointerType) || event.button !== 0) return;
    const down = pointerDown;
    pointerDown = null;
    if (ignoreRangeClick) {
      ignoreRangeClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const mapped = hit(event);
    if (!mapped) return;
    const { control, point } = mapped;
    const movedOff = down && down.id === event.pointerId && down.control !== control;
    if (!movedOff && control === controlAt(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (movedOff || !control || control.matches(':disabled')) return;
    if (control instanceof HTMLSelectElement && typeof control.showPicker === 'function') {
      try { control.showPicker(); return; } catch { /* The native picker may be unavailable for a local file. */ }
    }
    control.dispatchEvent(new MouseEvent('click', {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: point.x, clientY: point.y, detail: event.detail || 1,
      ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey,
    }));
  }, true);
})();
