'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
test('return lightning follows the originating window after it moves',async()=>{
 const load=Module._load,calls=[];let rect={x:-500,y:80,width:500,height:400},cursor={x:-420,y:140},reduced=false;
 Module._load=function(name,...args){if(name==='electron')return {screen:{getCursorScreenPoint:()=>cursor},systemPreferences:{getAnimationSettings:()=>({prefersReducedMotion:false})}};if(name==='./config')return {load:()=>({motion:reduced?'reduced':'full'})};if(name==='./handoff-bolt')return {strike:async(...args)=>calls.push(args)};return load.call(this,name,...args);};
 let transition;try{transition=require('../src/main/window-transition');const parent={getBounds:()=>rect,isDestroyed:()=>false};const from=transition.origin(parent);rect={...rect,x:200,y:300};await transition.travel(transition.point({x:700,y:100,width:200,height:200}),from);assert.deepEqual(calls[0][1],{x:280,y:360});assert.equal(calls[0][0].window.x,700);reduced=true;await transition.travel({x:1,y:2},from);assert.equal(calls.length,1);}finally{Module._load=load;}
});
