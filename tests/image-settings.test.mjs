import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as identity from '../src/renderer/js/role.js';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const source = fs.readFileSync(new URL('../src/main/main.js', import.meta.url), 'utf8');
function declaration(name) {
  const start = source.search(new RegExp(`^async function ${name}\\(`, 'm'));
  assert.ok(start >= 0);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

test('adult image settings reach the real vision request and the descriptive second pass independently of swearing', async () => {
  for (const adultMode of [false, true]) for (const allowSwearing of [false, true]) for (const describeFirst of [false, true]) {
    const cfg = { provider: 'custom', adultMode, allowSwearing };
    const requests = [];
    const ctx = vm.createContext({
      snaps: new Map([['picture', 'test-image-data']]),
      config: { load: () => cfg }, rolePrompt: Promise.resolve(identity),
      chatModels: ['vision-model'], pickModel: () => 'vision-model', llmConfig: cfg => cfg,
      llm: { PROVIDERS: { custom: {} }, chat: async (_provider, _cfg, request) => { requests.push(request); return 'An adult person is visible.'; } },
      AbortSignal, Buffer, nativeImage: { createFromBuffer: () => ({}) }, ocrHint: async () => '',
      DESCRIBE: 'Describe the visible image.', thoughts: { add() {} },
    });
    vm.runInContext(declaration('sayAboutSnapOnce'), ctx);
    vm.runInContext(declaration('sayAboutSnap'), ctx);
    const result = await ctx.sayAboutSnap({ id: 'picture', persona: 'Keep the selected role.', prompt: 'Describe the image factually.', describeFirst, maxTokens: 300 });
    assert.equal(result.ok, true);
    assert.equal(requests.length, describeFirst ? 2 : 1);
    for (const request of requests) {
      assert.match(request.messages[0].content, adultMode ? /18\+ image mode is on/ : /18\+ image mode is off/);
      assert.match(request.messages[0].content, /Respect the requested output format/);
      assert.match(request.messages[0].content, /model and provider retain their own restrictions/);
    }
    const last = requests[0].messages.at(-1);
    assert.ok(Array.isArray(last.content));
    assert.equal(last.content[1].image_url.url, 'data:image/jpeg;base64,test-image-data');
  }
});

test('explicit local vision selection routes the image to that exact model', async () => {
  const cfg={provider:'custom',visionModel:'heretic'};
  const requests=[];
  const models=[{name:'heretic',eyes:'heretic-mmproj.gguf'},{name:'gemma4',eyes:'gemma4-mmproj.gguf'}];
  const ctx=vm.createContext({
    snaps:new Map([['image','base64']]),config:{load:()=>cfg},rolePrompt:Promise.resolve(identity),
    chatModels:['chat-model'],pickModel:()=> 'chat-model',llmConfig:value=>value,
    sibling:{brain:()=>({models})},require:name=>name==='./vision-selection'?require('../src/main/vision-selection'):require(name),
    llm:{PROVIDERS:{custom:{}},chat:async(provider,_cfg,request)=>{requests.push({provider,model:request.model});return 'Описание';}},
    AbortSignal,thoughts:{add(){}},
  });
  vm.runInContext(declaration('sayAboutSnapOnce'),ctx);
  const result=await ctx.sayAboutSnapOnce({id:'image',persona:'',prompt:'Что на экране?'});
  assert.equal(result.ok,true);assert.equal(result.model,'heretic');assert.equal(requests[0].provider,'capri');assert.equal(requests[0].model,'heretic');
  models[0].eyes=null;ctx.snaps.set('image2','base64');
  const missing=await ctx.sayAboutSnapOnce({id:'image2',persona:'',prompt:'Что на экране?'});
  assert.equal(missing.ok,false);assert.match(missing.error,/mmproj/);assert.equal(requests.length,1);
});
