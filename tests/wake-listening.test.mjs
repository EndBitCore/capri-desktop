import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia=()=>({matches:false});
const {Listen}=await import('../src/renderer/js/listen.js');

function fixture(mode='wake') {
  const calls=[];
  const listener=Object.create(Listen.prototype);
  Object.assign(listener,{mode,dictating:null,echoOf:()=>false, panel:{setMic:state=>calls.push(['mic',state])},
    chat:{open:false,start:async()=>{listener.chat.open=true;calls.push(['open']);},send:text=>calls.push(['send',text])},
    speaker:{playing:false},begin:async()=>calls.push(['begin'])});
  return {listener,calls};
}
test('opening a text chat and playing a reply never start a microphone outside live mode',async()=>{
  for(const mode of ['off','wake','chat']) {
    const {listener,calls}=fixture(mode);
    listener.hear={on:false};listener.chatOpened();await listener.voiceListening(true);
    assert.deepEqual(calls,[],mode);
  }
});
test('wake phrase opens chat, accepts one following request, then returns to waiting',async()=>{
  const {listener,calls}=fixture();
  await listener.heard('разговор с кем-то другим');assert.deepEqual(calls,[]);
  await listener.heard('Эй, Капри');assert.equal(listener.chat.open,true);assert.equal(listener.wakePending,true);
  await listener.heard('Как устроены звёзды?');assert.equal(listener.wakePending,false);
  assert.deepEqual(calls.at(-1),['send','Как устроены звёзды?']);
  const n=calls.length;await listener.heard('это не запрос к Капри');assert.equal(calls.length,n);
});
test('name and request in the same phrase work; live mode needs no name',async()=>{
  const {listener,calls}=fixture();await listener.heard('Эй Капри, привет');
  assert.deepEqual(calls.at(-1),['send','привет']);
  const live=fixture('live');await live.listener.heard('Привет, как дела?');
  assert.deepEqual(live.calls.at(-1),['send','Привет, как дела?']);
});
