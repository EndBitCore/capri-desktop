// File contents are conversation context; only an explicit action enables PC tools.
export function attachmentContext(text, history = []) {
  const line = value => /\n*\(Files: ([\s\S]*)\)\s*$/.exec(String(value || ''));
  const current = line(text);
  const previous = [...history].reverse().find(m => m.role === 'user' && line(m.content));
  const found = current || line(previous?.content);
  const files = found ? found[1].split('; ').map(part => /^(.*) \([^()]+\)$/.exec(part.trim())?.[1]).filter(Boolean).slice(0, 10) : [];
  const request = current ? String(text).slice(0, current.index).trim() : String(text || '').trim();
  const action = /^(?:(?:капри|capri|пожалуйста|please)[,\s]+)*(?:удали|удалить|сотри|перемести|переименуй|скопируй|сохрани|открой|запусти|установи|создай|delete|erase|move|rename|copy|save|open|run|install|create)(?![\p{L}])/iu.test(request);
  return { files, request, analysisOnly: files.length > 0 && !action };
}
