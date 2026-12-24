const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src/main/main'),'utf8');
test('wheel settings dispatch opens the settings page',()=>{
 const start=source.indexOf('  wheel.init({'),end=source.indexOf('\n  });',start)+7;
 let deps,page;
 vm.runInNewContext(source.slice(start,end),{wheel:{init:value=>deps=value},mainframe:{open:value=>page=value}});
 deps.run('settings');assert.equal(page,'settings');
});
test('overlay raises without focus and respects hidden, quitting and capture states',()=>{
 const start=source.indexOf('function keepUp('),end=source.indexOf('\nfunction stayOnTop',start);
 let shown=0,raised=0,focus=0,pinned=0,hidden=false,quitting=false,capture=false,covered=false;
 const context={overlay:{isDestroyed:()=>false,isMinimized:()=>false,isVisible:()=>true,isAlwaysOnTop:()=>true,showInactive:()=>shown++,moveTop:()=>raised++,focus:()=>focus++},
  require:name=>{assert.equal(name,'./window-z-order');return {behindAnotherApp:()=>covered};},
  config:{load:()=>({screenHidden:hidden})},quitting:()=>quitting,farewelling:false,snip:{active:()=>capture},backpack:{raisePinned:()=>pinned++},wheel:{raise:()=>{}}};
 vm.runInNewContext(source.slice(start,end),context);
 context.keepUp(true);assert.equal(raised,1);assert.equal(focus,0);assert.equal(pinned,1);
 context.keepUp();assert.equal(raised,1);
 covered=true;context.keepUp();assert.equal(raised,2);assert.equal(focus,0);covered=false;
 hidden=true;context.keepUp(true);hidden=false;quitting=true;context.keepUp(true);quitting=false;capture=true;context.keepUp(true);assert.equal(raised,2);
 capture=false;context.overlay.isVisible=()=>false;context.keepUp();assert.equal(shown,1);
});


test('storage shortcut opens the vault from other pages and closes an open vault', () => {
  const code = fs.readFileSync(require.resolve('../src/main/mainframe'),'utf8');
  const start = code.indexOf('function toggleStorage()');
  const end = code.indexOf('\nfunction openFromCapri()', start);
  let visible = false, opens = 0, hides = 0;
  const context = {
    currentPage: 'main', readyWait: null,
    win: {isDestroyed:()=>false, isVisible:()=>visible, isMinimized:()=>false},
    open: page => { assert.equal(page,'vault'); opens++; visible=true; context.currentPage=page; },
    hide: () => { hides++; visible=false; },
  };
  vm.runInNewContext(code.slice(start,end),context);
  context.toggleStorage(); assert.equal(opens,1);
  context.toggleStorage(); assert.equal(hides,1);
  context.toggleStorage(); assert.equal(opens,2);
  context.currentPage='chat'; context.toggleStorage(); assert.equal(opens,3); assert.equal(hides,1);
});
