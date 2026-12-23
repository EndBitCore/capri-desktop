'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recallQuery, needsAttributionLookup, searchQuery } = require('../src/main/dialogue-context');

test('named channel attribution triggers research without an explicit search command', () => {
  const question = 'Кто ведёт канал «Утопия Шоу»?';
  assert.equal(needsAttributionLookup(question), true);
  assert.match(searchQuery(question), /Утопия Шоу/);
  assert.equal(needsAttributionLookup('Who runs the YouTube channel Utopia Show?'), true);
  assert.equal(needsAttributionLookup('Кто ведёт канал?'), false);
  assert.equal(needsAttributionLookup('Кто сегодня идёт гулять?'), false);
});

test('short follow-up retrieves the previous user subject without trusting Capri as evidence', () => {
  const messages = [
    { role: 'user', content: 'Расскажи про мой проект космической игры' },
    { role: 'assistant', content: 'В ней точно есть драконы.' },
    { role: 'user', content: 'А что насчёт него?' },
  ];
  const query = recallQuery(messages, 'А что насчёт него?');
  assert.match(query, /космической игры/);
  assert.doesNotMatch(query, /драконы/);
  assert.equal(recallQuery(messages, 'Объясни устройство нейросети подробно'), 'Объясни устройство нейросети подробно');
});
