const controls = new WeakMap();
const enabled = option => option && !option.disabled && !option.closest('optgroup')?.disabled;
let nextId = 0;
let openControl;
let hoveredArrow;
const CLOSE_MS = 160;

const clearArrowHover = () => {
  hoveredArrow?.classList.remove('pointer-hover');
  hoveredArrow = undefined;
};
document.addEventListener('pointermove', event => {
  const arrow = document.elementFromPoint(event.clientX, event.clientY)?.closest('.cp-arr');
  if (arrow === hoveredArrow) return;
  clearArrowHover();
  hoveredArrow = arrow;
  hoveredArrow?.classList.add('pointer-hover');
}, true);
document.addEventListener('pointerout', event => { if (!event.relatedTarget) clearArrowHover(); }, true);
window.addEventListener('blur', clearArrowHover);

export function closeDropdown() {
  openControl?.close();
}

export function refreshDropdown(select) {
  controls.get(select)?.sync();
}

export function refreshOpenDropdown() {
  openControl?.sync();
}

export function enhanceDropdown(select, sounds) {
  if (!controls.has(select)) controls.set(select, createDropdown(select, sounds));
  controls.get(select).sync();
}

function createDropdown(select, sounds) {
  const box = document.createElement('div');
  box.className = 'cp-sel';
  select.replaceWith(box);
  select.classList.add('capri-select-source');

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'capri-select-trigger';
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-expanded', 'false');
  const value = document.createElement('span');
  const chevron = document.createElement('i');
  chevron.setAttribute('aria-hidden', 'true');
  trigger.append(value, chevron);

  const list = document.createElement('div');
  list.id = `capri-listbox-${++nextId}`;
  list.className = 'capri-popup-surface capri-listbox';
  list.popover = 'manual';
  list.setAttribute('role', 'listbox');
  trigger.setAttribute('aria-controls', list.id);
  const pips = document.createElement('div');
  pips.className = 'cp-pips';
  pips.setAttribute('aria-hidden', 'true');

  let highlighted = -1;
  let prefix = '';
  let lastLetter = 0;
  let optionsKey = '';
  let listeners;
  let closeTimer;
  const controller = { close, sync };
  const options = () => [...select.options];
  const available = () => options().flatMap((option, index) => enabled(option) ? [index] : []);

  function commit(index) {
    if (select.matches(':disabled') || !enabled(select.options[index]) || index === select.selectedIndex) return;
    select.selectedIndex = index;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    sync();
  }

  function step(direction) {
    const choices = available();
    const current = choices.indexOf(select.selectedIndex);
    if (choices.length < 2) return;
    const index = current < 0 ? (direction > 0 ? 0 : choices.length - 1) : (current + direction + choices.length) % choices.length;
    commit(choices[index]);
    sounds.step(direction);
  }

  const arrow = direction => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `cp-arr ${direction < 0 ? 'l' : 'r'}`;
    button.tabIndex = -1;
    button.setAttribute('aria-hidden', 'true');
    button.onclick = () => { closeDropdown(); step(direction); };
    return button;
  };
  const arrows = [arrow(-1), arrow(1)];
  box.append(arrows[0], select, trigger, arrows[1], pips);

  function close({ restoreFocus = false } = {}) {
    if (openControl !== controller) return;
    openControl = undefined;
    listeners.abort();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    prefix = '';
    optionsKey = '';
    if (restoreFocus) trigger.focus({ preventScroll: true });
    const reduced = document.documentElement.dataset.motion === 'reduced'
      || (!document.documentElement.dataset.motion && matchMedia('(prefers-reduced-motion: reduce)').matches);
    clearTimeout(closeTimer);
    if (reduced) finishClose();
    else {
      list.classList.add('is-closing');
      closeTimer = setTimeout(finishClose, CLOSE_MS);
    }
  }

  function finishClose() {
    list.hidePopover();
    list.remove();
    list.classList.remove('is-closing');
  }

  function position() {
    if (!trigger.isConnected || !trigger.getClientRects().length || trigger.disabled) return close();
    const anchor = box.getBoundingClientRect();
    const gutter = 12;
    const width = Math.min(Math.max(anchor.width, 160), innerWidth - gutter * 2);
    list.style.width = `${width}px`;
    const below = innerHeight - anchor.bottom - gutter;
    const above = anchor.top - gutter;
    const preferredHeight = Math.min(list.scrollHeight, 284);
    const upwards = below < preferredHeight && above > below;
    const maxHeight = Math.min(284, Math.max(0, upwards ? above : below) - 5);
    if (maxHeight < 24) return close();
    list.style.maxHeight = `${maxHeight}px`;
    list.style.left = `${Math.max(gutter, Math.min(anchor.left, innerWidth - width - gutter))}px`;
    list.style.top = `${upwards ? anchor.top - list.offsetHeight - 5 : anchor.bottom + 5}px`;
  }

  function highlight(index) {
    highlighted = index;
    const active = list.children[index];
    for (const row of list.children) row.classList.toggle('is-active', row === active);
    if (active) {
      trigger.setAttribute('aria-activedescendant', active.id);
      active.scrollIntoView({ block: 'nearest' });
    } else trigger.removeAttribute('aria-activedescendant');
  }

  function sync() {
    const choices = options();
    const selected = select.selectedOptions[0];
    const associatedLabel = select.labels?.[0];
    const labelText = associatedLabel && [...associatedLabel.childNodes]
      .filter(node => node !== box).map(node => node.textContent).join(' ').trim();
    const label = select.getAttribute('aria-label') || labelText
      || select.closest('.field')?.querySelector(':scope > span')?.textContent.trim();
    if (select.hasAttribute('aria-labelledby')) trigger.setAttribute('aria-labelledby', select.getAttribute('aria-labelledby'));
    trigger.setAttribute('aria-label', label || (document.documentElement.lang === 'ru' ? 'Выбор значения' : 'Choose a value'));
    value.textContent = selected?.label || '—';
    trigger.title = selected?.label || '';
    trigger.disabled = select.matches(':disabled') || !choices.some(enabled);
    box.classList.toggle('is-off', trigger.disabled);
    box.hidden = select.hidden;
    const short = select.id !== 'api-provider' && !select.closest('.engine-controls') && choices.length >= 2 && choices.length <= 8;
    box.classList.toggle('has-pips', short);
    const canStep = choices.filter(enabled).length >= 2;
    for (const button of arrows) button.disabled = trigger.disabled || !canStep;
    const pipCount = short ? choices.length : 0;
    if (pips.children.length !== pipCount) pips.replaceChildren(...Array.from({ length: pipCount }, () => document.createElement('i')));
    [...pips.children].forEach((pip, index) => pip.classList.toggle('on', index === select.selectedIndex));
    if (openControl !== controller) return;
    if (box.hidden || trigger.disabled || !trigger.getClientRects().length) return close();
    list.setAttribute('aria-label', trigger.getAttribute('aria-label'));
    const key = JSON.stringify(choices.map(option => [option.label, enabled(option), option.selected, option.dataset.access]));
    if (key === optionsKey) return;
    optionsKey = key;
    list.replaceChildren(...choices.map((option, index) => {
      const row = document.createElement('div');
      row.id = `${list.id}-${index}`;
      row.textContent = option.label;
      if (option.dataset.access) row.dataset.access = option.dataset.access;
      if (option.dataset.meta) {
        const detail = document.createElement('small');
        detail.textContent = option.dataset.meta;
        row.append(detail);
      }
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      row.setAttribute('aria-disabled', String(!enabled(option)));
      row.addEventListener('pointerdown', event => event.preventDefault());
      row.addEventListener('click', () => { if (enabled(option)) { close({ restoreFocus: true }); commit(index); } });
      return row;
    }));
    position();
    if (openControl === controller) highlight(enabled(choices[highlighted]) ? highlighted : available()[0]);
  }

  function open(index = select.selectedIndex) {
    closeDropdown();
    if (trigger.disabled) return;
    clearTimeout(closeTimer);
    list.classList.remove('is-closing');
    highlighted = index;
    openControl = controller;
    listeners = new AbortController();
    const { signal } = listeners;
    document.body.append(list);
    if (!list.matches(':popover-open')) list.showPopover();
    trigger.setAttribute('aria-expanded', 'true');
    sounds.click();
    document.addEventListener('pointerdown', event => {
      if (!list.contains(event.target) && !box.contains(event.target)) close();
    }, { capture: true, signal });
    document.addEventListener('scroll', event => { if (event.target !== list) close(); }, { capture: true, signal });
    document.addEventListener('focusin', event => { if (!box.contains(event.target) && !list.contains(event.target)) close(); }, { signal });
    window.addEventListener('resize', position, { signal });
    window.addEventListener('blur', () => close(), { signal });
    sync();
  }

  trigger.onclick = () => openControl === controller ? close() : open();
  trigger.onkeydown = event => {
    const { key, ctrlKey, metaKey, altKey } = event;
    const opened = openControl === controller;
    const choices = available();
    const first = choices[0], last = choices.at(-1);
    if (key === 'Tab') { close(); return; }
    if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) {
      const current = choices.indexOf(highlighted);
      const offset = key === 'ArrowUp' ? -1 : 1;
      const index = key === 'Home' ? first : key === 'End' ? last
        : opened ? choices[Math.min(choices.length - 1, Math.max(0, current + offset))]
          : select.selectedIndex >= 0 ? select.selectedIndex : offset < 0 ? last : first;
      if (opened) highlight(index); else open(index);
    } else if (opened && (key === 'Enter' || key === ' ')) {
      const index = highlighted;
      close({ restoreFocus: true });
      commit(index);
    } else if (opened && key === 'Escape') close({ restoreFocus: true });
    else if (key.length === 1 && key.trim() && !ctrlKey && !metaKey && !altKey && !event.isComposing) {
      if (!opened) open();
      const letter = key.toLocaleLowerCase();
      const now = performance.now();
      prefix = now - lastLetter < 650 && prefix !== letter ? prefix + letter : letter;
      lastLetter = now;
      const start = choices.indexOf(highlighted);
      const ordered = prefix.length === 1 ? choices.slice(start + 1).concat(choices.slice(0, start + 1)) : choices;
      const match = ordered.find(index => select.options[index].label.trim().toLocaleLowerCase().startsWith(prefix));
      if (match !== undefined) highlight(match);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  select.addEventListener('change', sync);
  new MutationObserver(sync).observe(select, { attributes: true, subtree: true, childList: true, characterData: true });
  return controller;
}
