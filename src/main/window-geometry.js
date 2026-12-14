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
module.exports={browserBounds,extent,transition};
