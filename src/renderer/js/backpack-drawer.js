// A drawer in Capri's dialogue. Native text drag carries a chip into other applications.
export function createBackpackDrawer(panel, host) {
  const root = panel.el.querySelector('.backpack-drawer');
  const list = root.querySelector('.backpack-drawer__items');
  const rail = root.querySelector('.backpack-drawer__rail');
  const thumb = rail.firstElementChild;
  const status = root.querySelector('.backpack-drawer__status');
  const search = root.querySelector('.backpack-drawer__search');
  document.body.append(root);
  root.classList.add('backpack-floating');
  root.querySelector('.backpack-drawer__brand')?.remove();
  const frame = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  frame.classList.add('data-chip-frame');
  frame.setAttribute('viewBox', '0 0 500 285');
  frame.setAttribute('preserveAspectRatio', 'none');
  frame.setAttribute('aria-hidden', 'true');
  for (const name of ['data-chip-frame__solid', 'data-chip-frame__echo']) {
    const edge = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    edge.setAttribute('class', name);
    edge.setAttribute('d', 'M32 18 L474 4 L496 270 L48 258 L22 280 L26 247 L5 229 L20 214 L9 190 L29 205 Z');
    frame.append(edge);
  }
  root.prepend(frame);
  let placementFrame;
  function placeFloating() {
    if (root.hidden) return;
    const anchor = (panel.el.querySelector('#c-form') || panel.el).getBoundingClientRect();
    const width = root.offsetWidth, height = root.offsetHeight;
    let left = anchor.right - width, top = anchor.top - height - 12;
    if (top < 8) {
      if (anchor.right + width + 12 < innerWidth) { left = anchor.right + 12; top = anchor.top; }
      else if (anchor.left > width + 12) { left = anchor.left - width - 12; top = anchor.top; }
      else top = anchor.bottom + 12;
    }
    root.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - width - 8, left)))}px`;
    root.style.top = `${Math.round(Math.max(8, Math.min(innerHeight - height - 8, top)))}px`;
    placementFrame = requestAnimationFrame(placeFloating);
  }
  root.addEventListener('pointerdown', event => event.stopPropagation());
  root.addEventListener('click', event => event.stopPropagation());
  let items = [], filter = 'all', reorderedChip = null, lastDraggedCard = null;
  const say = message => { status.textContent = message; };
  const button = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => Promise.resolve().then(fn).catch(error => say(error.message)); return b; };
  function updateScrollRail() {
    const track = rail.clientHeight;
    const overflow = list.scrollHeight - list.clientHeight;
    rail.hidden = overflow <= 1;
    if (overflow <= 1 || !track) return;
    const height = Math.max(20, Math.round(track * list.clientHeight / list.scrollHeight));
    thumb.style.height = `${height}px`;
    thumb.style.transform = `translateY(${Math.round(list.scrollTop / overflow * (track - height))}px)`;
  }
  list.addEventListener('scroll', updateScrollRail);
  new ResizeObserver(updateScrollRail).observe(list);
  rail.addEventListener('pointerdown', event => {
    event.preventDefault();
    rail.setPointerCapture(event.pointerId);
    const move = pointer => {
      const y = pointer.clientY - rail.getBoundingClientRect().top - thumb.offsetHeight / 2;
      list.scrollTop = Math.max(0, y) / Math.max(1, rail.clientHeight - thumb.offsetHeight) * (list.scrollHeight - list.clientHeight);
    };
    move(event);
    rail.onpointermove = move;
    rail.onpointerup = () => { rail.onpointermove = null; rail.onpointerup = null; };
  });
  async function act(name, input) {
    const result = await host.backpackAction(name, input);
    if (!result.ok) throw Error(result.error);
    return result;
  }
  async function refresh() {
    const state = await host.backpackState(); items = state.items; render();
  }
  function render() {
    root.querySelector('.backpack-drawer__count').textContent = `${items.length} ЧИП.`;
    const query = search.value.toLocaleLowerCase().replace(/^#/, '').trim();
    const visible = items.filter(item => (filter === 'all' || item.kind === filter) && [item.name, item.text, ...item.tags].join(' ').toLocaleLowerCase().includes(query));
    list.replaceChildren();
    if (!visible.length) { const empty = document.createElement('p'); empty.textContent = items.length ? 'Ничего не найдено' : 'Скопируй текст или закинь файл'; list.append(empty); }
    for (const item of visible) {
      const card = document.createElement('article'); card.className = 'backpack-shard'; card.dataset.kind = item.kind; card.draggable = true; card.title = 'Клик — вытащить в диалог';
      let suppressClick = false;
      const head = document.createElement('div'); head.className = 'backpack-shard__head';
      const grip = document.createElement('span'); grip.className = 'backpack-shard__badge'; grip.textContent = item.kind === 'media' ? (item.name.split('.').pop() || 'IMG').toUpperCase().slice(0, 4) : item.kind === 'link' ? 'URL' : item.kind === 'text' ? 'TXT' : (item.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 4); grip.title = 'Зажми и вырви чип: перенеси в другое окно или переставь здесь';
      const title = document.createElement('b'); title.textContent = item.kind === 'text' || item.kind === 'link' ? item.text.split(/\r?\n/)[0].slice(0, 70) : item.name;
      const more = button('⋯', () => { card.classList.toggle('selected'); }); more.title = 'Действия с чипом'; more.setAttribute('aria-label', `Действия: ${title.textContent}`);
      const del = button('×', () => act('delete', { id: item.id }).then(refresh)); del.title = 'Удалить из чипа'; del.setAttribute('aria-label', `Удалить ${title.textContent}`);
      head.append(grip, more, del); card.append(head);
      const meta = document.createElement('small'); meta.textContent = `${{ text: 'ТЕКСТ / КОД', link: 'ССЫЛКА', media: 'МЕДИА', file: 'ФАЙЛ' }[item.kind]} · ${new Date(item.created).toLocaleDateString('ru')}`; card.append(meta);
      if (item.text) { const preview = document.createElement('p'); preview.textContent = item.text; card.append(preview); }
      else if (item.kind === 'media' || item.kind === 'file') host.backpackMediaPreview(item.id).then(url => { if (!url || !card.isConnected) return; const image = document.createElement('img'); image.className = `backpack-shard__portrait${item.kind === 'file' ? ' is-file-icon' : ''}`; image.src = url; image.alt = item.name; head.after(image); }).catch(() => {});
      const tag = document.createElement('input'); tag.className = 'backpack-shard__tag'; tag.value = item.tags.join(', '); tag.placeholder = '#теги'; tag.setAttribute('aria-label', `Теги ${title.textContent}`);
      tag.onchange = () => act('tags', { id: item.id, tags: tag.value }).then(refresh).catch(error => say(error.message)); card.append(tag);
      const actions = document.createElement('div'); actions.className = 'backpack-shard__actions';
      actions.append(button('В диалог', () => take(item)), button('Скопировать', async () => { await act('copy', { id: item.id }); say('Скопировано'); }), button('Открыть файл', () => act('open', { id: item.id })), button('Удалить из чипа', () => act('delete', { id: item.id }).then(refresh)));
      card.append(title, actions);
      card.onclick = event => { if (suppressClick) { suppressClick = false; return; } if (!event.target.closest('button,input')) take(item).catch(error => say(error.message)); };
      card.ondragstart = event => {
        if (event.target.closest('button,input')) return event.preventDefault();
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 1200);
        lastDraggedCard = card;
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('application/x-capri-chip', item.id);
        if (item.kind === 'text' || item.kind === 'link') {
          event.dataTransfer.setData('text/plain', item.text);
          if (item.kind === 'link') event.dataTransfer.setData('text/uri-list', item.text.trim());
          // Render a charged copy under the pointer while the original tears free.
          event.dataTransfer.setDragImage(card, 22, 18);
        } else { event.preventDefault(); host.backpackDrag({ ids: [item.id], icon: card.querySelector('img')?.src, copy: event.ctrlKey }); }
        requestAnimationFrame(() => { if (lastDraggedCard === card) card.classList.add('dragging'); });
      };
      card.ondragend = event => {
        card.classList.remove('dragging');
        if (item.kind !== 'text' && item.kind !== 'link') {
          host.backpackFinishDrag?.({ effect: event.dataTransfer?.dropEffect || 'none', copy: event.ctrlKey });
          return;
        }
        if (reorderedChip === item.id) { reorderedChip = null; return; }
        if (event.dataTransfer?.dropEffect && event.dataTransfer.dropEffect !== 'none') {
          act('take', { id: item.id }).then(refresh).catch(error => say(error.message));
        }
      };
      card.ondragover = event => { if (event.dataTransfer.types.includes('application/x-capri-chip')) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; } };
      card.ondrop = event => {
        const from = event.dataTransfer.getData('application/x-capri-chip');
        if (!from) return;
        event.preventDefault(); event.stopPropagation();
        reorderedChip = from;
        act('move', { id: from, before: item.id }).then(refresh).catch(error => say(error.message));
      };
      card.oncontextmenu = event => { event.preventDefault(); card.classList.toggle('selected'); actions.querySelector('button').focus(); };
      list.append(card);
    }
    const add = button('+ Закинуть файл', async () => {
      const infos = await host.pickFiles?.();
      if (!infos?.length) return;
      const result = await host.backpackAdd({ files: infos.map(info => info.path).filter(Boolean),move:true });
      if (!result.ok) throw Error(result.error);
      await refresh();
    });
    add.className = 'backpack-drawer__add';
    list.append(add);
    requestAnimationFrame(updateScrollRail);
    panel.place();
  }
  root.querySelector('.backpack-drawer__close').onclick = close;
  search.oninput = render;
  root.querySelectorAll('[data-filter]').forEach(tab => tab.onclick = () => { filter = tab.dataset.filter; root.querySelectorAll('[data-filter]').forEach(t => t.setAttribute('aria-pressed', String(t === tab))); render(); });
  host.onBackpackChanged?.(() => { if (!root.hidden) refresh().catch(error => say(error.message)); });
  window.addEventListener('focus', () => { if (!root.hidden) refresh().catch(error => say(error.message)); });
  host.onBackpackError?.(say);
  host.onBackpackDragDone?.(effect => {
    lastDraggedCard?.classList.remove('dragging');
    lastDraggedCard = null;
  });
  async function take(item) {
    const result = await act('take', { id: item.id });
    close();
    await panel.onBackpackTake?.(result.item);
  }
  function open() { root.hidden = false; cancelAnimationFrame(placementFrame); placeFloating(); refresh().catch(error => say(error.message)); }
  function close() { root.hidden = true; cancelAnimationFrame(placementFrame); }
  return { open, close, suspend: () => { root.style.visibility = 'hidden'; }, resume: () => { root.style.visibility = ''; }, toggle: () => root.hidden ? open() : close(), contains: (x, y) => { if (root.hidden || root.style.visibility === 'hidden') return false; const r = root.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; } };
}
