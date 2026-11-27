// Pointer gestures shared by the main navigation and settings. Inputs retain native editing.
export function dragSurface(node, { axis = 'x', scroll = node } = {}) {
  let gesture = null, suppressClick = false;
  node.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('input,textarea,select,a,[contenteditable=true],.native-range,.cp-sel,.switch')) return;
    if (scroll !== node && event.target.closest('button')) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, left: scroll.scrollLeft, top: scroll.scrollTop, moved: false };
  });
  node.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const vertical = axis === 'y' || (axis === 'auto' && node.scrollHeight > node.clientHeight + 2);
    const delta = vertical ? dy : dx;
    if (!gesture.moved && Math.abs(delta) < 6) return;
    if (!gesture.moved) { node.setPointerCapture(event.pointerId); gesture.moved = true; node.classList.add('is-dragging'); }
    event.preventDefault();
    scroll.scrollLeft = gesture.left - dx; scroll.scrollTop = gesture.top - dy;
  });
  const finish = event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const current = gesture; gesture = null;
    node.classList.remove('is-dragging');
    if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId);
    if (!current.moved) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
  };
  node.addEventListener('pointerup', finish);
  node.addEventListener('pointercancel', finish);
  node.addEventListener('lostpointercapture', finish);
  node.addEventListener('click', event => { if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
}

function circularTabs(node, stepPage) {
  let gesture = null, suppressClick = false;
  const position = (wheel, phase) => {
    const buttons = [...wheel.querySelectorAll('.tab')], count = buttons.length;
    for (const button of buttons) {
      const offset = Number(button.dataset.index) - Number(wheel.dataset.current) + phase;
      const slot = ((offset + count / 2) % count + count) % count - count / 2;
      button.style.setProperty('--slot', slot);
    }
  };
  node.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('.key')) return;
    const wheel = node.querySelector('.tab-wheel');
    if (!wheel) return;
    gesture = { id: event.pointerId, x: event.clientX, wheel, width: wheel.clientWidth / 3, phase: 0, moved: false };
  });
  node.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const delta = event.clientX - gesture.x;
    if (!gesture.moved && Math.abs(delta) < 6) return;
    if (!gesture.moved) { node.setPointerCapture(event.pointerId); node.classList.add('is-dragging'); gesture.moved = true; }
    event.preventDefault();
    gesture.phase = delta / gesture.width;
    position(gesture.wheel, gesture.phase);
  });
  const finish = event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const current = gesture; gesture = null; node.classList.remove('is-dragging');
    if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId);
    if (!current.moved) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
    const step = event.type === 'pointerup' ? -Math.round(current.phase) : 0;
    position(current.wheel, -step);
    if (step) stepPage(step);
  };
  node.addEventListener('pointerup', finish);
  node.addEventListener('pointercancel', finish);
  node.addEventListener('lostpointercapture', finish);
  node.addEventListener('click', event => { if (suppressClick) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
}

export function installWorkspaceGestures(stepPage) {
  circularTabs(document.getElementById('tabs'), stepPage);
  const nav = document.getElementById('settings-sections');
  dragSurface(nav, { axis: 'auto' });
  for (const scroller of [nav, document.getElementById('settings-h-primary'), document.getElementById('settings-h-secondary')].filter(Boolean)) {
    scroller.addEventListener('wheel', event => {
      if (scroller.scrollWidth <= scroller.clientWidth) return;
      scroller.scrollLeft += event.deltaX || event.deltaY;
      event.preventDefault();
    }, { passive: false });
  }
  // Resolve arrows again after each save: their rows are rebuilt from the saved state.
  const arrows = '.native-range-step,.cp-arr,.tabs .key';
  const frame = document.querySelector('.frame');
  let delay = 0, repeat = 0, pointer = null;
  const stop = () => {
    clearTimeout(delay); clearInterval(repeat);
    if (pointer !== null && frame.hasPointerCapture(pointer)) frame.releasePointerCapture(pointer);
    pointer = null;
  };
  frame.addEventListener('pointerdown', event => {
    const button = event.target.closest(arrows);
    if (event.button !== 0 || !button || button.disabled) return;
    stop();
    const owner = button.closest('[id]'), index = [...owner.querySelectorAll(arrows)].indexOf(button);
    delay = setTimeout(() => {
      pointer = event.pointerId; frame.setPointerCapture(pointer);
      const step = () => { const current = owner.querySelectorAll(arrows)[index]; if (!current || current.disabled) return stop(); current.click(); };
      repeat = setInterval(step, button.matches('.key') ? 280 : 130); step();
    }, 360);
  });
  window.addEventListener('pointerup', stop, true);
  window.addEventListener('pointercancel', stop, true);
  window.addEventListener('blur', stop);
}
