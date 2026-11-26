'use strict';
const CONTROL = /(?:возьми|бери|захвати|перехвати)\s+(?:под\s+контроль(?:\s+(?:(?:мой|мою)\s+)?(?:пк|компьютер\p{L}*|комп|мышь))?|(?:(?:мой|мою|моим)\s+)?(?:пк|компьютер\p{L}*|комп|мышь|мышк\p{L}*)(?:\s+под\s+контроль)?)|(?:управляй|используй)\s+(?:(?:мой|моим|моей)\s+)?(?:пк|компьютер\p{L}*|комп|мышь|мышк\p{L}*)|сделай\s+сама|use\s+(?:my\s+)?(?:pc|computer)|take\s+(?:over|control)/iu;
function controlRequest(text) {
  const t = String(text || '').trim().replace(/^(?:капри|capri)[,\s]+/iu, '').replace(/^(?:(?:пожалуйста|ну|давай|можешь|прошу|please|can you)[,\s]+)+/iu, '');
  if (/(?:^|\s)не\s+(?:надо\s+)?(?:управляй|используй|бери|возьми|захватывай)|\bdon['’]?t\s+(?:take|use|control)/iu.test(t)) return null;
  const m = CONTROL.exec(t);
  if (!m || m.index !== 0) return null;
  const task = (t.slice(0, m.index) + t.slice(m.index + m[0].length)).replace(/^[\s,.:;!-]*(?:и|а|ну|пожалуйста|чтобы|and|please)?[\s,.:;!-]*/iu, '').trim();
  return { task };
}
module.exports = { controlRequest };
