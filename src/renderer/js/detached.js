const grip = document.querySelector('.grip');
let pointer = null, frame = 0;
for (const handle of document.querySelectorAll('[data-edge]')) {
  handle.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary || pointer !== null) return;
    handle.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    window.detached('drag-start',handle.dataset.edge);
  };
  handle.onpointermove = event => {
    if (pointer !== event.pointerId || frame) return;
    frame = requestAnimationFrame(() => {frame = 0;window.detached('drag');});
  };
  const finish = event => {
    if (pointer !== event.pointerId) return;
    pointer = null;
    cancelAnimationFrame(frame);
    frame = 0;
    window.detached(event.type === 'pointerup' ? 'drag-end' : 'drag-cancel');
  };
  handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = finish;
}
grip.onclick = event => { if (event.detail === 0) window.detached('return'); };
grip.ondblclick = () => window.detached('return');
