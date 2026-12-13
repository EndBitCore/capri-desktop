import {test, mock} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/renderer/js/reminders.js',import.meta.url),'utf8');
const {Reminders}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('desktop timer reaches Capri reminder handler once and keeps its spoken completion text',()=>{
  const interval=mock.method(globalThis,'setInterval',()=>0);
  try{
    const timer={id:'desktop-test',at:Date.now()-1,text:'Таймер завершён. Проверить сборку',timer:true,source:'desktop'};
    const reminders=new Reminders({host:{setConfig(){}},list:[timer]});
    const fired=[];reminders.onDue=r=>fired.push(r);reminders.check();reminders.check();
    assert.deepEqual(fired,[timer]);assert.equal(interval.mock.calls[0].arguments[1],1000);
  }finally{interval.mock.restore();}
});
test('cancelling a desktop timer through config prevents completion playback',()=>{
  const interval=mock.method(globalThis,'setInterval',()=>0);
  try{
    const reminders=new Reminders({host:{setConfig(){}},list:[{id:'cancelled',at:Date.now()-1,timer:true,source:'desktop'}]});
    let fired=false;reminders.onDue=()=>{fired=true;};reminders.sync([]);reminders.check();assert.equal(fired,false);
  }finally{interval.mock.restore();}
});
