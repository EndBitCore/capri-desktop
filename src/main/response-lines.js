'use strict';

// Decode UTF-8 across chunks and keep the last record even without a newline.
async function* responseLines(body) {
  if (!body) throw new Error('Сервер модели вернул ответ без данных.');
  const decoder = new TextDecoder();
  let pending = '';
  for await (const chunk of body) {
    pending += decoder.decode(chunk, { stream: true });
    let start = 0;
    let end;
    while ((end = pending.indexOf('\n', start)) !== -1) {
      yield pending.slice(start, end).trim();
      start = end + 1;
    }
    pending = pending.slice(start);
  }
  pending += decoder.decode();
  if (pending.trim()) yield pending.trim();
}

module.exports = { responseLines };
