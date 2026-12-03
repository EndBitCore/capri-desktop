export function createDeckScroller({ deckWrapEl, deckEl, leftBtn, rightBtn, isReaderOpen }) {
  let target = 0;
  let raf = 0;
  let animating = false;

  const maxScroll = () => Math.max(0, deckEl.scrollWidth - deckEl.clientWidth);
  const clamp = x => Math.max(0, Math.min(maxScroll(), x));

  function isReducedMotion() {
    if (document.documentElement.dataset.motion === 'reduced') return true;
    return matchMedia('(prefers-reduced-motion: reduce)').matches
      && document.documentElement.dataset.motion !== 'full';
  }

  function cardStep() {
    const card = deckEl.querySelector('.ct-card');
    if (!card) return 125;
    const style = getComputedStyle(deckEl);
    const gap = parseFloat(style.columnGap || style.gap) || 7;
    return Math.max(40, card.offsetWidth + gap);
  }

  function updateArrows() {
    const max = maxScroll();
    const pos = deckEl.scrollLeft;
    leftBtn.disabled = max <= 1 || pos <= 1;
    rightBtn.disabled = max <= 1 || pos >= max - 1;
  }

  function stopAnim() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    animating = false;
  }

  function stepTick() {
    if (!animating) return;
    target = clamp(target);
    const before = deckEl.scrollLeft;
    const diff = target - before;
    if (Math.abs(diff) <= 1.2 || isReducedMotion()) {
      deckEl.scrollLeft = target;
      stopAnim();
      updateArrows();
      return;
    }
    const delta = Math.sign(diff) * Math.max(1, Math.abs(diff) * 0.24);
    deckEl.scrollLeft = before + delta;
    if (Math.abs(deckEl.scrollLeft - before) < 0.05) {
      deckEl.scrollLeft = target;
      stopAnim();
      updateArrows();
      return;
    }
    updateArrows();
    raf = requestAnimationFrame(stepTick);
  }

  function scrollToTarget(nextTarget, immediate = false) {
    target = clamp(nextTarget);
    if (immediate || isReducedMotion()) {
      stopAnim();
      deckEl.scrollLeft = target;
      updateArrows();
      return;
    }
    if (!animating) {
      animating = true;
      raf = requestAnimationFrame(stepTick);
    }
  }

  function snapToColumn(rawTarget) {
    const step = cardStep();
    const max = maxScroll();
    if (rawTarget >= max - step * 0.35) return max;
    if (rawTarget <= step * 0.35) return 0;
    return Math.round(rawTarget / step) * step;
  }

  function stepPages(dir) {
    const step = cardStep();
    const cols = Math.max(1, Math.floor(deckEl.clientWidth / step) - 1);
    const base = animating ? target : deckEl.scrollLeft;
    scrollToTarget(snapToColumn(base + dir * cols * step));
  }

  function bindArrow(btn, dir) {
    let holdTimer = 0;
    let repeatTimer = 0;
    const stopHold = () => {
      clearTimeout(holdTimer);
      clearInterval(repeatTimer);
      holdTimer = 0;
      repeatTimer = 0;
    };
    btn.addEventListener('pointerdown', event => {
      if (event.button !== 0 || btn.disabled) return;
      event.preventDefault();
      stepPages(dir);
      stopHold();
      holdTimer = setTimeout(() => {
        repeatTimer = setInterval(() => {
          if (btn.disabled) { stopHold(); return; }
          stepPages(dir);
        }, 160);
      }, 320);
    });
    for (const evt of ['pointerup', 'pointercancel', 'pointerleave']) {
      btn.addEventListener(evt, stopHold);
    }
    btn.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        stepPages(dir);
      }
    });
  }

  bindArrow(leftBtn, -1);
  bindArrow(rightBtn, 1);

  deckEl.addEventListener('pointerdown', event => {
    if (event.target === deckEl) {
      stopAnim();
      target = deckEl.scrollLeft;
    }
  });

  deckEl.addEventListener('scroll', () => {
    if (!animating) target = deckEl.scrollLeft;
    updateArrows();
  }, { passive: true });

  deckWrapEl.addEventListener('wheel', event => {
    if (isReaderOpen?.() || maxScroll() <= 1) return;
    const scale = event.deltaMode === 1 ? 36 : event.deltaMode === 2 ? deckEl.clientWidth * 0.85 : 1;
    const dx = event.deltaX * scale;
    const dy = event.deltaY * scale;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const primary = horizontal ? dx : dy;
    if (!primary) return;
    event.preventDefault();

    const base = animating ? target : deckEl.scrollLeft;
    const isDiscrete = !horizontal && Math.abs(primary) >= 40 && !event.shiftKey;
    if (isDiscrete) {
      const step = cardStep();
      const notches = Math.max(1, Math.min(3, Math.round(Math.abs(primary) / 100) || 1));
      scrollToTarget(snapToColumn(base + Math.sign(primary) * notches * step));
    } else {
      scrollToTarget(base + primary * 1.15);
    }
  }, { passive: false });

  new ResizeObserver(updateArrows).observe(deckEl);

  return {
    updateArrows,
    reset() {
      stopAnim();
      deckEl.scrollLeft = 0;
      target = 0;
      updateArrows();
    },
    restore(prevScrollLeft) {
      stopAnim();
      deckEl.scrollLeft = clamp(prevScrollLeft);
      target = deckEl.scrollLeft;
      updateArrows();
    },
    ensureCardVisible(cardEl) {
      if (!cardEl || maxScroll() <= 1) return;
      const deckRect = deckEl.getBoundingClientRect();
      const cardRect = cardEl.getBoundingClientRect();
      const pad = 4;
      const base = animating ? target : deckEl.scrollLeft;
      if (cardRect.left < deckRect.left + pad) {
        scrollToTarget(base - (deckRect.left + pad - cardRect.left));
      } else if (cardRect.right > deckRect.right - pad) {
        scrollToTarget(base + (cardRect.right - (deckRect.right - pad)));
      }
    },
  };
}
