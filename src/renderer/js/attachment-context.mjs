import { splitFiles } from './chat-attachments.mjs';

// File contents are conversation context; only an explicit action enables PC tools.
export function attachmentContext(text, history = []) {
  const line = value => /\n*\(Files: ([\s\S]*)\)\s*$/.exec(String(value || ''));
  const current = line(text);
  const previous = [...history].reverse().find(m => m.role === 'user' && line(m.content));
  const request = current ? String(text).slice(0, current.index).trim() : String(text || '').trim();
  const aboutFile = /файл|документ|вложен|изображен|картин|фото|конспект|содержим|пересказ|перескаж|суммир|резюм|главн.{0,12}мысл|(?:в|о) н[её]м|\b(?:file|document|attachment|image|picture|photo|summary|summarize|summarise)\b/iu.test(request);
  const found = current || (aboutFile && line(previous?.content));
  const files = found ? splitFiles(current ? text : previous.content).files.map(file => file.path) : [];
  const action = /^(?:(?:капри|capri|пожалуйста|please)[,\s]+)*(?:удали|удалить|сотри|перемести|переименуй|скопируй|сохрани|открой|запусти|установи|создай|delete|erase|move|rename|copy|save|open|run|install|create)(?![\p{L}])/iu.test(request);
  return { files, request, analysisOnly: files.length > 0 && !action };
}
