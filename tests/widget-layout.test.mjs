import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitWidgetLayout} from '../src/renderer/js/widget-layout.mjs';
import {dockOffset,touchingWidgets,joinedCorners} from '../src/renderer/js/widget-docking.mjs';

test('only corners covered by an adjoining edge become square',()=>{
 const box={x:0,y:0,width:400,height:300};
 const right={x:400,y:40,width:280,height:260};
 assert.equal(joinedCorners(box,[right]),'br');
 assert.equal(joinedCorners(right,[box]),'bl tl');
 assert.equal(joinedCorners(box,[{...right,x:401}]),'');
 assert.equal(joinedCorners(box,[{...box,y:300}]),'bl br');
});

const cards=[{id:'timer',x:0,y:0,width:420,height:320},{id:'queue',x:434,y:0,width:300,height:180},{id:'tasks',x:750,y:0,width:436,height:418},{id:'note',x:434,y:440,width:320,height:220}];
test('docking closes a narrow gap and dragging away breaks the contact',()=>{
 const first={x:0,y:0,width:420,height:300};
 const next={x:10,y:312,width:300,height:180};
 const dock=dockOffset(next,[first]);
 assert.equal(dock.y,-12);
 const joined={...next,y:next.y+dock.y};
 assert.equal(touchingWidgets(joined,[first],item=>item).length,2);
 assert.equal(touchingWidgets({...joined,y:joined.y+24},[first],item=>item).length,1);
});
test('a displaced widget uses the free space on the left without shifting its neighbours',()=>{
 const anchor={id:'anchor',x:120,y:0,width:100,height:140};
 const neighbour={id:'neighbour',x:234,y:0,width:100,height:140};
 const moved={id:'moved',x:115,y:16,width:100,height:80};
 const fitted=fitWidgetLayout([anchor,neighbour,moved],334);
 assert.deepEqual(fitted.get('neighbour'),neighbour);
 assert.deepEqual(fitted.get('moved'),{...moved,x:6});
});
test('narrow layouts remain readable, nonoverlapping and within the viewport',()=>{
 for(const width of [600,900,1200]){
  const fitted=[...fitWidgetLayout(cards,width).values()];
  for(const a of fitted){assert.ok(a.x>=0&&a.x+a.width<=width);assert.equal(a.height,cards.find(c=>c.id===a.id).height);for(const b of fitted)if(a!==b)assert.ok(a.x+a.width+14<=b.x||b.x+b.width+14<=a.x||a.y+a.height+14<=b.y||b.y+b.height+14<=a.y);}
 }
});
test('shrinking is a projection and does not erase the wider layout',()=>{
 const original=structuredClone(cards);
 fitWidgetLayout(cards,600);
 assert.deepEqual(cards,original);
 assert.deepEqual([...fitWidgetLayout(cards,1400).values()],cards);
});

test('desktop displacement uses a free side when the closest slot is below the screen',()=>{
 const first={id:1,x:0,y:0,width:500,height:550};
 const second={id:2,x:120,y:420,width:230,height:170};
 const fitted=fitWidgetLayout([first,second],900,14,600);
 assert.deepEqual(fitted.get(2),{...second,x:514});
});

test('docking aligns the closest parallel edge without pulling distant edges',()=>{
 const anchor={x:100,y:100,width:400,height:300};
 const place=rect=>{
   const offset=dockOffset(rect,[anchor]);
   return [rect.x+offset.x,rect.y+offset.y];
 };
 assert.deepEqual(place({x:511,y:109,width:250,height:180}),[500,100]);
 assert.deepEqual(place({x:494,y:228,width:250,height:180}),[500,220]);
 assert.deepEqual(place({x:236,y:410,width:250,height:180}),[250,400]);
 assert.deepEqual(place({x:508,y:155,width:250,height:180}),[500,155]);
});
