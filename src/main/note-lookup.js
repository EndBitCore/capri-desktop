'use strict';

const PERSON = /^(?:капри[,\s]+)?(?:кто\s+(?:(?:такой|такая)\s+)?([\p{L}-]{3,30})|что (?:ты )?знаешь (?:о|об|про) ([\p{L}-]{3,30}))\s*[?!.]*$/iu;
const stem = value => String(value).toLocaleLowerCase().replaceAll('ё', 'е').replace(/(?<=.{3})(?:ей|ем|ю|я|а|у|е|и|ы|ь)$/u, '');

function personInMemory(question, memory, options = {}) {
  const parsed = PERSON.exec(String(question).trim());
  if (!parsed) return null;
  if (/^(?:делал[аи]?|сделал[аи]?|сказал[аи]?|играл[аи]?|знает|может|там|это)$/iu.test(parsed[1] || parsed[2])) return null;
  const key = stem(parsed[1] || parsed[2]);
  const words = note => note.text.match(/[\p{L}][\p{L}-]{2,30}/gu) || [];
  const exact = memory.factRecords({ ...options, query: key, limit: 12, matchedOnly: true })
    .find(note => words(note).some(token => stem(token) === key));
  if (exact) return { text: exact.text, approximate: false };
  // Use one-letter differences to ask for confirmation, never to merge identities.
  const matches = new Map();
  for (const note of memory.factRecords({ ...options, source: 'manual', limit: 120 })) {
    for (const token of words(note)) {
      const candidate = stem(token);
      if (key.length < 3 || candidate.length !== key.length) continue;
      if ([...key].filter((letter, i) => letter !== candidate[i]).length !== 1) continue;
      if (!matches.has(candidate)) matches.set(candidate, { text: note.text, name: token, approximate: true });
    }
  }
  return matches.size === 1 ? matches.values().next().value : null;
}

module.exports = { personInMemory };
