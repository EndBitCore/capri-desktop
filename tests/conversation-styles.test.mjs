import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Chat } = await import('../src/renderer/js/chat.js');
const { DIALOG_STYLES, selectedRole, selectedCharacter, expressiveStyle, roleInstructions } = await import('../src/renderer/js/role.js');

const styles = ['capri', 'sweet', 'neutral', 'strict', 'none'];
const chatFor = custom => Object.assign(Object.create(Chat.prototype), {
  brain: { lang: 'ru', custom }, history: [], apps: [], hands: true,
  bond: { persona: () => 'OLD_BOND_CHARACTER', moodLine: () => 'OLD_BOND_MOOD' },
  jealousy: { context: () => 'OLD_JEALOUSY' },
});

test('only the five new profiles are exposed; Capri is the default', () => {
  assert.deepEqual(Object.keys(DIALOG_STYLES), styles);
  assert.match(selectedCharacter(), /Active conversation style: Capri/);
  assert.match(selectedRole(), /Play Capri/);
  assert.notEqual(DIALOG_STYLES.sweet, DIALOG_STYLES.neutral);
  assert.notEqual(DIALOG_STYLES.strict, DIALOG_STYLES.none);
});

test('each selected style reaches chat, screen descriptions, live style notes and review instructions', () => {
  for (const dialogStyle of styles) {
    const chat = chatFor({ dialogStyle });
    for (const prompt of [chat.persona(), chat.lookPersona(), chat.styleNote(), roleInstructions(chat.brain.custom)]) {
      assert.ok(prompt.includes(DIALOG_STYLES[dialogStyle]), dialogStyle);
    }
  }
});

test('none ignores saved roleplay without deleting the saved custom text or factual context', () => {
  const custom = { dialogStyle: 'none', role: 'OLD_FICTIONAL_IDENTITY', character: 'OLD_CUSTOM_CHARACTER', persona: 'OLD_USER_PERSONA', userName: 'Ира' };
  const chat = chatFor(custom);
  for (const prompt of [chat.persona(), chat.lookPersona(), roleInstructions(custom), chat.dynamicLines(true).join('\n')]) {
    assert.doesNotMatch(prompt, /OLD_FICTIONAL_IDENTITY|OLD_CUSTOM_CHARACTER|OLD_USER_PERSONA|OLD_BOND_CHARACTER|OLD_BOND_MOOD|OLD_JEALOUSY|Play Capri/);
  }
  assert.match(chat.persona(), /Ира/);
  assert.equal(custom.character, 'OLD_CUSTOM_CHARACTER');
  custom.dialogStyle = 'capri';
  assert.match(chat.persona(), /OLD_FICTIONAL_IDENTITY/);
  assert.match(chat.persona(), /OLD_CUSTOM_CHARACTER/);
});

test('restrained profiles do not inherit relationship or mood roleplay; expressive profiles retain it', () => {
  for (const dialogStyle of styles) {
    const chat = chatFor({ dialogStyle });
    assert.equal(expressiveStyle(chat.brain.custom), ['capri', 'sweet'].includes(dialogStyle));
    for (const prompt of [chat.lookPersona(), chat.dynamicLines(true).join('\n')]) {
      if (expressiveStyle(chat.brain.custom)) assert.match(prompt, /OLD_BOND_CHARACTER/);
      else assert.doesNotMatch(prompt, /OLD_BOND_CHARACTER|OLD_BOND_MOOD|OLD_JEALOUSY/);
    }
  }
});
