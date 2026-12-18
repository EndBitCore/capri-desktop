// Browser links may carry a title, an HTML fragment and a virtual file at once.
export function acceptVaultDrop(event) {
  const data = event.dataTransfer;
  const types = [...data.types];
  const files = types.includes('Files');
  if (!files && !types.some(type => ['text/uri-list','text/plain','text/html','text/x-moz-url'].includes(type))) return false;
  const allowed = data.effectAllowed || 'all';
  const supports = effect => ['all','uninitialized'].includes(allowed) || allowed.toLowerCase().includes(effect);
  const preferred = files && !event.ctrlKey ? ['move','copy','link'] : ['copy','link','move'];
  const effect = preferred.find(supports);
  if (!effect) return false;
  event.preventDefault();
  data.dropEffect = effect;
  return true;
}

export function droppedContent(data, pathForFile) {
  const files = [...data.files].map(file => pathForFile(file)).filter(Boolean);
  // Real file paths keep the identity of shortcuts moved between Capri windows.
  if (files.length) return {files};
  const webLinks = value => value.split(/\r?\n/).map(line=>line.trim()).filter(line=>/^https?:\/\/\S+$/i.test(line));
  const plain = data.getData('text/plain').trim();
  for (const type of ['text/uri-list','text/x-moz-url','text/plain']) {
    const links = webLinks(data.getData(type));
    if (links.length) return {links:[...new Set(links)].slice(0,100)};
  }
  const html = data.getData('text/html');
  if (html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const url = template.content.querySelector('a[href]')?.getAttribute('href');
    if (url && webLinks(url).length) return {links:webLinks(url)};
  }
  return {text:plain};
}

export async function storeDrop(host, event, tabId='main') {
  const data = event.dataTransfer;
  const payload = droppedContent(data, file=>host.pathForFile(file));
  const move = !event.ctrlKey;
  // Capri performs the disk transaction. The source must not also delete the file.
  if (/^(all|uninitialized|copy|copyMove|copyLink)$/i.test(data.effectAllowed)) data.dropEffect='copy';
  const inputs = payload.files ? [{files:payload.files,move}]
    : (payload.links || [payload.text]).filter(Boolean).map(text=>({text}));
  if (!inputs.length) throw Error('Не удалось получить файл или адрес ссылки.');
  const saved=[];
  for (const input of inputs) {
    const result = await host.backpackAdd({...input,tabId});
    if (!result.ok) throw Error(result.error);
    saved.push(...result.items);
  }
  return saved;
}
