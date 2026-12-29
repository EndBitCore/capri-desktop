import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
const {Pc,loadReason}=await import('../src/renderer/js/pc.js');
const {crossings,drawWindowCel}=await import('../src/renderer/js/window-cels.mjs');
test('window effects skip covered windows and clip only intersecting covers',()=>{
  const r={x:0,y:0,w:100,h:100};
  let clips=0, fills=0;
  const ctx={globalAlpha:1,save(){},restore(){},beginPath(){},rect(){},clip(){clips++;},fillRect(){fills++;}};
  const item={type:'windowOpen',frames:7,rect:()=>r,covers:()=>[r]};
  drawWindowCel(ctx,item,.5);
  assert.deepEqual([clips,fills],[0,0]);
  item.covers=()=>[{...r,x:100},{...r,x:-50}];
  drawWindowCel(ctx,item,.5);
  assert.deepEqual([clips,fills],[2,1]);
});
function fixture() {
  const lines=[];
  const pc=Object.assign(Object.create(Pc.prototype),{
    enabled:true,capri:{wake(){},free:true,perform(){}},voice:{play(){}},chip:{},
    panel:{say:m=>lines.push(m.line)},brain:{t:{pc:{hot:['CPU'],cool:['OK'],offline:['Lost'],online:['Back']}}},
    guide:{},chat:{},hotAt:-Infinity,hotSince:0,lines,
  });
  return pc;
}
test('load sources require actual readings',()=>{
  for(const [sample,result] of [[{cpu:94},'cpu'],[{gpu:96},'gpu'],[{ram:93},'ram'],[{temp:92},'heat'],
    [{cpu:42,gpu:-1,temp:-1,ram:52},null]])assert.equal(loadReason(sample),result);
});
test('GPU saturation only slows the drawing clock and clears on recovery', async () => {
  const pc = fixture();
  const { Capri } = await import('../src/renderer/js/capri.js');
  Object.assign(pc.capri, { stance:'stand', frameMs:1000/60, perform:()=>assert.fail('unexpected gesture') });
  let gpu = 99;
  pc.host = { cpu:async()=>({cpu:40, gpu}) };
  pc.hotSince = Date.now() - 30000;
  await pc.checkCpu();
  assert.equal(Capri.prototype.interval.call(pc.capri), 125);
  assert.deepEqual(pc.lines, []);
  pc.capri.dragging = true;
  assert.equal(Capri.prototype.interval.call(pc.capri), 1000/60);
  pc.capri.dragging = false;
  gpu = 70;
  await pc.checkCpu();
  assert.equal(Capri.prototype.interval.call(pc.capri), 1000/60);
});
test('a spike is quiet, sustained pressure slows idle only, recovery resets it',async()=>{
  const pc=fixture();
  pc.host={cpu:async()=>({cpu:88,ram:40})};
  await pc.checkCpu();
  assert.equal(pc.lines.length,0);
  pc.hotSince-=15000;
  await pc.checkCpu();await pc.checkCpu();
  assert.equal(pc.capri.underLoad,true);
  assert.deepEqual(pc.lines,['CPU']);
  pc.host.cpu=async()=>({cpu:40,ram:65});
  await pc.checkCpu();
  assert.equal(pc.capri.underLoad,false);
  assert.deepEqual(pc.lines,['CPU','OK']);
});
test('latency spike, confirmed loss and recovery do not repeat announcements',async()=>{
  const pc=fixture();
  pc.checkLatency(50);pc.checkLatency(275);pc.checkLatency(850);
  assert.equal(pc.lines.length,1);
  assert.ok(pc.capri.interferenceUntil>performance.now());
  let at=100;
  pc.host={cpu:async()=>({cpu:8,internet:0,at})};
  await pc.checkCpu();await pc.checkCpu();
  assert.equal(pc.lines.length,1);
  at++;await pc.checkCpu();pc.lostConnection();pc.online();pc.online();
  assert.deepEqual(pc.lines.slice(1),['Lost','Back']);
});
test('mini traversal emits both contacts in all directions without a hit inside',()=>{
  const r={x:10,y:10,w:20,h:20};
  for(const [x,y,a,b] of [[0,20,40,20],[40,20,0,20],[20,0,20,40],[20,40,20,0],[0,0,40,40]])
    assert.deepEqual(crossings(r,{x,y},{x:a,y:b}).map(c=>c.kind),['entry','exit']);
  assert.deepEqual(crossings(r,{x:11,y:11},{x:15,y:22}),[]);
});
