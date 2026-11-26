import test from 'node:test';
import assert from 'node:assert/strict';
import {treemap,formatBytes} from '../src/renderer/js/program-map.mjs';
test('treemap preserves area ratios and excludes unknown sizes',()=>{
 const rows=[{id:'a',bytes:60},{id:'b',bytes:30},{id:'c',bytes:10},{id:'d',bytes:null}];
 const boxes=treemap(rows,0,0,600,260);
 assert.equal(boxes.length,3);
 for(const b of boxes){assert.ok(Math.abs(b.w*b.h/(600*260)-b.item.bytes/100)<1e-9);assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=600.001&&b.y+b.h<=260.001);}
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(a.x+a.w<=b.x+.001||b.x+b.w<=a.x+.001||a.y+a.h<=b.y+.001||b.y+b.h<=a.y+.001);}
 assert.equal(treemap([]).length,0);assert.equal(formatBytes(null),'Неизвестно');
});
