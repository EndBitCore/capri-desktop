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
