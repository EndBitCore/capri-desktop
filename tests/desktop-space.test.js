'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { desktopSpace } = require('../src/main/desktop-space');
const display = (id,x,y,w,h,taskbar=40) => ({id,bounds:{x,y,width:w,height:h},workArea:{x,y,width:w,height:h-taskbar}});
test('the overlay is confined to the selected monitor, including negative desktop coordinates',()=>{
 const a=display(1,0,0,1920,1080),b=display(2,-2560,-200,2560,1440);
 const one=desktopSpace([a,b],a,false),two=desktopSpace([a,b],b,false);
 assert.deepEqual(one.area,a.workArea);assert.deepEqual(two.area,b.workArea);
 assert.equal(one.spanning,false);assert.equal(two.spanning,false);
 assert.equal(one.regions.length,1);assert.equal(two.regions.length,1);
 assert.equal(two.regions[0].x,0);assert.equal(two.regions[0].y,0);
});
test('vertically stacked displays never expose the other display as part of the viewport',()=>{
 const a=display(1,0,-1080,1920,1080),b=display(2,0,0,1920,1080,60);
 const result=desktopSpace([a,b],b,true);
 assert.deepEqual(result.area,{x:0,y:1,width:1920,height:1079});
 assert.equal(result.gap,60);assert.equal(result.regions[0].floor,1019);
});
test('single display retains original work-area and taskbar bounds',()=>{
 const a=display(1,0,0,1920,1080);
 assert.deepEqual(desktopSpace([a],a,false).area,a.workArea);
 assert.equal(desktopSpace([a],a,true).gap,40);
});
