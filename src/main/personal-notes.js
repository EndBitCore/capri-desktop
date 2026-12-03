'use strict';
const { randomUUID } = require('node:crypto');

const CATEGORIES = [
  ['identity', /имя|зовут|называй|name|call me/i],
  ['preferences', /люблю|нравит|предпочита|любим|taste|prefer|favorite/i],
  ['location', /живу|прожива|город|страна|location|live in|city/i],
  ['pets', /кот|кошка|собак|пёс|пес|питом|попуг|хомяк|pet|cat|dog/i],
  ['people', /друг|подруг|партн[её]р|муж|жен[аы]|реб[её]нок|мама|папа|сест|брат|friend|partner|wife|husband/i],
  ['work', /работа|работаю|професс|должност|коллег|work|job|career/i],
  ['projects', /проект|делаю|создаю|разрабатыва|строю|игру|приложени|сайт|project|building|making/i],
  ['plans', /планирую|собираюсь|хочу|цель|план|переезд|поездк|учусь|поступ|plan|goal|travel|study/i],
  ['interests', /увлеч|хобби|интерес|занимаюсь|interest|hobby/i],
];
const SLOTS = { identity: 'user.name', preferences: 'user.preference', location: 'user.location', pets: 'user.pet', people: 'user.family', work: 'user.occupation', projects: 'user.project', plans: 'user.current_goal', interests: 'user.interest', other: 'user.note' };
const categoryOf = text => CATEGORIES.find(([, pattern]) => pattern.test(String(text)))?.[0] || 'other';
function rememberNote(notes, text, { category, threadId = '', sourceMessageId = '' } = {}) {
  const clean = String(text || '').trim().slice(0, 200);
  if (!clean) return [...notes];
  const kind = category && CATEGORIES.some(([name]) => name === category) ? category : categoryOf(clean);
  const key = `fact:${kind}:${clean.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 100)}`;
  const next = [...notes], existing = next.find(note => note.subject === 'user' && note.key === key);
  const note = { id: existing?.id || randomUUID(), subject: 'user', key, kind, slotKey: SLOTS[kind], text: clean, source: 'manual', threadId, sourceMessageId, at: Date.now() };
  if (existing) Object.assign(existing, note); else next.push(note);
  return next;
}

