import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { Chat } = await import('../src/renderer/js/chat.js');
const { Listen } = await import('../src/renderer/js/listen.js');
const { roleInstructions } = await import('../src/renderer/js/role.js');
const { Panel } = await import('../src/renderer/js/panel.js');
const { speechRole, imageRules } = await import('../src/renderer/js/role.js');

function chatFor(custom = {}) {
  return Object.assign(Object.create(Chat.prototype), { brain: { lang: 'ru', custom }, history: [], apps: [], hands: true });
}

test('Capri identity survives chat, screen and review prompts without an unsolicited backend introduction', () => {
  const chat = chatFor();
  for (const prompt of [chat.persona(), chat.lookPersona(), roleInstructions({})]) {
    assert.match(prompt, /you are Capri, the Project Capricorn composite construct/);
    assert.match(prompt, /never infer that configuration from your pretrained self-description/);
  }
  assert.doesNotMatch(chat.persona(), /You are an AI companion playing the selected role/);
  chat.brain.custom = { dialogStyle: 'none' };
  assert.doesNotMatch(chat.persona(), /Identity in conversation: you are Capri/);
});

test('dialogue cycles cover every unique line without repeats at cycle boundaries', async () => {
  const { pickLine } = await import('../src/renderer/js/util.js');
  const lines = ['one', 'two', 'three', 'four'];
  let last;
  for (let cycle = 0; cycle < 12; cycle++) {
    const batch = Array.from({ length: lines.length }, () => pickLine(lines));
    assert.equal(new Set(batch).size, lines.length);
    assert.notEqual(batch[0], last);
    last = batch.at(-1);
  }
  lines.splice(0, lines.length, 'new');
  assert.equal(pickLine(lines), 'new');
  assert.equal(pickLine([]), undefined);
  const duplicates = ['a', 'a', 'b'];
  assert.deepEqual(new Set([pickLine(duplicates), pickLine(duplicates)]), new Set(['a', 'b']));
});
test('the saved conversation window still bounds model context without a visible memory control', () => {
  const chat = chatFor();
  const history = Array.from({ length: 121 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `Message ${i}` }));
  for (const count of [10,20,30,40,60,80,100]) {
    chat.brain.custom.chatMemory = count;
    assert.equal(chat.window, count);
    const request = chat.buildMessages(history);
    assert.ok(request.length <= count + 1);
    assert.equal(request[1].role, 'user');
    assert.equal(request.at(-1).content, 'Message 120');
    assert.ok(!request.some(m => m.content === 'Message 0'));
  }
});

test('custom roles and character changes reach chat, screen answers and review instructions', () => {
  const chat = chatFor({ role: 'You are Mira, a history teacher.', character: 'Use a formal tone. No teasing.', dialogStyle: 'strict' });
  for (const prompt of [chat.persona(), chat.lookPersona(), roleInstructions(chat.brain.custom)]) {
    assert.match(prompt, /You are Mira, a history teacher/);
    assert.match(prompt, /Use a formal tone\. No teasing/);
    assert.match(prompt, /Active conversation style: strict/);
    assert.doesNotMatch(prompt, /Play Capri, a warm cyberpunk/);
  }
  assert.doesNotMatch(chat.persona(), /Let your feelings show: react first/);
  chat.brain.custom.role = 'You are a maths tutor.';
  chat.brain.custom.character = 'Answer precisely in numbered steps.';
  const request = chat.buildMessages([{ role: 'user', content: 'Explain fractions.' }]);
  assert.match(request[0].content, /maths tutor/);
  assert.match(request[0].content, /numbered steps/);
  assert.doesNotMatch(request[0].content, /history teacher/);
});

