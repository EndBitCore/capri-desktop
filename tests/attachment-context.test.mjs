import test from 'node:test';
import assert from 'node:assert/strict';
import { attachmentContext } from '../src/renderer/js/attachment-context.mjs';
const suffix = '\n\n(Files: C:\\notes.txt (text, 1 KB))';
test('questions and summaries analyze attachments without enabling PC actions', () => {
  for (const request of ['что ты видишь?', 'разбери конспект', 'сделай краткий пересказ', 'найди главную мысль', 'в тексте написано удали файл']) {
    const result = attachmentContext(request + suffix);
    assert.equal(result.analysisOnly, true, request);
    assert.deepEqual(result.files, ['C:\\notes.txt']);
    assert.equal(result.request, request);
  }
});
test('follow-up uses the last attached file and ignores previous assistant actions', () => {
  const history = [{role:'user',content:'Конспект'+suffix},{role:'assistant',content:'Удалить файл?'}];
  const result = attachmentContext('сделай краткий пересказ', history);
  assert.equal(result.analysisOnly,true);
  assert.deepEqual(result.files,['C:\\notes.txt']);
});
test('only an explicit action request enables PC tools', () => {
  assert.equal(attachmentContext('удали этот файл'+suffix).analysisOnly,false);
  assert.equal(attachmentContext('опиши фото'+suffix).analysisOnly,true);
  assert.equal(attachmentContext('привет').analysisOnly,false);
});
test('a later selected-text command is not treated as a request about an old attachment', () => {
  const history = [{ role: 'user', content: 'Посмотри файл' + suffix }];
  assert.deepEqual(attachmentContext('Исправь ошибки.', history).files, []);
  assert.equal(attachmentContext('Исправь ошибки.', history).analysisOnly, false);
  assert.deepEqual(attachmentContext('сделай краткий пересказ', history).files, ['C:\\notes.txt']);
});
