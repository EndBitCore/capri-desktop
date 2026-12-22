const test=require('node:test'),assert=require('node:assert/strict');
const {mediaRouter}=require('../src/main/media-router');
const {sessionState}=require('../src/main/music');
test('Windows media timeline advances only during playback, respects reported capabilities',()=>{
 const raw={app:'Music',title:'Track',position:12,duration:20,playing:true,updated:1000,seek:true,toggle:true};
 const m=sessionState(raw,3000);
 assert.equal(m.position,14);assert(m.canPlay&&m.canSeek);
 assert.equal(sessionState({...raw,playing:false},5000).position,12);
 assert.equal(sessionState({...raw,duration:0},5000).canSeek,false);
});
test('YouTube seeks the main video directly even with a preview and stale session handler',async()=>{
 const vm=require('node:vm'),media=require('../src/main/browser-media');
 const main={duration:90,currentTime:1,classList:{contains:()=>true}},preview={duration:5,currentTime:2};
 const context={document:{querySelectorAll:()=>[preview,main]},window:{__capriMedia:{has:()=>true,invoke(){throw Error('stale');}}}};
 await vm.runInNewContext(media.commandScript('seek',42),context);
 assert.equal(main.currentTime,42);assert.equal(preview.currentTime,2);
});

test('player and island share only the Capri tab and ignore Windows playback', async () => {
  let polls = 0;
  let local = null;
  const calls = [];
  const router = mediaRouter({
    state: async () => { polls++; return local; },
    sourceFrame: () => 42,
    control: async (...args) => calls.push(args),
  }, {sessions: async () => [{app:'Edge',playing:true}]});
  assert.equal(await router.playing(), false);
  assert.equal(router.sourceFrame(), null);
  local = {hasMedia:true, playing:true, sourceId:'tab', mediaId:'track'};
  const [first, second] = await Promise.all([router.state(),router.state()]);
  assert.equal(first,second);
  assert.equal(polls,2);
  assert.equal(router.sourceFrame(),42);
  await router.control('seek',25,first);
  await router.control('toggle',null,{...first,key:'windows-1'});
  local = null;
  await router.state();
  await router.control('play',null,first);
  assert.deepEqual(calls,[['seek',25,'tab']]);
});
