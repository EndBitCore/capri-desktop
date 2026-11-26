'use strict';
// What her Russian ears wrote, put right: numbers as digits, English names in English.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fix, numbers } = require('../src/main/speechfix');

test('numbers said in words become digits', () => {
  assert.equal(numbers('открой рул тридцать четыре'), 'открой рул 34');
  assert.equal(numbers('поставь таймер на пять минут'), 'поставь таймер на 5 минут');
  assert.equal(numbers('в две тысячи двадцать шестом году'), 'в две тысячи двадцать шестом году');
  assert.equal(numbers('громкость сто'), 'громкость 100');
  assert.equal(numbers('один раз'), 'один раз');
  assert.equal(numbers('двадцать один пилот'), '21 пилот');
});

test('English names come back in English, whatever their ending', () => {
  assert.equal(fix('открой ютуб'), 'открой YouTube');
  assert.equal(fix('что на ютубе'), 'что на YouTube');
  assert.equal(fix('запусти дискорд и стим'), 'запусти Discord и Steam');
  assert.equal(fix('открой гугл хром'), 'открой Google Chrome');
  assert.equal(fix('открой кс два'), 'открой CS2');
  assert.equal(fix('хромой кот'), 'хромой кот', 'not inside another word');
  assert.equal(fix('Капри, привет'), 'Капри, привет');
});

test('letters said in Russian come back as English letters', () => {
  const { fix } = require('../src/main/speechfix.js');
  assert.equal(fix('найди файл си эй 159'), 'найди файл CA 159');
  assert.equal(fix('джи пи ти'), 'GPT');
  assert.equal(fix('эй ай'), 'AI');
  assert.equal(fix('эй, слушай'), 'эй, слушай');
});

test('"этот акт" is an art', () => {
  assert.equal(require('../src/main/speechfix').fix('найди этот акт в интернете'), 'найди этот арт в интернете');
});
