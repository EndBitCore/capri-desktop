// Shared local choice navigation. It never captures keys outside its own menu.
export function interactionMenu(root, { label = 'ВЫБОР' } = {}) {
  root.classList.add('game-choices');
  root.setAttribute('aria-label', label);
  const buttons = [...root.querySelectorAll('button')];
  let selected = Math.max(0, buttons.findIndex(button => button.classList.contains('is-primary')));
  const choose = index => {
    selected = (index + buttons.length) % buttons.length;
    buttons.forEach((button, i) => { button.classList.toggle('choice-selected', i === selected); button.tabIndex = i === selected ? 0 : -1; });
  };
  buttons.forEach((button, i) => {
    button.classList.add('game-choice');
    button.onpointerenter = () => choose(i);
    button.addEventListener('focus', () => choose(i));
  });
  if (buttons.length) choose(selected);
  root.onkeydown = event => {
    if (!buttons.length || event.target.closest('input, textarea, select')) return;
    if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); choose(selected + (event.key === 'ArrowDown' ? 1 : -1)); buttons[selected].focus();
    }
  };
  root.onclick = event => event.stopPropagation();
}
