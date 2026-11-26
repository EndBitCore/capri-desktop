import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({matches:false,addEventListener(){}});
globalThis.Image = class {};
globalThis.window = {devicePixelRatio:1};
const { Chip } = await import('../src/renderer/js/chip.js');
const { FxLayer } = await import('../src/renderer/js/fx.js');
const draws=[];
function canvas(){
 const c={width:0,height:0,style:{}};
 const ctx={save(){},restore(){},clearRect(){},fillRect(){},drawImage(...args){draws.push(args);},
 scale(){throw Error('Sprite dimensions must not change during transition');},
 getImageData(){
  const data=new Uint8ClampedArray(c.width*c.height*4);
  for(let y=2;y<c.height-2;y++)for(let x=2;x<c.width-2;x++)data[(y*c.width+x)*4+3]=255;
  return {data};
 }};
 c.getContext=()=>ctx;return c;
}
globalThis.document={createElement:canvas};
test('impact silhouettes keep full dimensions and larger outlines receive more arcs',()=>{
 const chip=new Chip(canvas());chip.place(1000,700);
 const image={};chip.morph={from:0,to:1,start:0,duration:125};
 for(const now of [0,35,70,105])chip.drawMiniImage(image,8,8,68,52,now);
 assert.ok(draws.length);assert.ok(draws.every(args=>args[3]===68&&args[4]===52));
 const small=chip.outline.count;
 chip.drawMiniImage({},8,8,136,104,35);assert.ok(chip.outline.count>small);
 assert.ok(chip.outline.points.every(p=>p.x>=2&&p.y>=2));
 assert.equal(chip.morphValue(125),1);
 chip.morph={from:1,to:0,start:200,duration:125};assert.equal(chip.morphValue(325),0);
});
test('transition lightning attaches to alpha edges and follows the moving head',()=>{
 const layer=Object.create(FxLayer.prototype),zaps=[];
 layer.spark=()=>({});layer.zap=(_g,from,to)=>zaps.push({from,to});
 let head={x:100,y:200,outline:{points:[{x:2,y:3},{x:20,y:3},{x:20,y:30},{x:2,y:30}],x:-10,y:-15,count:4}};
 const it={type:'miniBolt',follow:()=>head};
 layer.draw(it,0,16,0);assert.equal(zaps.length,4);
 assert.deepEqual(zaps[0].to,{x:92,y:188});
 zaps.length=0;head={...head,x:150};layer.draw(it,0,16,10);
 assert.deepEqual(zaps.at(-4).to,{x:142,y:188}); // The moving trail is drawn before the four contour arcs.
});
