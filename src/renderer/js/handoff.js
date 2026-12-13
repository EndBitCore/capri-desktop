import {FxLayer} from './fx.js';
import {Voice} from './voice.js';
const voice=new Voice();
const params=new URLSearchParams(location.search),point=(x,y)=>({x:Number(params.get(x))||0,y:Number(params.get(y))||0}),from=point('ax','ay'),to=point('bx','by');
const fx=new FxLayer(document.querySelector('canvas'));fx.resize(innerWidth,innerHeight);fx.frameMs=1000/24;
let started=false;
window.handoff.onRun(()=>{
 if(started)return;started=true;voice.configure({volume:Number(params.get('volume'))||0});voice.play('teleport-out');
 // Identical renderer and drawing cadence to Capri.teleport(): travel, then inward arrival strike.
 const r={x:Number(params.get('rx')),y:Number(params.get('ry')),w:Number(params.get('rw')),h:Number(params.get('rh'))};
 let edges=[{x:r.x+r.w*Math.random(),y:r.y},{x:r.x+r.w,y:r.y+r.h*Math.random()},{x:r.x+r.w*Math.random(),y:r.y+r.h},{x:r.x,y:r.y+r.h*Math.random()}];
 if(params.get('outline')==='translator'){
  const vertices=[[0,0],[266,0],[288,16],[r.w-24,16],[r.w,40],[r.w,r.h-14],[r.w-14,r.h],[24,r.h],[0,r.h-24]];
  edges=[1,3,5,7].map(i=>{const a=vertices[i],b=vertices[i+1],t=.2+Math.random()*.6;return {x:r.x+a[0]+(b[0]-a[0])*t,y:r.y+a[1]+(b[1]-a[1])*t};});
 }
 for(const [i,p] of edges.entries()){fx.strike(p.x,p.y,{reach:35+Math.random()*40,count:2,life:160,width:1.1});setTimeout(()=>fx.travel(p,to,{life:120+Math.random()*50,reach:40+Math.random()*45,sharp:true}),i*14);}
 const dx=to.x-from.x,dy=to.y-from.y,angle=Math.atan2(dy,dx);for(let i=0;i<3;i++){const t=.2+Math.random()*.6,p={x:from.x+dx*t,y:from.y+dy*t};fx.strike(p.x,p.y,{reach:45+Math.random()*100,count:2,life:140+Math.random()*70,dir:angle+(Math.random()-.5)*2,cone:.65,width:1.1});}
 setTimeout(()=>{fx.strike(to.x,to.y,{reach:140,count:4,life:240,inward:true,dir:Math.atan2(to.y-from.y,to.x-from.x)+Math.PI,cone:.25,width:1.8});window.handoff.impact();},180);
 setTimeout(()=>{fx.items=[];window.handoff.done();},390);
});
window.handoff.ready();
