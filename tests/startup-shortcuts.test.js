const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('mute and new chat register and work before settings opens',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../src/main/main.js'),'utf8');
  const definitions=source.slice(source.indexOf('const SHORTCUTS ='),source.indexOf('async function runQuickBind'));
  const start=source.indexOf('function registerShortcuts()');
  const registration=source.slice(start,source.indexOf('\n}',start)+2);
  const handlers=new Map(),settings={muted:false};let created=0,opened=null;
  const context={console,graphKeys:new Map(),syncGraphTriggers(){},config:{ensureBindings(){},load:()=>settings},updateConfig:patch=>Object.assign(settings,patch),
    globalShortcut:{register:(key,fn)=>{handlers.set(key,fn);return true;}},
    textfix:{register:()=>true},chats:new Map(),newConversation:()=>created++,
    mainframe:{open:page=>opened=page}};
  vm.runInNewContext(definitions+registration+';registerShortcuts();',context);
  handlers.get('Control+M')();assert.equal(settings.muted,true);
  handlers.get('Control+M')();assert.equal(settings.muted,false);
  handlers.get('Control+N')();assert.equal(created,1);assert.equal(opened,'chat');
});
