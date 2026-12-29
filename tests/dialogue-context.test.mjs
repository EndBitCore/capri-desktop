import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDialogue } from '../src/renderer/js/dialogue-context.mjs';

test('explicit callbacks recover an older exchange within the window', () => {
  const history = [
    { role: 'user', content: 'Обсудим зелёный браузер' },
    { role: 'assistant', content: 'Браузер готов' },
    ...Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'Другая тема' })),
    { role: 'user', content: 'Помнишь зелёный браузер?' },
  ];
  const selected = selectDialogue(history, 8);
  assert.ok(selected.length <= 8);
  assert.equal(selected[2].role, 'user');
  assert.equal(selected[0], history[0]);
  assert.equal(selected.at(-1), history.at(-1));
  assert.deepEqual(selectDialogue(history.slice(0, -1), 8), history.slice(4, -1));
});