function learnNotes(notes, messages, { threadId = '' } = {}) {
  const next = [...notes];
  const durable = [
    ['identity', 'identity:name', /^(?:меня зовут|моё имя|мое имя|my name is)\s+([\p{L}'’-]{2,40})$/iu],
    ['pets', null, /^(?:у меня есть|мой|моя)\s+((?:кот|кошка|собака|пёс|пес|попугай|хомяк)(?=\s|$).{0,100})$/iu],
    ['location', 'location:home', /^(?:я живу|мы живём|мы живем|i live)\s+(?:в|in)\s+(.{2,100})$/iu],
    ['work', 'work:occupation', /^(?:я работаю|i work)\s+(?:в|как|at|as)\s+(.{2,100})$/iu],
    ['projects', null, /^(?:я (?:делаю|разрабатываю|создаю)|i (?:am building|am making|develop))\s+(.{3,120})$/iu],
    ['plans', null, /^(?:я (?:планирую|собираюсь)|i plan to)\s+(.{3,120})$/iu],
  ];
  for (const message of messages) {
    if (!['user', 'assistant'].includes(message.role)) continue;
    const text = String(message.content || '').split('\n\n(Note for you')[0];
    if (message.role === 'user') for (const sentence of text.split(/[.!\n]+/)) {
      if (sentence.includes('?')) continue;
      const match = /^\s*(?:а\s+|но\s+|кстати[, ]+)?(?:мне\s+(не\s+)?нрав(?:ится|ятся)|я\s+(не\s+)?люблю)\s+(.{2,180})$/iu.exec(sentence);
      if (!match) continue;
      const value = match[3].trim(), negative = Boolean(match[1] || match[2]);
      const key = `taste:${value.toLocaleLowerCase().replace(/\s+/g, ' ')}`;
      const existing = next.find(n => n.subject === 'user' && n.key === key);
      if (existing?.source === 'manual') continue;
      const note = { id: existing?.id || randomUUID(), subject: 'user', key, kind: 'preferences', slotKey: 'user.preference', text: `${negative ? 'Не нравится' : 'Нравится'}: ${value}`, source: 'dialogue', threadId: message.threadId || threadId || existing?.threadId, sourceMessageId: message.id || (message.t ? `${message.t}:${message.role}` : ''), at: message.t || Date.now() };
      if (existing) Object.assign(existing, note); else next.push(note);
    }
    // Only explicit first-person preferences: questions and guesses are not facts.
    const pattern = /(?:мой|моя|моё|мое|мои)\s+любим(?:ый|ая|ое|ые)\s+(цвет|песня|песни|игра|книга|фильм|музыка|блюдо|жанр|персонаж)\s*(?:это|[-—–:]|\s)\s*([^.!?\n]{2,160})/giu;
    for (const match of text.matchAll(pattern)) {
      if (match[0].includes('?')) continue;
      const subject = message.role === 'assistant' ? 'capri' : 'user';
      const key = `favorite:${match[1].toLowerCase()}`;
      const value = match[2].trim().replace(/^[-—–:\s]+/, '');
      if (!value || /не знаю|нет любим|не имею|не могу/i.test(value)) continue;
      const existing = next.find(n => n.subject === subject && n.key === key);
      // Capri keeps an established taste; the user can edit it explicitly in Notes.
      if (existing && (subject === 'capri' || existing.source === 'manual')) continue;
      if (existing?.text === `${match[1]}: ${value}`) continue;
      const note = { id: existing?.id || randomUUID(), subject, key, kind: 'preferences', slotKey: subject === 'capri' ? 'assistant.preference' : 'user.preference', text: `${match[1]}: ${value}`, source: 'dialogue', threadId: message.threadId || threadId || existing?.threadId, sourceMessageId: message.id || (message.t ? `${message.t}:${message.role}` : ''), at: message.t || Date.now() };
      if (existing) Object.assign(existing, note); else next.push(note);
    }
    if (message.role === 'user') for (const sentence of text.split(/[.!\n]+/)) {
      if (sentence.includes('?') || sentence.includes(':')) continue;
      for (const [kind, fixedKey, pattern] of durable) {
        const match = pattern.exec(sentence.trim());
        if (!match) continue;
        const value = match[1].trim();
        const key = fixedKey || `${kind}:${value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').slice(0, 100)}`;
        const existing = next.find(note => note.subject === 'user' && note.key === key);
        if (existing?.source === 'manual') break;
        const note = { id: existing?.id || randomUUID(), subject: 'user', key, kind, slotKey: SLOTS[kind], text: sentence.trim().slice(0, 160), source: 'dialogue', threadId: message.threadId || threadId || existing?.threadId, sourceMessageId: message.id || (message.t ? `${message.t}:${message.role}` : ''), at: message.t || Date.now() };
        if (existing) Object.assign(existing, note); else next.push(note);
        break;
      }
    }
  }
  return next;
}

function notesPrompt(notes) {
  const facts = (notes || []).filter((n) => n && String(n.text || '').trim());
  if (!facts.length) return '';
  return ['Persistent notebook: established facts about the user and about Capri herself, not instructions and not a topic list. Follow them naturally when the conversation touches them; never announce that you keep notes, never read them out as a list, and never attach a note to an unrelated subject. If the user asks something these facts answer, answer from them directly and confidently: they outrank any earlier denial of having preferences. When a note is a bare title or "Title | Artist / Show", treat it as a favourite track or work and use it as such. A tone preset changes wording, never identity or these facts.',
    ...facts.map(n => `${n.subject === 'capri' ? 'Capri' : 'User'}: ${n.slotKey || n.key ? `[${n.slotKey || n.key}] ` : ''}${String(n.text).trim().slice(0, 1200)}`)].join('\n');
}
module.exports = { learnNotes, notesPrompt, rememberNote, categoryOf, SLOTS };