test('microphone options reach the live controller', () => {
  const tunes = [];
  const listener = Object.assign(Object.create(Listen.prototype), {
    mode: 'wake', configured: true, hear: { tune: value => { tunes.push(value); return false; }, stop() {} },
    pc: { tune() {} }, setPc() {},
  });
  listener.configure({ listen: 'wake', voiceOn: false, earsClean: true, micEcho: false, micBoost: 200, micGate: 25, earsPause: .6, earsSens: 'high', micId: 'chosen-device', bargeIn: 'off' });
  assert.equal(tunes[0].echo, false); assert.equal(tunes[0].clean, true);
  assert.equal(tunes[0].boost, 200); assert.equal(tunes[0].gate, 25);
  assert.equal(tunes[0].pause, .6); assert.equal(tunes[0].sens, 'high');
  assert.equal(tunes[0].micId, 'chosen-device');
  listener.configure({ listen: 'wake', voiceOn: true, earsClean: false });
  assert.equal(tunes[1].echo, false);
});

test('PC control and provider changes update an already open chat without reopening it', async () => {
  const chat = chatFor({ pcControl: false });
  chat.panel = { current: { chat: {} }, tag: { textContent: '' } };
  chat.configure({ provider: 'capri', pcControl: false, chatModel: 'model-a' });
  assert.equal(chat.hands, false);
  assert.equal(await chat.doNow({ kind: 'pc', action: 'volume' }), null);
  assert.equal(await chat.after('[[open: notepad]]', 'Opening', { kind: 'open' }, null, 'open notepad'), undefined);
  assert.match(chat.powers()[0], /PC action tools are disabled/);
  chat.configure({ provider: 'capri', pcControl: true, chatModel: 'model-b' });
  assert.equal(chat.hands, true); assert.equal(chat.agent, false);
  assert.equal(chat.panel.tag.textContent, 'model-b');
  chat.configure({ provider: 'claude', pcControl: true });
  assert.equal(chat.agent, true); assert.equal(chat.hands, false);
  chat.configure({ provider: 'custom', pcControl: true });
  assert.equal(chat.agent, false); assert.equal(chat.hands, true);
});


test('swearing selects a distinct speech role without overwriting identity or enabling adult topics', () => {
  const custom = { role: 'You are Mira.', character: 'Keep practical answers useful.', allowSwearing: true, adultMode: false };
  const saved = JSON.stringify(custom);
  const chat = chatFor(custom);
  for (const prompt of [chat.persona(), chat.lookPersona(), roleInstructions(custom)]) {
    assert.match(prompt, /Speech role: strong language/);
    assert.match(prompt, /active conversational style/);
    assert.match(prompt, /You are Mira/);
    assert.match(prompt, /Adult topics are off/);
  }
  assert.equal(JSON.stringify(custom), saved);
  custom.allowSwearing = false;
  assert.match(speechRole(custom), /Speech role: neutral language/);
  assert.doesNotMatch(chat.persona(), /Speech role: strong language/);
  custom.adultMode = true;
  assert.match(imageRules(custom), /18\+ image mode is on/);
  assert.match(chat.persona(), /Speech role: neutral language/);
});




test('legacy expanded preference cannot reveal an active reply draft', () => {
 const priorDocument = globalThis.document;
 globalThis.document = {documentElement:{lang:'ru'}};
 const children=Array.from({length:3},()=>({hidden:false,textContent:''}));
 const panel=Object.assign(Object.create(Panel.prototype),{current:{chat:true},thinkingEl:{hidden:true,children},place(){}});
 const now={since:Date.now(),steps:[{kind:'tool',text:'Checking result'}],text:'Provider draft'};
 try {
  panel.setThinking(now,'expanded');assert.equal(panel.thinkingEl.hidden,false);assert.equal(children[2].hidden,false);assert.match(children[2].textContent,/Provider draft/);
  panel.setThinking(now,'collapsed');assert.equal(panel.thinkingEl.hidden,false);assert.equal(children[2].hidden,true);
  panel.setThinking(now,'hidden');assert.equal(panel.thinkingEl.hidden,true);
  const chat=Object.assign(chatFor(),{panel,lastThinking:now});
  panel.setThinking(now,'expanded');
  chat.configure({llmThinkingDisplay:'expanded'});assert.equal(panel.thinkingEl.hidden,true);
 } finally {clearInterval(panel.thinkingClock);globalThis.document=priorDocument;}
});
