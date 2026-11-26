'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createMemoryStore } = require('../src/main/memory-store');
const { reviewAnswer } = require('../src/main/answer-review');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-memory-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, store: () => createMemoryStore({ dir: () => path.join(root, 'brain-neighbour/memory'), legacy: () => path.join(root, 'legacy.json') }) };
}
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
test('a damaged snapshot recovers the latest messages from the archive, and ignores a torn last append', t => {
  const f = fixture(t), store = f.store();
  store.save({ history: [{ role: 'user', content: 'Первое', t: 1 }] });
  store.save({ history: [{ role: 'user', content: 'Первое', t: 1 }, { role: 'assistant', content: 'Последнее', t: 2 }] });
  const dir = store.dir();
  fs.writeFileSync(path.join(dir, 'memory.json'), '{broken');
  const journal = fs.readdirSync(path.join(dir, 'conversations'))[0];
  fs.appendFileSync(path.join(dir, 'conversations', journal), '{torn');
  const restored = f.store();
  assert.equal(restored.read().history.at(-1).content, 'Последнее');
});
test('repeated saves and restarts do not duplicate conversation records', t => {
  const f = fixture(t), messages = [{ role: 'user', content: 'Одинаковое', t: 8 }];
  f.store().save({ history: messages });
  f.store().save({ history: messages });
  const dir = path.join(f.root, 'brain-neighbour/memory/conversations');
  assert.equal(fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8').trim().split('\n').length, 1);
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
  const f = fixture(t), facts = Array.from({length:150}, (_,i) => i ? 'Факт номер ' + i : 'Попугая зовут Аркадий');
  f.store().save({ facts });
  const restarted = f.store();
  assert.equal(restarted.read().facts.length,150);
  assert.match(restarted.recall('Аркадий').join(' '),/Попугая/);
});
