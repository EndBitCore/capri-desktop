'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function actualNewConversation() {
  const source = fs.readFileSync(require.resolve('../src/main/main'), 'utf8');
  const start = source.indexOf('function newConversation() {');
  const end = source.indexOf('\nfunction forgetChats()', start);
  assert.ok(start >= 0 && end > start, 'newConversation source is present');
  return source.slice(start, end);
}

test('newConversation creates a distinct ID each time and preserves existing archives', () => {
  const archived = { id: 'day-2026-12-07', daily: true, day: '2026-12-07', title: '7 декабря 2026', count: 2, search: 'прошлая переписка' };
  const older = { id: 'chat-old', daily: false, title: 'Сохранённый диалог', count: 4, search: 'важный контекст' };
  let state = { activeThread: 'day-2026-12-07', threads: [archived, older], history: [{ role: 'user', content: 'старое сообщение' }], summary: 'старое резюме' };
  let id = 0;
  const calls = [];
  const context = {
    chats: new Map(), summaryAbort: null,
    llm: { resetClaude() {} },
    require(name) { if (name === 'node:crypto') return { randomUUID: () => `uuid-${++id}` }; throw new Error(`unexpected require ${name}`); },
    readMemory: () => state,
    conversationThreads: (value) => value.threads,
    memory: { save(patch) { state = { ...state, ...patch }; return state; } },
    syncProfile() {}, sendCommand(name) { calls.push(name); },
    mainframe: { chat(value) { calls.push(value); } },
    threadPreview(thread) { return { id: thread.id, title: thread.title }; },
    Date,
  };
  vm.runInNewContext(`${actualNewConversation()}\nthis.invoke = newConversation;`, context);

  const first = context.invoke();
  const second = context.invoke();
  assert.notEqual(first.active, second.active);
  assert.match(first.active, /^chat-/);
  assert.match(second.active, /^chat-/);
  assert.equal(state.activeThread, second.active);
  assert.deepEqual(Array.from(state.threads, thread => thread.id), [second.active, first.active, archived.id, older.id]);
  assert.equal(state.threads.find(thread => thread.id === archived.id).search, archived.search);
  assert.equal(state.threads.find(thread => thread.id === older.id).search, older.search);
  assert.equal(state.history.length, 0);
  assert.equal(state.summary, null);
  assert.equal(calls.filter(call => call === 'chatThread').length, 2);
});

test('daily chat rolls over on a new user turn and keeps a late reply with its question', () => {
  const source = fs.readFileSync(require.resolve('../src/main/main'), 'utf8');
  const code = [
    source.slice(source.indexOf('function localDate('), source.indexOf('function excludedThreads')),
    source.slice(source.indexOf('function saveMemory('), source.indexOf('function switchConversation(')),
  ].join('\n');
  const first = { role: 'user', content: 'Вопрос вечером', t: +new Date(2026, 11, 12, 23, 58) };
  const late = { role: 'assistant', content: 'Ответ после полуночи', t: +new Date(2026, 11, 13, 0, 1) };
  const next = { role: 'user', content: 'Вопрос утром', t: +new Date(2026, 11, 13, 8, 0) };
  let state = { activeThread: 'day-2026-12-12', threads: [
    { id: 'day-2026-12-12', day: '2026-12-12', daily: true, remember: true },
    { id: 'chat-named', title: 'Именованный разговор', daily: false },
  ], history: [first] };
  const archives = new Map();
  const memory = {
    read: () => state, threadHistory: id => archives.get(id) || [], upsertFacts() {},
    save(patch) { state = { ...state, ...patch }; archives.set(state.activeThread, state.history); return state; },
  };
  const context = {
    console, Date, memory, readMemory: memory.read, conversationThreads: data => [...data.threads],
    messageIdentity: m => `${m.t}:${m.role}:${m.content}`, require: () => ({ learnNotes: () => [] }), syncProfile() {},
  };
  vm.runInNewContext(`${code}\nthis.save = saveMemory;`, context);
  context.save({ history: [first, late] });
  assert.equal(state.activeThread, 'day-2026-12-12');
  assert.deepEqual(Array.from(state.history, m => m.content), [first.content, late.content]);
  context.save({ history: [first, late, next] });
  assert.equal(state.activeThread, 'day-2026-12-13');
  assert.deepEqual(Array.from(state.history, m => m.content), [next.content]);
  assert.deepEqual(Array.from(archives.get('day-2026-12-12'), m => m.content), [first.content, late.content]);
  assert.ok(state.threads.some(thread => thread.title === 'Именованный разговор'));
});
