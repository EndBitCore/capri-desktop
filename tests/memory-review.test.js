'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createMemoryStore } = require('../src/main/memory-store');
const { reviewAnswer } = require('../src/main/answer-review');

test('daily archive keeps a midnight answer with its question after restart', t => {
  const f = fixture(t), db = f.store();
  const history = ['user','assistant','user'].map((role,i) => ({
    role, content: 'message ' + i, t: Date.UTC(2026,1,1,23,59+i), threadId: 'original',
  }));
  const state = db.save({ activeThread:'original', threads:[{id:'original', remember:false}], history });
  require('../src/main/daily-chats').splitDays(db,state,t => new Date(t).toISOString().slice(0,10));
  db.close();
  const reopened = f.store();
  assert.equal(reopened.read().threads.length,2);
  assert.ok(reopened.read().threads.every(t => !t.remember));
  assert.equal(reopened.threadHistory('original').length,1);
  assert.equal(reopened.threadHistory('original-date-2026-02-01').length,2);
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-memory-'));
  const stores = new Set();
  t.after(() => { for (const store of stores) store.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, store: () => { const store = createMemoryStore({ dir: () => path.join(root, 'brain-neighbour/memory'), legacy: () => path.join(root, 'legacy.json') }); stores.add(store); return store; } };
}
test('a short question finds the saved person, and a one-letter mismatch asks for confirmation', t => {
  const { personInMemory } = require('../src/main/note-lookup');
  const store = fixture(t).store();
  store.upsertFacts([{ id: 'm1', subject: 'user', key: 'design', text: 'Ведя делал дизайн', source: 'manual' }]);
  assert.deepEqual(personInMemory('Кто Федя?', store), { text: 'Ведя делал дизайн', name: 'Ведя', approximate: true });
  assert.deepEqual(personInMemory('Что ты знаешь про Ведю?', store), { text: 'Ведя делал дизайн', approximate: false });
  store.patchFact('m1', { status: 'archived' });
  assert.equal(personInMemory('Кто Федя?', store), null);
});
test('archived and pinned memories keep their source while staying independent of chat', t => {
  const f = fixture(t), stamp = new Date(2026, 11, 13, 14).getTime(), store = f.store();
  const message = { role: 'user', content: 'Запомни: проект Луна', t: stamp, threadId: 'old' };
  const id = stamp + ':user';
  store.save({ history: [message] });
  store.upsertFacts([{ id: 'my-note', subject: 'user', key: 'project', kind: 'projects',
    text: 'Проект Луна', source: 'manual', pinned: true, sourceMessageId: id, threadId: 'old', at: stamp }]);
  assert.equal(store.messageRef(id).threadId, 'old');
  assert.equal(store.factRecords({ all: true, withSource: true })[0].chatQuote, message.content);
  assert.equal(store.factRecords({ query: 'луна', excludeThreads: ['old'] }).length, 1);
  store.patchFact('my-note', { status: 'archived' });
  assert.equal(store.factRecords({ query: 'луна' }).length, 0);
  assert.equal(f.store().factRecords({ all: true })[0].status, 'archived');
  store.patchFact('my-note', { status: 'active' });
  store.upsertFacts([{ id: 'attempt', subject: 'user', key: 'project', text: 'Другая запись Луна', source: 'dialogue' }]);
  assert.equal(store.fact('my-note').text, 'Проект Луна');
  store.forget([message]);
  assert.equal(store.messageRef(id), null);
  assert.equal(store.factRecords({ all: true, withSource: true })[0].chatQuote, undefined);
  assert.equal(store.fact('my-note').sourceMessageId, id);
});

test('model can save a compact relevant note, revise its topic, and skip noise or secrets', t => {
  const { extract } = require('../src/main/learn-memory');
  const f = fixture(t), store = f.store();
  const user = 'Я теперь пишу приключенческую игру про маяк для портфолио';
  const reply = text => 'О, любопытно. <capri-memory>' + JSON.stringify([{ kind: 'projects', key: 'маяк', text }]) + '</capri-memory>';
  assert.deepEqual(extract(reply('Маяк'), 'Пук'), []);
  assert.deepEqual(extract(reply('Пароль для игры: secret'), user), []);
  assert.deepEqual(extract(reply('Любит хоккей'), user), []);
  store.upsertFacts(extract(reply('Пишет игру про маяк для портфолио'), user));
  store.upsertFacts(extract(reply('Пишет приключенческую игру про маяк'), user));
  const notes = f.store().factRecords({ query: 'маяк', matchedOnly: true });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].text, 'Пишет приключенческую игру про маяк');
  assert.equal(store.factRecords({ query: 'пук', matchedOnly: true }).length, 0);
  assert.deepEqual(extract(reply('Пишет игру про маяк'), user, { ignoredKeys: [`user:${notes[0].key}`] }), []);
});
test('migrates old memory without removing the source, and persists summary and session', t => {
  const f = fixture(t), original = { history: [{ role: 'user', content: 'Мою кошку зовут Луна', t: 10 }], summary: { text: 'Луна' }, claude: { id: 'session' } };
  fs.writeFileSync(path.join(f.root, 'legacy.json'), JSON.stringify(original));
  { const { _archiveSeq, ...loaded } = f.store().read(); assert.deepEqual(loaded, original); }
  { const { _archiveSeq, ...loaded } = f.store().read(); assert.deepEqual(loaded, original); }
  assert.ok(fs.existsSync(path.join(f.root, 'legacy.json')));
});
test('full archive survives the 200-message working window and process restart', t => {
  const f = fixture(t), store = f.store();
  const messages = Array.from({ length: 350 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: i ? `сообщение ${i}` : 'Мой попугай Аркадий', t: i + 1 }));
  store.save({ history: messages });
  store.save({ history: messages.slice(-200), summary: { text: 'попугай' } });
  const restarted = f.store();
  assert.equal(restarted.read().history.length, 200);
  assert.equal(restarted.records().length, 350);
  assert.match(restarted.recall('Как зовут мой попугай?').join('\n'), /Аркадий/);
  assert.equal(restarted.recall('Аркадий', { exclude: [messages[0]] }).length, 0);
});
test('archived assistant guesses do not become facts about the user', t => {
  const f = fixture(t), store = f.store();
  store.save({ history: [
    { role: 'user', content: 'Я делаю космическую игру', t: 1 },
    { role: 'assistant', content: 'В космической игре точно есть драконы', t: 2 },
  ] });
  assert.match(store.recall('космическую игру').join(' '), /Я делаю/);
  assert.equal(store.recall('драконы').length, 0);
});
test('history search reads full SQLite messages and prepared lines stay out of the archive', t => {
  const f = fixture(t), store = f.store();
  store.save({ history: [
    { role: 'user', content: 'Договорились о кедровом домике', t: 1, threadId: 'old' },
    { role: 'assistant', content: 'Заготовленная реплика', t: 2, threadId: 'old', scripted: true },
  ] });
  store.close();
  const reopened = f.store();
  assert.equal(reopened.searchHistory('кедровом')[0].threadId, 'old');
  assert.equal(reopened.searchHistory('Заготовленная').length, 0);
  assert.equal(reopened.records().length, 1);
});
test('a damaged snapshot recovers the latest messages from SQLite', t => {
  const f = fixture(t), store = f.store();
  store.save({ history: [{ role: 'user', content: 'Первое', t: 1 }] });
  store.save({ history: [{ role: 'user', content: 'Первое', t: 1 }, { role: 'assistant', content: 'Последнее', t: 2 }] });
  const dir = store.dir();
  fs.writeFileSync(path.join(dir, 'memory.json'), '{broken');
  const restored = f.store();
  assert.equal(restored.read().history.at(-1).content, 'Последнее');
});
test('repeated saves do not duplicate SQLite conversation records', t => {
  const f = fixture(t), messages = [{ role: 'user', content: 'Одинаковое', t: 8 }];
  const store = f.store();
  store.save({ history: messages });
  store.save({ history: messages });
  assert.equal(store.records().length, 1);
});
test('review receives user request, draft and actual tool evidence; only reviewed text is returned', async () => {
  let prompt;
  const text = await reviewAnswer({ draft: 'Всё удалено!', messages: [{ role: 'user', content: 'Удалить файл' }], evidence: [{ tool: 'delete', result: { ok: false } }],
    ask: async p => { prompt = p; return 'Не удалось удалить файл.'; } });
  assert.equal(text, 'Не удалось удалить файл.');
  assert.match(prompt, /Удалить файл/); assert.match(prompt, /Всё удалено/); assert.match(prompt, /ok/);
});
test('failed/empty/tool-call review never publishes the unchecked draft', async () => {
  for (const response of ['', '<tool_call>delete</tool_call>']) {
    await assert.rejects(reviewAnswer({ draft: 'unchecked', messages: [], ask: async () => response }), /проверить ответ/);
  }
});
test('interrupting the review aborts the turn and never publishes its late result', async () => {
  const controller = new AbortController();
  await assert.rejects(reviewAnswer({ draft: 'draft', messages: [], signal: controller.signal, ask: async () => { controller.abort(); return 'late answer'; } }), { name: 'AbortError' });
});

test('a valid older snapshot replays a newer fsynced journal after a crash', t => {
  const f = fixture(t), store = f.store();
  store.save({ history: [{ role: 'user', content: 'До сбоя', t: 1 }] });
  const snapshot = fs.readFileSync(path.join(store.dir(), 'memory.json'));
  store.save({ history: [{ role: 'user', content: 'До сбоя', t: 1 }, { role: 'assistant', content: 'Уже записано', t: 2 }] });
  fs.writeFileSync(path.join(store.dir(), 'memory.json'), snapshot);
  assert.equal(f.store().read().history.at(-1).content, 'Уже записано');
});

test('all explicit facts persist beyond 100 items and remain searchable after restart', t => {
  const { rememberNote } = require('../src/main/personal-notes');
  const f = fixture(t), facts = Array.from({length:150}, (_,i) => rememberNote([], i ? `Факт номер ${i}` : 'Попугая зовут Аркадий')[0]);
  f.store().save({ personalNotes: facts });
  const restarted = f.store();
  assert.equal(restarted.factRecords({ all: true }).length,150);
  restarted.close();
  const restored = f.store();
  assert.match(restored.factRecords({ query: 'Аркадий' }).map(fact => fact.text).join(' '),/Попугая/);
});
