/** Only capture left clicks after movement, preserving native double clicks. */
export function installMiddleWindowDrag(mf, brand = '.bar-brand', middle = true) {
  let drag = null;
  let frame = 0;
  let latest = null;

  const flush = () => {
    frame = 0;
    if (drag && latest) mf.move(latest);
  };
  const stop = () => {
    const pointerId=drag?.id;
    drag = null;
    latest = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    document.body.classList.remove('moving-settings-window');
    if(pointerId!==undefined && document.documentElement.hasPointerCapture(pointerId))document.documentElement.releasePointerCapture(pointerId);
  };
  document.addEventListener('pointerdown', event => {
    if (event.target.closest('input, #file-preview[open]')) return;
    const title = event.button === 0 && event.target.closest(brand) && !event.target.closest('button,input,a');
    if ((!title && (!middle || event.button !== 1)) || drag || document.body.classList.contains('workspace-expanded') || document.body.classList.contains('workspace-transitioning')) return;
    if (!title) event.preventDefault();
    drag = { title, id: event.pointerId, originX: event.screenX, originY: event.screenY, startX: window.screenX, startY: window.screenY };
    if (!title) document.documentElement.setPointerCapture(event.pointerId);
  }, true);
  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if(event.buttons===0){stop();return;}
    if (drag.title && !latest) {
      if (Math.hypot(event.screenX-drag.originX,event.screenY-drag.originY)<4) return;
      document.documentElement.setPointerCapture(event.pointerId);
    }
    document.body.classList.add('moving-settings-window');
    latest = { ...drag, screenX: event.screenX, screenY: event.screenY };
    if (!frame) frame = requestAnimationFrame(flush);
  }, true);
  const end = event => { if (!drag || event?.pointerId === undefined || event.pointerId === drag.id) {if(drag&&latest)mf.move(latest);stop();} };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
  document.documentElement.addEventListener('lostpointercapture',end);
  document.addEventListener('auxclick',event=>{if(middle && event.button===1)event.preventDefault();},true);
  window.addEventListener('blur', () => stop());
  return stop;
}

// Pointer hardware can deliver several hundred updates per second. Submit
// only the last bounds per frame, including a final move before pointerup.
export function frameResize(send) {
  let frame = null, pending = null;
  function flush() {
    frame = null;
    const bounds = pending;
    pending = null;
    if (bounds) send(bounds);
  }
  return {
    push(bounds) {
      pending = bounds;
      if (frame === null) frame = requestAnimationFrame(flush);
    },
    finish() {
      if (frame !== null) cancelAnimationFrame(frame);
      flush();
    }
  };
}
