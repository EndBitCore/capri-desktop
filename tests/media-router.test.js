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
test('both player windows share a poll and commands reach the selected source',async()=>{
 const calls=[];let polls=0;
 const remote=sessionState({title:'Video',app:'Edge',playing:true,seek:true,duration:100});
 const player=mediaRouter({state:async()=>{polls++;return {title:'Song',hasMedia:true,playing:false};},sourceFrame:()=>42,control:async name=>calls.push(name)},
 {sessions:async()=>[remote],control:async(m,name,value)=>calls.push([m.title,name,value])});
 const [one,two]=await Promise.all([player.state(),player.state()]);
 assert.equal(one,two);assert.equal(polls,1);assert.equal(one.title,'Video');
 assert.equal(player.sourceFrame(),null);
 await player.control('seek',25);await player.control('source','capri');
 assert.equal((await player.state()).title,'Song');assert.equal(player.sourceFrame(),42);
 await player.control('toggle');assert.deepEqual(calls,[['Video','seek',25],'toggle']);
});

test('pinned session survives a missing poll and a title change without controlling a different player',async()=>{
 const a=sessionState({app:'Zen',title:'A',playing:true,seek:true,duration:300});
 const b=sessionState({app:'Music',title:'B',playing:true,seek:true,duration:80});
 let rows=[a,b];const calls=[];
 const p=mediaRouter({state:async()=>null},{sessions:async()=>rows,control:async(m,...args)=>calls.push([m.app,...args]),volume:async options=>{if(options.level!=null)calls.push(options);return {level:30};}});
 const first=await p.state();await p.control('source',first.key);
 rows=[b];assert.equal((await p.state()).canSeek,false);
 await p.control('seek',25,first);assert.deepEqual(calls,[]);
 rows=[b,sessionState({app:'Zen',title:'C',playing:true,seek:true,duration:150})];
 const current=await p.state();assert.equal(current.key,first.key);assert.equal(current.title,'C');
 await p.control('seek',10,first);await p.control('seek',15,current);await p.control('volume',.4,current);
 assert.deepEqual(calls,[['Zen','seek',15],{app:'Zen',level:40}]);
});
test('YouTube seeks the main video directly even with a preview and stale session handler',async()=>{
 const vm=require('node:vm'),media=require('../src/main/browser-media');
 const main={duration:90,currentTime:1,classList:{contains:()=>true}},preview={duration:5,currentTime:2};
 const context={document:{querySelectorAll:()=>[preview,main]},window:{__capriMedia:{has:()=>true,invoke(){throw Error('stale');}}}};
 await vm.runInNewContext(media.commandScript('seek',42),context);
 assert.equal(main.currentTime,42);assert.equal(preview.currentTime,2);
});

test('auto follows playback and collapses the Windows mirror of Capri',async()=>{
 const local={hasMedia:true,title:'PINKI',playing:true,sourceId:'tab'};
 const mirror=sessionState({title:'PINKI',app:'capri.desktop',playing:true});
 const remote=sessionState({title:'pepsi',app:'Zen',playing:false});
 const router=mediaRouter({state:async()=>local},{sessions:async()=>[mirror,remote]});
 const first=await router.state();
 assert.deepEqual(first.sources.map(row=>row.app),['Capri','Zen']);
 local.playing=mirror.playing=false;
 remote.playing=true;
 assert.equal((await router.state()).title,'pepsi');
 await router.control('source','capri');
 assert.equal((await router.state()).title,'PINKI');
});

test('Windows mixer polling cannot start a stale read during a volume write', async t => {
  t.mock.timers.enable({apis:['Date'],now:5000});
  const track = sessionState({app:'Music',title:'Track',playing:true});
  let endWrite, endStaleRead, reads = 0;
  const player = mediaRouter({state:async()=>null}, {
    sessions: async () => [track],
    volume: ({level}) => {
      if (level != null) return new Promise(resolve => { endWrite = () => resolve({level}); });
      reads++;
      if (reads === 1) return Promise.resolve({level:20});
      return new Promise(resolve => { endStaleRead = resolve; });
    },
  });
  const first = await player.state();
  t.mock.timers.tick(1010);
  const writing = player.control('volume', .65, first);
  assert.equal((await player.state()).volume, .2);
  endWrite();
  await writing;
  endStaleRead?.({level:20});
  assert.equal(reads, 1);
  assert.equal((await player.state()).volume, .65);
});
