import { workspaceText as tx, localizeWorkspaceMarkup } from './workspace-language.mjs';
import { mountPanels } from './inventory-panels.mjs';

export function inventoryControls(root, api) {
  mountPanels(root);
  const get = id => root.querySelector('#'+id);
  let focus = api.desktopFolder || null;
  const search = get('inventory-search');
  const matches = name => name.toLowerCase().includes(search.value.trim().toLowerCase());
  search.oninput = () => {focus=null;api.navigate(null);get('vault-grid').scrollTop=0;};
  get('create-folder').onclick = async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      focus = null;
      search.value = '';
      api.navigate(null);
      const folder = await api.create();
      const added = [...root.querySelectorAll('.inventory-folder')].find(el=>el.dataset.colorFolder===folder?.id);
      if (added) {
        api.revealFolder(added.firstElementChild);
        const reduced = document.documentElement.dataset.motion==='reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
        added.scrollIntoView({block:'nearest',behavior:reduced?'instant':'smooth'});
        if (!reduced) added.firstElementChild.animate([{opacity:0,translate:'0 12px'},{opacity:1,translate:'0 0'}],{duration:240,easing:'ease-out'});
      }
    } finally { button.disabled=false; }
  };
  get('import-file').onclick = api.importFiles;
  get('add-shortcut').onclick = api.addShortcut;
  const category = file => file.kind === 'media' || api.media(file) ? 'media' : ['EXE','LNK','MSI','BAT','CMD','COM','PS1'].includes(file.ext) ? 'exe' : 'files';
  const palette = document.createElement('div');
  palette.popover = 'auto';
  palette.className = 'vault-palette';
  palette.innerHTML = `<header><strong data-workspace-label>Цвет папки</strong><button title="Закрыть" data-workspace-title class="vault-square">×</button></header>
    <div class="palette-presets"></div>
    <label><span class="palette-sample"></span><input aria-label="Цвет HEX" data-workspace-aria-label maxlength="7" spellcheck="false"></label>
    <footer><button class="c-btn primary" data-workspace-label>Применить</button></footer>`;
  localizeWorkspaceMarkup(palette);
  root.append(palette);
  const hex = palette.querySelector('input');
  const sample = palette.querySelector('.palette-sample');
  const apply = palette.querySelector('footer button');
  function swatch(value) {
    hex.value = value;
    apply.disabled = !/^#[0-9a-f]{6}$/i.test(value);
    if (!apply.disabled) sample.style.background = value;
  }
  for (const color of ['#f51657','#ff7043','#ffbd32','#26ff7a','#00d6c9','#38bdf8','#6e2bff','#c084fc','#ff86ca','#f8eef3']) {
    const button = document.createElement('button');
    button.title = color;
    button.style.setProperty('--swatch',color);
    button.onclick = () => swatch(color);
    palette.querySelector('.palette-presets').append(button);
  }
  palette.querySelector('header button').onclick = () => palette.hidePopover();
  hex.oninput = () => swatch(hex.value);
  hex.onkeydown = e => { if(e.key==='Enter')apply.click(); };
  function colorPicker(id) {
    const input = document.createElement('button');
    input.type = 'button';
    input.className = 'folder-color';
    input.title = tx('Цвет папки');
    input.value = api.accent(id);
    input.onclick = e => {
      e.stopPropagation();
      swatch(input.value);
      palette.showPopover();
      const rect = input.getBoundingClientRect();
      palette.style.left = Math.max(8,Math.min(innerWidth-palette.offsetWidth-8,rect.left-10))+'px';
      palette.style.top = (rect.bottom+palette.offsetHeight+12<innerHeight ? rect.bottom+8 : Math.max(8,rect.top-palette.offsetHeight-8))+'px';
      apply.onclick = () => {
        input.value = hex.value.toLowerCase();
        root.querySelectorAll('[data-color-folder]').forEach(el=>{
          if (el.dataset.colorFolder !== id) return;
          el.style.setProperty('--w-accent',input.value);
          el.querySelector('.folder-color').value = input.value;
        });
        localStorage.setItem('capri.folder.color.'+id,input.value);
        palette.hidePopover();
      };
    };
    return input;
  }
  return {
    colorPicker, matches,
    get focus() { return focus; },
    render(folders,files,current) {
      if (!api.desktopFolder && (current || !folders.some(f=>f.id===focus))) focus=null;
      const nav = get('widget-nav');
      nav.replaceChildren();
      const groups = folders.filter(folder=>folder.id!=='main');
      for (const folder of groups) {
        const item = document.createElement('div');
        item.tabIndex = 0;
        item.setAttribute('role','button');
        item.onkeydown = e => {
          if (e.target===item && ['Enter',' '].includes(e.key)) { e.preventDefault(); item.click(); }
        };
        item.className = 'side-item'+((focus||current)===folder.id?' active':'');
        item.innerHTML = '<span class="side-item-left"><span class="side-dot"></span><span></span></span><span class="side-count"></span>';
        item.dataset.colorFolder = folder.id;
        item.style.setProperty('--w-accent',api.accent(folder.id));
        item.querySelector('.side-dot').replaceWith(colorPicker(folder.id));
        item.title = folder.name;
        item.querySelector('.side-item-left').lastElementChild.textContent = folder.name;
        item.lastElementChild.textContent = files.filter(file=>file.folderId===folder.id).length;
        item.onclick = () => {
          focus = focus===folder.id ? null : folder.id;
          search.value = '';
          api.navigate(null,true,focus?1:-1,true);
          get('vault-grid').scrollTop = 0;
        };
        api.drop(item,folder.id);
        nav.append(item);
      }
      const totals = {media:0,exe:0,files:0};
      for (const file of files) totals[category(file)] += Math.max(0, Number(file.bytes) || 0);
      const total = totals.media+totals.exe+totals.files;
      get('storage-total-label').textContent = api.size({bytes:total});
      const summary = [];
      for (const [id, key, label] of [['media','media',tx('Медиа')],['apps','exe',tx('Программы')],['other','files',tx('Прочее')]]) {
        const bytes = totals[key];
        const share = total ? 100 * bytes / total : 0;
        const amount = api.size({bytes});
        const detail = `${label}: ${amount} (${share.toLocaleString('ru', {maximumFractionDigits:1})}%)`;
        const segment = get('seg-' + id);
        segment.style.width = `${share}%`;
        segment.title = detail;
        const output = get(`storage-${id}-size`);
        output.textContent = amount;
        output.parentElement.title = detail;
        summary.push(detail);
      }
      get('seg-media').parentElement.setAttribute('aria-label', summary.join(', '));
    }
  };
}
