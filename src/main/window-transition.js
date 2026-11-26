'use strict';
const {screen,systemPreferences}=require('electron'),config=require('./config');
function point(rect){return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2),window:rect};}
function origin(parent){try{const p=screen.getCursorScreenPoint(),r=parent?.getBounds();if(r){const hit=p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height?p:point(r);return {...hit,window:r,parent,offset:{x:hit.x-r.x,y:hit.y-r.y}};}return p;}catch{return null;}}
function destination(source){if(!source)return null;try{if(source.parent&&!source.parent.isDestroyed()){const rect=source.parent.getBounds();return {x:rect.x+source.offset.x,y:rect.y+source.offset.y};}}catch{}return {x:source.x,y:source.y};}
async function travel(from,to,onReady){if(!from||!to)return;const c=config.load();let reduced=c.motion==='reduced';try{reduced ||= c.motion!=='full'&&systemPreferences?.getAnimationSettings().prefersReducedMotion;}catch{}if(reduced)return;try{await require('./handoff-bolt').strike(from,destination(to),onReady);}catch{}}
function arrive(win,from,show){if(!win||win.isDestroyed())return;let to;try{to=point(win.getBounds());}catch{}travel(from,to).finally(()=>{if(!win.isDestroyed())show();});}
module.exports={origin,point,destination,travel,arrive};
