'use strict';
const fs = require('node:fs');
const path = require('node:path');
let core;
try {
  const bytes = fs.readFileSync(path.join(__dirname,'windows.wasm'));
  core = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
} catch (error) {
  console.warn('Using JS window geometry',error.message);
}
const extent = core?.extent ?? ((value,min,max)=>Math.max(min,Math.min(Math.round(value),max)));
const origin = core?.origin ?? ((value,start,space,size)=>Math.max(start,Math.min(Math.round(value),start+space-size)));

function browserBounds(cur,request,area) {
  const read = key => Number.isFinite(request[key]) ? request[key] : cur[key];
  const width = extent(read('width'),680,area.width);
  const height = extent(read('height'),480,area.height);
  return {x:origin(read('x'),area.x,area.width,width),y:origin(read('y'),area.y,area.height,height),width,height};
}
function transition(from,to,expanded) {
  const result={from,to,expanded};
  if (!core) return result;
  const [a,b]=expanded?[from,to]:[to,from];
  if (b.width<=0 || b.height<=0) return result;
  const ptr=core.transform(a.x,a.y,a.width,a.height,b.x,b.y,b.width,b.height);
  const [x,y,sx,sy]=new Float64Array(core.memory.buffer,ptr,4);
  result.transform='translate('+x+'px,'+y+'px) scale('+sx+','+sy+')';
  return result;
}
// Cache only the previous snapshot's physical -> DIP conversions. An explicit
// refresh (including display/DPI changes) must always read Electron's mapping.
function windowProjector(toDip, wasm = core) {
  let previous = new Map(), projection;
  return (windows, bounds, refresh = false) => {
    const wins = [], allWins = [], next = new Map();
    for (const raw of windows) {
      const {id, x, y, w, h, max, fullscreen} = raw;
      const old = refresh ? null : previous.get(id);
      const entry = old && old.x === x && old.y === y && old.w === w && old.h === h
        ? old : {x, y, w, h, dip: toDip({x, y, width:w, height:h})};
      next.set(id, entry);
      const dip = entry.dip;
      const rect = {id, x:0, y:0, w:dip.width, h:dip.height, max, fullscreen};
      let visible;
      if (wasm?.project) {
        const ptr = wasm.project(dip.x, dip.y, dip.width, dip.height,
          bounds.x, bounds.y, bounds.width, bounds.height);
        projection ??= new Float64Array(wasm.memory.buffer, ptr, 3);
        rect.x = projection[0];
        rect.y = projection[1];
        visible = projection[2];
      } else {
        rect.x = dip.x - bounds.x;
        rect.y = dip.y - bounds.y;
        visible = rect.x < bounds.width && rect.x + rect.w > 0 &&
          rect.y < bounds.height && rect.y + rect.h > 0;
      }
      allWins.push(rect);
      if (visible) wins.push(rect);
    }
    previous = next;
    return {wins, allWins};
  };
}
module.exports={browserBounds,extent,transition,windowProjector};
