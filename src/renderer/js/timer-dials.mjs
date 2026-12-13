export function renderTimerDials(root,timerParts,onChange=()=>{}) {
 timerParts.h=Math.max(0,Number(timerParts.h)||0)%24;
 const ru=true;
 const timerDialOptions=[['h','ЧАСЫ','HOURS',24],['m','МИНУТЫ','MINUTES',60],['s','СЕКУНДЫ','SECONDS',60]];
 const el=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};
 const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;


  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', ru ? 'Длительность таймера' : 'Timer duration');
  if (root.children.length !== timerDialOptions.length || !root.firstElementChild?.dataset.timerDial) {
    root.replaceChildren(...timerDialOptions.map(([key, , , total], index) => {
      const label = el('small', { id: `${root.id}-label-${index}` });
      const digits = el('span');
      const value = el('output', { id: `${root.id}-value-${index}`, className: 'timer-dial-value' }, digits);
      value.setAttribute('aria-live', 'off');
      const decrease = el('button', { type: 'button', className: 'timer-dial-step' });
      const increase = el('button', { type: 'button', className: 'timer-dial-step' });
      const dial = el('div', { className: 'timer-dial', tabIndex: 0 }, label, decrease, value, increase);
      dial.dataset.timerDial = key;
      dial.setAttribute('role', 'group');
      dial.setAttribute('aria-labelledby', `${label.id} ${value.id}`);
      let roll;
      const change = (delta) => {
        timerParts[key] = (timerParts[key] + delta + total) % total;
        onChange(timerParts);
        renderTimerDials(root,timerParts,onChange);
        roll?.cancel();
        if (!calm()) roll = digits.animate([
          { transform: `translateY(${Math.sign(delta) * 15}px)`, opacity: .5 },
          { transform: 'translateY(0)', opacity: 1 },
        ], { duration: 135, easing: 'ease-out' });
      };
      decrease.onclick = () => change(-1);
      increase.onclick = () => change(1);
      let wheelOffset = 0;
      let lastWheel = 0;
      dial.onwheel = (event) => {
        if (event.deltaY === 0) return;
        event.preventDefault();
        const now = performance.now();
        const direction = Math.sign(event.deltaY);
        if (now - lastWheel > 160 || Math.sign(wheelOffset) !== direction) wheelOffset = 0;
        lastWheel = now;
        wheelOffset += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : 32 * direction;
        if (Math.abs(wheelOffset) < 32) return;
        wheelOffset %= 32;
        change(direction);
      };
      dial.onkeydown = (event) => {
        const delta = ['ArrowDown', 'ArrowRight', '+'].includes(event.key) ? 1
          : ['ArrowUp', 'ArrowLeft', '-'].includes(event.key) ? -1
            : event.key === 'PageUp' ? 10
              : event.key === 'PageDown' ? -10
                : 0;
        if (delta) {
          event.preventDefault();
          change(delta);
          return;
        }
        if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          const target = event.key === 'Home' ? 0 : total - 1;
          if (target !== timerParts[key]) change(target - timerParts[key]);
        }
      };
      return dial;
    }));
  }
  timerDialOptions.forEach(([key, ruTitle, enTitle, total], index) => {
    const dial = root.children[index];
    const title = ru ? ruTitle : enTitle;
    dial.querySelector('small').textContent = title;
    const numberAt = offset => String((timerParts[key] + offset + total) % total).padStart(2, '0');
    dial.querySelector('.timer-dial-value > span').textContent = numberAt(0);
    const buttons = dial.querySelectorAll('.timer-dial-step');
    const previous = numberAt(-1);
    const next = numberAt(1);
    buttons[0].textContent = previous;
    buttons[0].setAttribute('aria-label', ru ? `${title}: предыдущее значение ${previous}` : `${title}: previous value ${previous}`);
    buttons[1].textContent = next;
    buttons[1].setAttribute('aria-label', ru ? `${title}: следующее значение ${next}` : `${title}: next value ${next}`);
  });
  

}