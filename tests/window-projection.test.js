'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {windowProjector} = require('../src/main/window-geometry');

const area = {x:-800, y:0, width:800, height:600};
test('Rust bolt contacts match JS through overlapping windows in both directions', async () => {
  const {contactScanner,scanContacts}=await import('../src/renderer/js/window-cels.mjs');
  const {instance}=await WebAssembly.instantiate(fs.readFileSync(require.resolve('../src/main/windows.wasm')));
  const rust=contactScanner(instance.exports);
  const wins=[raw(1,-100,0),raw(2,0,10),raw(3,-100,0)];
  const hits=(scan,from,to,windows=wins)=>{
    const result=[];
    scan(windows,from,to,(win,kind)=>result.push([win.id,kind]));
    return result;
  };
  const a={x:-200,y:40},b={x:300,y:40};
  assert.deepEqual(hits(rust,a,b),[[1,'entry'],[1,'exit'],[2,'exit']]);
  const points=[a,b,{x:10,y:15},{x:0,y:0},{x:-100,y:110},{x:10,y:400},{x:10,y:-100}];
  for(const from of points)for(const to of points){
    assert.deepEqual(hits(rust,from,to),hits(scanContacts,from,to));
  }
  const large=Array.from({length:instance.exports.window_limit()+1},(_,i)=>raw(i,1000,1000));
  large[0]=wins[0];
  assert.deepEqual(hits(rust,a,b,large),[[1,'entry'],[1,'exit']]);
});
const raw = (id,x,y) => ({id,x,y,w:200,h:100,max:false,fullscreen:false});

test('Rust and fallback preserve stacking, negative origins and strict edge overlap', () => {
  const bytes = fs.readFileSync(require.resolve('../src/main/windows.wasm'));
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  assert.equal(typeof wasm.project, 'function');
  const windows = [raw(1,-1000,0),raw(2,-999,0),raw(3,0,50),raw(4,-800,600),
    raw(5,-500,-100),raw(6,-1,599)];
  const result = windowProjector(r=>r,wasm)(windows,area);
  assert.deepEqual(result,windowProjector(r=>r,null)(windows,area));
  assert.deepEqual(result.wins.map(w=>w.id),[2,6]);
  assert.deepEqual(result.allWins.map(w=>w.x),[-200,-199,800,0,300,799]);
});

test('only changed windows need DPI conversion until a screen refresh', () => {
  let calls=0, scale=2;
  const project=windowProjector(({x,y,width,height})=>{
    calls++;
    return {x:x/scale,y:y/scale,width:width/scale,height:height/scale};
  });
  const a=raw(1,-600,80), b=raw(2,-300,40);
  const first=project([a,b],area);
  assert.equal(calls,2);
  assert.equal(first.wins[0].x,500);
  const second=project([{...b,max:true},a],{...area,x:-700});
  assert.equal(calls,2);
  assert.equal(second.wins[0].max,true);
  assert.equal(second.wins[1].x,400);
  assert.equal(first.wins[1].max,false);
  project([a,{...b,y:42}],area);
  assert.equal(calls,3);
  scale=1;
  assert.equal(project([a],area,true).wins[0].x,200);
  assert.equal(calls,4);
  project([a,b],area);
  assert.equal(calls,5);
});
