'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { gameWindow } = require('../src/main/resource-policy');

test('game budget survives switching to chat and ends when the game window disappears', () => {
  const allWins = [{ id: 1 }, { id: 2 }];
  const id = gameWindow(null, { fg: 1, game: 'Game', allWins });
  assert.equal(id, 1);
  assert.equal(gameWindow(id, { fg: 2, allWins }), 1);
  assert.equal(gameWindow(id, { fg: 2, allWins: [{ id: 2 }] }), null);
});

test('fullscreen apps receive the same budget; the overlay and ordinary maximized windows do not', () => {
  assert.equal(gameWindow(null, { fg: 3, wins: [{ id: 3, fullscreen: true }] }), 3);
  assert.equal(gameWindow(null, { fg: 3, wins: [{ id: 3, max: true }] }), null);
  assert.equal(gameWindow(null, { fg: 99, wins: [{ id: 3, fullscreen: true }] }), null);
});
