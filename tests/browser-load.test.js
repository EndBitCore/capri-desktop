'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const loadPage = require('../src/main/browser-load');

test('aborted load waits for the Google redirect to finish', async () => {
  const wc = new EventEmitter();
  wc.getURL = () => 'https://www.google.com/search?udm=26&redirected=1';
  wc.loadURL = async () => {
    setImmediate(() => wc.emit('did-finish-load'));
    throw Object.assign(new Error('aborted'), { errno: -3 });
  };
  await loadPage(wc, 'https://www.google.com/search?udm=26');
  assert.equal(wc.listenerCount('did-finish-load'), 0);
});

test('real navigation failures remain errors', async () => {
  const wc = new EventEmitter();
  wc.loadURL = async () => { throw Object.assign(new Error('disconnected'), { errno: -106 }); };
  await assert.rejects(loadPage(wc, 'https://www.google.com/'), /disconnected/);
  assert.equal(wc.listenerCount('did-fail-load'), 0);
});

test('a failed redirect is not treated as success', async () => {
  const wc = new EventEmitter();
  wc.loadURL = async () => {
    setImmediate(() => wc.emit('did-fail-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', '', true));
    throw Object.assign(new Error('aborted'), { errno: -3 });
  };
  await assert.rejects(loadPage(wc, 'https://www.google.com/'), /ERR_NAME_NOT_RESOLVED/);
});
