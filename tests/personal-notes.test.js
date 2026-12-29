'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { learnNotes, notesPrompt, relevantNotes } = require('../src/main/personal-notes');
test('chat only recalls concrete personal topics, including manual notes', () => {
  const cat = {text:'Моего кота зовут Барсик',source:'manual'};
  const color = {text:'Мой любимый цвет синий',source:'manual'};
  const memory = {factRecords:({excludeThreads}) => {
    assert.deepEqual(excludeThreads,['hidden']);
    return [cat,color,{text:'Моя любимая игра — Apex'}, {subject:'capri',text:'Мой любимый цвет красный'}];
  }};
  const recall = question => relevantNotes(memory,question,['hidden']);
  for (const q of ['Привет!', 'Как дела?', 'Почему коты мурлыкают?', 'Как мне поменять цвет кнопки?', 'Где скачать игру?', 'Что ты помнишь про музыку?']) {
    assert.deepEqual(recall(q), [], q);
  }
  assert.deepEqual(recall('Как зовут моего кота?'), [cat]);
  assert.deepEqual(recall('Какой мой любимый цвет?'), [color]);
  assert.deepEqual(recall('Как меня зовут?'), []);
  assert.equal(recall('Какой твой любимый цвет?')[0].subject, 'capri');
  assert.equal(recall('Что ты помнишь обо мне?').length, 3);
});
test('user and Capri retain distinct preferences; Capri does not silently change her taste', () => {
  let notes = learnNotes([], [{ role: 'user', content: 'Мой любимый цвет — синий.' }, { role: 'assistant', content: 'Мой любимый цвет — красный.' }]);
  assert.equal(notes.length, 2);
  notes = learnNotes(notes, [{ role: 'assistant', content: 'Мой любимый цвет — зелёный.' }]);
  assert.match(notes.find(n => n.subject === 'capri').text, /красный/);
  assert.match(notesPrompt(notes), /User:.*синий/);
});
test('a question about someone else is not a remembered preference', () => {
  assert.equal(learnNotes([], [{ role: 'user', content: 'Какой твой любимый цвет?' }]).length, 0);
});
test('durable personal facts are extracted while small talk and questions stay out', () => {
  const notes = learnNotes([], [
    { role: 'user', content: 'Привет, как дела?' },
    { role: 'user', content: 'У меня есть кот Барсик.', t: 1 },
    { role: 'user', content: 'Я разрабатываю игру про космос.', t: 2 },
    { role: 'user', content: 'Как назвать моего кота?' },
  ]);
  assert.deepEqual(notes.map(note => note.kind).sort(), ['pets', 'projects']);
});
test('likes and dislikes are learned from explicit statements, not questions or reported speech', () => {
  const notes = learnNotes([], [
    { role: 'user', content: 'Мне нравится джаз.' },
    { role: 'user', content: 'Я не люблю кофе.' },
    { role: 'user', content: 'Мне нравится кофе?' },
    { role: 'user', content: 'Он сказал: мне нравится чай.' },
  ]);
  assert.equal(notes.length, 2);
  assert.ok(notes.some(n => n.text === 'Нравится: джаз'));
  assert.ok(notes.some(n => n.text === 'Не нравится: кофе'));
  const changed = learnNotes(notes, [{ role: 'user', content: 'Я люблю кофе.' }]);
  assert.equal(changed.length, 2);
  assert.ok(changed.some(n => n.text === 'Нравится: кофе'));
});
test('conversation history is restored from SQLite after restart', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { createMemoryStore } = require('../src/main/memory-store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-notes-test-'));
  const history = [{ role: 'user', content: 'Проверка полного текста', t: 1 }];
  const first = createMemoryStore({ dir: () => dir });
  first.save({ history, threads: [{ id: 'one', history }] });
  const snapshot = JSON.parse(fs.readFileSync(path.join(dir, 'memory.json')));
  assert.equal(snapshot.threads[0].history, undefined);
  first.close();
  const restored = createMemoryStore({ dir: () => dir });
  assert.deepEqual(restored.threadHistory('one').map(({ role, content, t }) => ({ role, content, t })), history);
  restored.close();
});
