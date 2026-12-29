import test from 'node:test';
import assert from 'node:assert/strict';
import { attachmentContext } from '../src/renderer/js/attachment-context.mjs';
import { mergeAttachments, splitFiles } from '../src/renderer/js/chat-attachments.mjs';

test('mixed attachments keep their order and names in the chat and model context', () => {
  const paths = ['C:\\work\\photo (2).png', 'C:\\work\\take; final.mp4', 'C:\\work\\notes.txt'];
  const text = `Сравни вложения\n\n(Files: ${paths[0]} (image, 83 KB); ${paths[1]} (video, 2 MB); ${paths[2]} (text, 1 KB))`;
  const {files} = splitFiles(text);
  assert.deepEqual(files.map(file => file.path), paths);
  assert.deepEqual(files.map(file => file.kind), ['image', 'video', 'text']);
  assert.deepEqual(attachmentContext(text).files, paths);
  assert.deepEqual(mergeAttachments(files.slice(0, 1), files), files);
});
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
