import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import geometry from '../src/main/window-geometry.js';
import {createWindowExpansion,expansionTransform} from '../src/renderer/js/window-expand.mjs';

test('expansion resizes once, animates live content and rejects overlapping requests',async()=>{
 const events=[],classes=new Set();let finish,commits=0;
 globalThis.document={body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}},dispatchEvent:()=>{}};
 const from={x:-900,y:120,width:800,height:600},to={x:-1920,y:0,width:1920,height:1080};
 const frame={animate(frames,options){events.push({frames,options});return {finished:new Promise(resolve=>finish=resolve),cancel:()=>events.push('cancel')};}};
 const toggle=createWindowExpansion({frame,plan:async()=>({from,to,expanded:true}),commit:async()=>{commits++;return {from,to,expanded:true};},onLayout:()=>events.push('layout')});
 const pending=toggle();await new Promise(setImmediate);await toggle();
 assert.equal(commits,1);assert.equal(events[0],'layout');assert.match(events[1].frames[0].transform,/translate\(1020px,120px\)/);assert.equal(events[1].options.duration,320);
 assert.ok(events[1].frames.every(frame=>!frame.transform.includes('scale')),'text must keep its natural proportions');
 assert.equal(events[1].frames[1].maskSize,'100% 100%');
 finish();await pending;assert.equal(commits,1);assert.equal(classes.size,0);
});

test('collapse finishes its animation before the single native resize; reduced motion skips animation',async()=>{
 const classes=new Set();globalThis.document={body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}},dispatchEvent:()=>{}};
 let finish,commits=0,animations=0;
 const from={x:0,y:0,width:1920,height:1080},to={x:100,y:120,width:900,height:700};
 const frame={animate(){animations++;return {finished:new Promise(resolve=>finish=resolve),cancel(){}};}};
 const options={frame,plan:async()=>({from,to,expanded:false}),commit:async()=>{commits++;return {from,to,expanded:false};}};
 const pending=createWindowExpansion(options)();await new Promise(setImmediate);assert.equal(commits,0);finish();await pending;assert.equal(commits,1);
 await createWindowExpansion({...options,reduced:()=>true})();assert.equal(commits,2);assert.equal(animations,1);
 assert.equal(expansionTransform(to,from),'translate(100px,120px) scale(0.46875,0.6481481481481481)');
});

test('failed resize releases the lock and restores interaction',async()=>{
 const classes=new Set();globalThis.document={body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}},dispatchEvent:()=>{}};
 let errors=0,after=0;
 const toggle=createWindowExpansion({frame:{},plan:async()=>({expanded:true}),commit:async()=>{throw Error('closed');},onError:()=>errors++,after:()=>after++});
 await toggle();await toggle();assert.equal(errors,2);assert.equal(after,2);assert.equal(classes.size,0);
});

test('native resize visits intermediate bounds and preserves the exact target', async () => {
 const from = { x: -900, y: 60, width: 800, height: 500 };
 const to = { x: -1280, y: 0, width: 1280, height: 720 };
 const visited = [];
 const win = { isDestroyed: () => false, setBounds: bounds => visited.push(bounds) };
 await geometry.resizeWindow(win, from, to, 100);
 assert.deepEqual(visited.at(-1), to);
 assert.ok(visited.some(({width}) => width > from.width && width < to.width));
 visited.length = 0;
 await geometry.resizeWindow(win, to, from, 100);
 assert.deepEqual(visited.at(-1), from);
 assert.ok(visited.some(({width}) => width > from.width && width < to.width));
});

test('settings and browser expansion use full display bounds, restore position and never capture the page',async()=>{
 for(const kind of ['mainframe','browser-window']){
  const source=fs.readFileSync(new URL('../src/main/'+kind+'.js',import.meta.url),'utf8'),handlers=new Map(),initial={x:-1500,y:100,width:900,height:700},display={x:-1920,y:0,width:1920,height:1080};
  let bounds={...initial},resizes=0,captures=0;
  const win={isDestroyed:()=>false,getBounds:()=>({...bounds}),setBounds:next=>{bounds={...next};resizes++;},webContents:{send(){},capturePage(){captures++;throw Error('Must not capture');}}};
  const prefix=kind==='mainframe'?'mf':'browser',start=source.indexOf(kind==='mainframe'?"  ipcMain.handle('mf:expand-workspace'":"  const guard=event=>"),end=source.indexOf(kind==='mainframe'?"  ipcMain.on('mf:page'":"  ipcMain.handle('browser:settings'",start);
  const context=vm.createContext({geometry,win,workspaceRestore:null,expansion:null,owner:()=>win,screen:{getDisplayMatching:()=>({bounds:display})},ipcMain:{handle:(name,fn)=>handlers.set(name,fn)}});
  vm.runInContext(source.slice(start,end),context);
  const event={sender:win.webContents},plan=await handlers.get(prefix+':workspace-plan')(event);assert.equal(plan.to.width,1920);assert.equal(plan.expanded,true);assert.equal(resizes,0);
  const expanded=await handlers.get(prefix+':expand-workspace')(event);assert.equal(expanded.transform,expansionTransform(initial,display));assert.equal(expanded.expanded,true);assert.deepEqual(bounds,display);assert.equal(resizes,1);
  if(kind==='mainframe') {
   assert.equal(await handlers.get('mf:expand-workspace')(event,true),null);
   assert.deepEqual(bounds,display);assert.equal(resizes,1);
  }
  await handlers.get(prefix+':expand-workspace')(event);assert.deepEqual(bounds,initial);assert.equal(resizes,2);assert.equal(captures,0);
  await assert.rejects(async()=>handlers.get(prefix+':workspace-plan')({sender:{}}));
 }
});

