'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {list, remove} = require('../src/main/timer-queue');

function fixture() {
  const made = Date.now();
  return {
    powerTimer: {id:'power', made, what:'shutdown', at:made+25000},
    reminders: [
      {id:'desktop', source:'desktop', timer:true, at:made+40000, text:'work'},
      {id:'chat', timer:true, at:made+10000, text:'tea'},
      {id:'expired', timer:true, at:made-1},
      {id:'reminder', at:made+30000, text:'call'},
      {id:'island', timer:true, at:made+20000, text:'lunch'},
    ],
  };
}
test('all sources share one active queue, sorted by deadline', () => {
  const cfg = fixture();
  assert.deepEqual(list(cfg).map(t=>t.id), ['chat','island','power','reminder','desktop']);
  cfg.powerTimer.what='restart';
  assert.equal(list(cfg)[2].kind,'restart');
  cfg.powerTimer.made=0;
  assert.equal(list(cfg).some(t=>t.id==='power'),false);
  assert.deepEqual(list(cfg,Date.now()+50000),[]);
});
test('removing a chat timer leaves other sources alone', async () => {
  const cfg = fixture();
  await remove(cfg,'chat',patch=>Object.assign(cfg,patch),()=>assert.fail());
  assert.deepEqual(list(cfg).map(t=>t.id),['island','power','reminder','desktop']);
});
test('power cancellation is delegated only for the current id and failure keeps the timer', async () => {
  const cfg = fixture();
  const save = () => assert.fail();
  assert.equal((await remove(cfg,'old',save,()=>assert.fail())).ok,false);
  await assert.rejects(remove(cfg,'power',save,async()=>false),/Windows/);
  assert.ok(list(cfg).some(t=>t.id==='power'));
  await remove(cfg,'power',save,async()=>{cfg.powerTimer=null;return true;});
  assert.equal(list(cfg).some(t=>t.id==='power'),false);
});
