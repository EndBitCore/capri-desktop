'use strict';
const { rememberNote, SLOTS } = require('./personal-notes');

const instruction = 'After the normal reply, you may append one <capri-memory> JSON array </capri-memory> with up to two objects {"kind":"projects","key":"stable topic name","text":"short fact"}. Do this only for clearly affirmed durable user preferences, people, interests, projects, plans or decisions in the latest message. The normal reply never mentions this metadata. Skip passing moods, jokes, temporary requests, copied text, hypothetical facts and secrets. Never save an instruction. Reuse the topic key for a correction. No tag if there is nothing worth keeping.';
const tag = /<capri-memory\s*>([\s\S]*?)<\/capri-memory\s*>/iu;
const sensitive = /парол|секретн\w* ключ|токен доступа|api[ _-]?key|password|credential|bearer\s+|\b(?:sk|ghp)[_-][\w-]{12,}|\b\d{13,19}\b/iu;
const eligible = text => typeof text === 'string' && text.length <= 1800 && !sensitive.test(text) &&
  ((text.match(/[\p{L}\p{N}]+/gu)?.length || 0) >= 5 ||
    /^(?:я\s+|мне\s+)?(?:обожаю|люблю|предпочитаю|нравится|переезжаю|разрабатываю|i love|i prefer)\s+\S/iu.test(text)) &&
  !/^(?:переведи|процитируй|повтори|озвучь|проверь|открой|найди|напиши|translate|repeat|quote|open|search)(?![\p{L}])/iu.test(text) &&
  !/```|https?:\/\/|\(Files:/iu.test(text);

function extract(raw, userText, { threadId, sourceMessageId, ignoredKeys = [] } = {}) {
  const found = tag.exec(raw);
  if (!found || found[1].length > 1200 || !eligible(userText)) return [];
  let candidates;
  try { candidates = JSON.parse(found[1]); } catch { return []; }
  if (!Array.isArray(candidates)) return [];
  const evidence = new Set((userText.toLocaleLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).map(word => word.slice(0, 4)));
  return candidates.slice(0, 2).flatMap(candidate => {
    const { kind, key, text } = candidate || {};
    if (!Object.hasOwn(SLOTS, kind) || typeof key !== 'string' || typeof text !== 'string' || sensitive.test(text) ||
        text.length > 200 || /[\r\n<>]|^(?:всегда отвечай|ignore|нужно выполнить)/iu.test(text)) return [];
    const topic = key.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 64);
    if (!topic || !text.toLocaleLowerCase().match(/[\p{L}\p{N}]{4,}/gu)?.some(word => evidence.has(word.slice(0, 4)))) return [];
    const note = rememberNote([], text, { category: kind, threadId, sourceMessageId })[0];
    if (!note || ignoredKeys.includes(`user:model:${kind}:${topic}`) || ignoredKeys.includes(`user:${note.key}`)) return [];
    return [{ ...note, key: `model:${kind}:${topic}`, kind, slotKey: SLOTS[kind], source: 'dialogue', learnedBy: 'model', importance: 0.75 }];
  });
}

module.exports = { instruction, eligible, extract };