test('brand permits double clicks and moves the window only after deliberate dragging',async()=>{
 const {installMiddleWindowDrag}=await import('../src/renderer/js/middle-window-drag.mjs');
 const listeners={},moves=[];
 const previous=[globalThis.window,globalThis.document,globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame];
 try{
   globalThis.window={screenX:10,screenY:20,addEventListener(){}};
   globalThis.document={body:{classList:{add(){},remove(){},contains(){return false;}}},documentElement:{addEventListener(){},setPointerCapture(){},hasPointerCapture(){return false;}},addEventListener:(k,fn)=>listeners[k]=fn};
   globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
   installMiddleWindowDrag({move:p=>moves.push(p)});
   const down={button:0,buttons:1,screenX:100,screenY:100,pointerId:1,target:{closest:s=>s==='.bar-brand'}};
   for(let i=0;i<2;i++){listeners.pointerdown(down);listeners.pointermove({...down,screenX:102});listeners.pointerup(down);}
   assert.equal(moves.length,0);
   listeners.pointerdown(down);listeners.pointermove({...down,screenX:145});listeners.pointerup(down);
   assert.equal(moves[0].screenX-moves[0].originX,45);
 }finally{[globalThis.window,globalThis.document,globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame]=previous;}
});

test('command editor plans without resizing and preserves fullscreen restore bounds', () => {
 const source=fs.readFileSync(new URL('../src/main/mainframe.js',import.meta.url),'utf8');
 const handlers=new Map(),initial={x:900,y:80,width:900,height:700};
 let bounds=initial,resizes=0;
 const win={isDestroyed:()=>false,getBounds:()=>bounds,setBounds:next=>{bounds=next;resizes++;},webContents:{}};
 const context=vm.createContext({win,commandBounds:null,workspaceRestore:null,expansion:null,
   screen:{getDisplayMatching:()=>({workArea:{x:0,y:0,width:1920,height:1040}})},
   ipcMain:{handle:(name,fn)=>handlers.set(name,fn)}});
 vm.runInContext(source.slice(source.indexOf('  function commandResize'),source.indexOf("  ipcMain.on('mf:resize'")),context);
 const event={sender:win.webContents},plan=handlers.get('mf:commands-plan'),commit=handlers.get('mf:widen-commands');
 assert.equal(plan(event,true).to.x,580);
 assert.equal(resizes,0);
 assert.equal(commit(event,true).to.width,1340);
 assert.equal(resizes,1);
 context.workspaceRestore=bounds;
 assert.equal(commit(event,false),null);
 assert.deepEqual(context.workspaceRestore,initial);
 assert.equal(resizes,1);
 assert.throws(()=>plan({sender:{}},true));
});

test('resize coalesces pointer events and preserves the final pending size',async()=>{
 const {frameResize}=await import('../src/renderer/js/middle-window-drag.mjs');
 const original=[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame];
 let tick,frames=0;
 globalThis.requestAnimationFrame=fn=>{tick=fn;return ++frames;};
 globalThis.cancelAnimationFrame=()=>{tick=null;};
 try{
   const sizes=[],queue=frameResize(bounds=>sizes.push(bounds.width));
   for(let width=680;width<=800;width++)queue.push({width});
   assert.equal(frames,1);
   tick();
   queue.push({width:822});
   queue.finish();
   queue.finish();
   assert.equal(tick,null);
   assert.deepEqual(sizes,[800,822]);
 }finally{[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame]=original;}
});

test('Rust clamps browser geometry on a display left of the primary monitor',()=>{
 const area={x:-1920,y:0,width:1920,height:1040};
 const cur={x:-1000,y:40,width:900,height:700};
 assert.deepEqual(geometry.browserBounds(cur,{width:9999,height:1,x:-100,y:900},area),
  {x:-1920,y:560,width:1920,height:480});
 assert.deepEqual(geometry.browserBounds(cur,{x:-1001.5,width:NaN},area),{...cur,x:-1001});
 assert.equal(geometry.transition(area,cur,false).transform,expansionTransform(cur,area));
});

test('command expansion moves the violet backing in sync with the frame',async()=>{
 const motions=[];
 const layer=()=>({animate(frames,options){
  motions.push({frames,options});
  return {finished:Promise.resolve(),cancel(){}};
 }});
 const backing=layer(),frame=layer();
 const doc={body:{classList:{add(){},remove(){}}},dispatchEvent(){},querySelector:()=>backing,defaultView:new EventTarget()};
 globalThis.document=frame.ownerDocument=doc;
 const plan={expanded:true,from:{x:200,y:80,width:900,height:640},to:{x:0,y:80,width:1340,height:640}};
 await createWindowExpansion({frame,plan:async()=>plan,commit:async()=>{
   doc.defaultView.dispatchEvent(new Event('resize'));
   assert.equal(motions.length,2);
   return plan;
 }})();
 assert.equal(motions.length,2);
 assert.deepEqual(motions[0],motions[1]);
});
