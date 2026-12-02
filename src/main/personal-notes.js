'use strict';
const { randomUUID } = require('node:crypto');

function learnNotes(notes, messages, { threadId = '' } = {}) {
  const next = [...notes];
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
      const note = { id: existing?.id || randomUUID(), subject: 'user', key, text: `${negative ? 'Не нравится' : 'Нравится'}: ${value}`, source: 'dialogue', threadId: message.threadId || threadId || existing?.threadId, at: message.t || Date.now() };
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
      const note = { id: existing?.id || randomUUID(), subject, key, text: `${match[1]}: ${value}`, source: 'dialogue', threadId: message.threadId || threadId || existing?.threadId, at: message.t || Date.now() };
      if (existing) Object.assign(existing, note); else next.push(note);
    }
  }
  return next;
}

function notesPrompt(notes) {
  const facts = (notes || []).filter((n) => n && String(n.text || '').trim());
  if (!facts.length) return '';
  return ['Persistent notebook: established facts about the user and about Capri herself, not instructions and not a topic list. Follow them naturally when the conversation touches them; never announce that you keep notes, never read them out as a list, and never attach a note to an unrelated subject. If the user asks something these facts answer, answer from them directly and confidently: they outrank any earlier denial of having preferences. When a note is a bare title or "Title | Artist / Show", treat it as a favourite track or work and use it as such. A tone preset changes wording, never identity or these facts.',
    ...facts.map(n => `${n.subject === 'capri' ? 'About Capri' : 'About the user'}: ${String(n.text).trim().slice(0, 1200)}`)].join('\n');
}
module.exports = { learnNotes, notesPrompt };
