import test from 'node:test';
import assert from 'node:assert/strict';
import { moodNote, withMood, replyFeeling } from '../src/renderer/js/mood-behavior.js';

const angry = { preview: true, dominant: 'angry', mix: [{ kind: 'angry', weight: 1 }] };

test('the latest user request receives the current mood without rewriting history or attachments', () => {
  const messages = [{ role: 'system', content: 'Identity' }, { role: 'user', content: 'раньше' }, { role: 'assistant', content: 'привет' }, { role: 'user', content: 'как дела?' }];
  const changed = withMood(messages, angry);
  assert.equal(messages.at(-1).content, 'как дела?');
  assert.equal(changed[0], messages[0]);
  assert.equal(changed[1], messages[1]);
  assert.ok(changed.at(-1).content.startsWith('как дела?'));
  assert.match(changed.at(-1).content, /Irritable and firm/);
  assert.match(changed.at(-1).content, /\[\[feel: angry\]\]/);
  const picture = { type: 'image_url', image_url: { url: 'image' } };
  const imageRequest = withMood([{ role: 'user', content: [picture] }], angry);
  assert.equal(imageRequest[0].content[0], picture);
  assert.match(imageRequest[0].content[1].text, /CURRENT EMOTIONAL STATE/);
});

test('mixed mood retains both behaviours and does not replace facts or established tastes', () => {
  const note = moodNote({ dominant: 'angry', mix: [{ kind: 'angry', weight: .6 }, { kind: 'sad', weight: .4 }] });
  assert.match(note, /angry: 60%/);
  assert.match(note, /sad: 40%/);
  assert.match(note, /Subdued and reflective/);
  assert.match(note, /not facts or commitments/);
  assert.match(note, /Previous mood is context, not a target to repeat/);
  assert.equal(moodNote({ mix: [{ kind: 'unknown', weight: 1 }] }), '');
});

test('manual mood controls expression even when the model omits or contradicts its emotional tag', () => {
  assert.equal(replyFeeling('joy', angry), 'angry');
  assert.equal(replyFeeling('', angry), 'angry');
  assert.equal(replyFeeling('joy', { ...angry, preview: false }), 'joy');
  assert.equal(replyFeeling('', { ...angry, preview: false }), 'angry');
});

test('streamed voice and face use the same mood, and forced replies do not feed automatic memory', async () => {
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  globalThis.window = globalThis;
  const { Chat } = await import('../src/renderer/js/chat.js');
  const chat = Object.create(Chat.prototype);
  const heard = [], faces = [], remembered = [];
  Object.assign(chat, {
    turn: 123, answer: '', replyMood: angry, brain: { lang: 'ru' },
    host: { mood: (...args) => remembered.push(args) },
    panel: { setFace: face => faces.push(face), stream() {} },
    vc: { voiceOn: true, said: (_text, _done, meta) => heard.push(meta.feel) }, live() {}, voice: { play() {} },
  });
  chat.onDelta(123, '[[feel: joy]] Сейчас злюсь.');
  assert.deepEqual(heard, ['angry']);
  assert.deepEqual(faces, ['many']);
  assert.deepEqual(remembered, []);
  chat.replyMood = { ...angry, preview: false };
  chat.recordFeeling('curious', 123);
  chat.recordFeeling('curious', 123);
  assert.equal(remembered.length, 1);
});
