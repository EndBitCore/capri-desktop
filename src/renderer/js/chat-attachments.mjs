import { fileGlyph } from './file-icons.js';

export const MAX_ATTACHMENTS = 10;

export function mergeAttachments(current, incoming) {
  const files = new Map(current.map(file => [file.path, file]));
  for (const file of incoming || []) {
    if (file?.path && !files.has(file.path) && files.size < MAX_ATTACHMENTS) files.set(file.path, file);
  }
  return [...files.values()];
}

export function splitFiles(content) {
  const match = /\n*\(Files: ([\s\S]*)\)\s*$/.exec(String(content || ''));
  if (!match) return {text: content, files: []};
  const files = match[1].split(/; (?=(?:[a-z]:[\\/]|\\\\|\/))/i).flatMap(part => {
    const file = /^(.*) \(([^,()]+)(?:, ([^()]+))?\)$/s.exec(part.trim());
    if (!file) return [];
    const [, path, kind, size = ''] = file;
    return [{path, kind, size, name: path.split(/[\\/]/).pop()}];
  }).slice(0, MAX_ATTACHMENTS);
  return {text: content.slice(0, match.index).trim(), files};
}

export function attachmentCard(file, host, labels, actions = []) {
  const card = document.createElement('div');
  card.className = 'chat-attachment';
  card.title = file.name;
  const media = file.kind === 'image' || file.kind === 'video';
  const preview = document.createElement('button');
  preview.type = 'button';
  preview.className = 'chat-attachment__preview';
  preview.title = media ? labels.open : labels.show;
  preview.setAttribute('aria-label', preview.title + ' · ' + file.name);
  preview.append(fileGlyph(file.path, file.dir, host));
  preview.onclick = async () => {
    try {
      const result = await host.fileAct(media ? 'open' : 'show', file.path);
      if (result?.ok === false) preview.title = result.error;
    } catch (error) { preview.title = error.message; }
  };
  if (media) {
    card.dataset.media = file.kind;
    host.fileThumbnail?.(file.path).then(src => {
      if (!src) return;
      const image = Object.assign(document.createElement('img'), {src, alt:''});
      preview.replaceChildren(image);
    }).catch(() => {});
  }
  const info = document.createElement('div');
  info.className = 'chat-attachment__info';
  const name = Object.assign(document.createElement('span'), {textContent:file.name});
  const extension = file.ext || file.name.match(/\.([^./\\]+)$/)?.[1];
  const details = Object.assign(document.createElement('small'), {
    textContent: [extension?.toUpperCase() || labels.file, file.size].filter(Boolean).join(' · '),
  });
  info.append(name, details);
  card.append(preview, info, ...actions.filter(Boolean));
  return card;
}
