import { applyTheme } from './themes.mjs';
const host = window.wheel;
const stage = document.getElementById('stage');
const disc = document.getElementById('disc');
const sectors = document.getElementById('sectors');
const svg = document.getElementById('wheel');
const NS = 'http://www.w3.org/2000/svg';
const C = 220, outer = 198, inner = 72;
let actions = [];
let closing = 0;
function polar(angle, radius) { return [C + radius * Math.sin(angle), C - radius * Math.cos(angle)]; }
function draw() {
  sectors.replaceChildren();
  const step = Math.PI * 2 / actions.length;
  actions.forEach((action, index) => {
    const a = index * step - step / 2 + .006;
    const b = (index + 1) * step - step / 2 - .006;
    const [x0,y0] = polar(a,outer), [x1,y1] = polar(b,outer);
    const [x2,y2] = polar(b,inner), [x3,y3] = polar(a,inner);
    const group = document.createElementNS(NS,'g');
    group.classList.add('sector','action'); group.dataset.id = action.id;
    group.style.setProperty('--load', String(index));
    group.style.setProperty('--px', `${Math.sin(index*step)*7}px`);
    group.style.setProperty('--py', `${-Math.cos(index*step)*7}px`);
    const shape = document.createElementNS(NS,'path');
    shape.setAttribute('d', `M${x0} ${y0} A${outer} ${outer} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${inner} ${inner} 0 0 0 ${x3} ${y3} Z`);
    const [tx,ty] = polar(index*step,(outer+inner)/2);
    const label = document.createElementNS(NS,'text'); label.setAttribute('x',tx); label.setAttribute('y',ty-7); label.textContent=action.label;
    const sub = document.createElementNS(NS,'text'); sub.classList.add('sub'); sub.setAttribute('x',tx); sub.setAttribute('y',ty+13); sub.textContent=action.sub;
    group.append(shape,label,sub); sectors.append(group);
  });
}
function close() {
  clearTimeout(closing); stage.classList.remove('on'); stage.classList.add('off');
  closing=setTimeout(() => { host.hide(); stage.classList.remove('off'); }, 280);
}
host.onOpen(({ actions: next, lang, theme, motion }) => {
  clearTimeout(closing); actions=next; applyTheme(theme);
  document.documentElement.dataset.motion=motion === 'reduced' ? 'reduced' : 'full';
  document.documentElement.lang=lang;
  document.getElementById('mode-chip').textContent=lang === 'ru' ? 'БЫСТРЫЕ ДЕЙСТВИЯ' : 'QUICK ACTIONS';
  document.getElementById('control-help').textContent=lang === 'ru' ? 'ESC — ЗАКРЫТЬ' : 'ESC — CLOSE';
  document.getElementById('kind-tag').textContent='READY';
  document.getElementById('count').textContent='CAPRI';
  document.getElementById('hint').textContent=lang === 'ru' ? 'Выбери' : 'Choose';
  document.getElementById('hint2').textContent='';
  draw(); disc.classList.remove('up'); stage.classList.remove('off'); stage.classList.add('on');
});
disc.addEventListener('animationend', event => { if (event.animationName === 'd-in') disc.classList.add('up'); });
svg.addEventListener('pointermove', event => {
  const hot=event.target.closest('.sector');
  for(const sector of sectors.children) sector.classList.toggle('hot',sector===hot);
});
svg.addEventListener('click', event => {
  const id=event.target.closest('.sector')?.dataset.id;
  if (id) { clearTimeout(closing); host.run(id); } else close();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') close();
  const index=Number(event.key)-1;
  if (index >= 0 && index < actions.length) host.run(actions[index].id);
});
