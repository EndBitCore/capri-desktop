import test from 'node:test';
import assert from 'node:assert/strict';
import { linesFor } from '../src/renderer/js/lines.js';
import controlLines from '../src/main/control-lines.js';

globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { Pc, gameLineKey } = await import('../src/renderer/js/pc.js');
const { Brain } = await import('../src/renderer/js/brain.js');

test('the Russian built-in phrases drop the crown and rotate control confirmations', () => {
  assert.doesNotMatch(JSON.stringify([linesFor('ru'), controlLines.LINES.ru]), /корон/iu);
  const length = controlLines.LINES.ru.start.length;
  assert.equal(new Set(Array.from({ length }, () => controlLines.line('ru', 'start'))).size, length);
});

test('custom copies of the rare lines do not enter the ordinary idle draw', (t) => {
  t.mock.method(Math, 'random', () => 0);
  const brain = new Brain({ lang: 'ru' });
  brain.custom.myLines = ['«Тихая ночь в Сети.»', 'Побуду рядом, пока ты занят.', 'Третья реплика.'];
  assert.equal(brain.idleLine(), 'Третья реплика.');
  assert.deepEqual(brain.t.pet.highRare, ['Побуду рядом, пока ты занят.']);
  assert.ok(brain.t.rareLate.includes('Тихая ночь в Сети.'));
});

test('game references match game names and not other Cyberpunk content', () => {
  assert.equal(gameLineKey('Cyberpunk 2077'), 'cyberpunk');
  assert.equal(gameLineKey('Doki Doki Literature Club Plus!'), 'ddlc');
  assert.equal(gameLineKey('DDLC'), 'ddlc');
  assert.equal(gameLineKey('Cyberpunk: Edgerunners'), null);
  for (const [name, key] of [
    ['SILENT HILL 2', 'silentHill'], ['DARK SOULS III', 'souls'], ['ELDEN RING', 'souls'],
    ['Resident Evil Village', 'residentEvil'], ['Minecraft for Windows', 'minecraft'],
    ['Terraria', 'terraria'], ['The Witcher 3: Wild Hunt', 'witcher'],
    ['Counter-Strike 2', 'shooter'], ['VALORANT', 'shooter'], ['Grand Theft Auto V Enhanced', 'gta'],
    ['Deadlock', 'deadlock'], ['Apex Legends', 'apex'], ['Don’t Starve Together', 'dontStarve'],
    ['Factorio', 'factory'], ['Satisfactory', 'factory'], ['Team Fortress 2', 'tf2'],
    ['The Binding of Isaac: Rebirth', 'isaac'], ["Garry's Mod", 'garrysMod'],
    ['Subnautica', 'subnautica'], ['Titanfall 2', 'titanfall'], ['Dead by Daylight', 'deadByDaylight'],
  ]) assert.equal(gameLineKey(name), key);
  assert.equal(gameLineKey('Krita'), null);
});

test('game launches roll for references once per window across focus changes', (t) => {
  let now = 1000;
  let roll = 0.5;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(Math, 'random', () => roll);
  const messages = [];
  const pc = Object.assign(Object.create(Pc.prototype), {
    brain: { t: linesFor('ru') },
    enabled: true,
    gameChatter: () => true,
    windowEntries: new Map(),
    capri: { stowed: true, hidden: true },
    panel: { say: msg => Boolean(messages.push(msg)) },
    chat: {},
    guide: {},
  });
  const game = { fg: 12, game: 'Cyberpunk 2077' };
  pc.onWindows(game);
  now += 5000;
  pc.checkGame();
  assert.equal(messages.length, 0);
  now += 1000;
  pc.checkGame();
  assert.equal(messages[0].line, linesFor('ru').pc.gameEntry.cyberpunk[0]);
  roll = 0.005;
  pc.onWindows({ fg: 33 });
  now += 9000;
  pc.checkGame();
  pc.onWindows(game);
  now += 6000;
  pc.checkGame();
  assert.equal(messages.length, 1);
  now += 20 * 60000;
  pc.checkGame();
  assert.equal(messages.length, 1);

  pc.onWindows({ fg: 33, destroyed: [12] });
  now += 9000;
  pc.checkGame();
  pc.onWindows(game);
  now += 6000;
  pc.checkGame();
  assert.equal(messages[1].line, 'Вот бы сейчас на Луну, да?');
  assert.equal(messages.length, 2);

  pc.onWindows({ fg: 42, game: 'Doki Doki Literature Club' });
  now += 6000;
  pc.checkGame();
  assert.ok(linesFor('ru').pc.gameRare.ddlc.includes(messages[2].line));

  pc.onWindows({ fg: 45, game: 'Apex Legends' });
  now += 6000;
  pc.checkGame();
  assert.ok(linesFor('ru').pc.gameEntry.apex.includes(messages[3].line));
});

test('Krita gets one launch line without entering game mode', () => {
  const messages = [];
  const pc = Object.assign(Object.create(Pc.prototype), {
    brain: { t: linesFor('ru') },
    enabled: true,
    windowEntries: new Map(),
    gameChatter: () => true,
    capri: { stowed: false, stow: () => assert.fail('Krita is not a game') },
    panel: { say: msg => messages.push(msg.line) },
    chat: {}, guide: {}, game: null,
  });
  const krita = { fg: 21, foregroundApp: 'krita' };
  pc.onWindows(krita);
  pc.onWindows({ fg: 33 });
  pc.onWindows(krita);
  pc.checkGame();
  assert.equal(pc.game, null);
  assert.equal(messages.length, 1);
  assert.ok(linesFor('ru').pc.appEntry.krita.includes(messages[0]));
  pc.onWindows({ fg: 33, destroyed: [21] });
  pc.onWindows(krita);
  assert.equal(messages.length, 2);
  assert.notEqual(messages[0], messages[1]);
});

test('returning from mini-mode gets a matching line on close, while alt-tab is quiet', async (t) => {
  let now = 10000;
  t.mock.method(Date, 'now', () => now);
  const messages = [];
  const pc = Object.assign(Object.create(Pc.prototype), {
    brain: { t: linesFor('ru') },
    enabled: true,
    windowEntries: new Map(),
    capri: { stowed: true, unstow: async () => {} },
    panel: { say: msg => messages.push(msg.line) },
    chat: {}, guide: {}, wantsOut: () => true,
  });
  for (const [closed, elapsed] of [[false, 0], [true, 20 * 60000], [true, 60 * 60000]]) {
    pc.game = { id: 12, started: now, put: true };
    now += elapsed;
    pc.onWindows({ fg: 33, destroyed: closed ? [12] : [] });
    now += 9000;
    pc.checkGame();
    await Promise.resolve();
  }
  assert.equal(messages.length, 2);
  assert.ok(linesFor('ru').pc.gameBack.includes(messages[0]));
  assert.ok(linesFor('ru').pc.gameBackLong.includes(messages[1]));
});
