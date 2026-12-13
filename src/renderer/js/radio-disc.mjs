// Disc geometry and surface painting adapted from the supplied RADIOPORT design.
// Let a hand flick carry through release before the motor speed takes over.
export function settleDiscVelocity(velocity,target,dt){
 return velocity+(target-velocity)*(1-Math.exp(-2.2*dt));
}
export function isDiscCruising(playing,scratching,scrubbing,velocity){
 return playing&&!scratching&&!scrubbing&&Math.abs(velocity-35)<.5;
}

export function createRadioDisc(root=document){
const $=id=>root.getElementById(id);
const state={playing:false,assemble:0,discAngle:0,discVel:0,scratchVel:0,scratching:false,scrubbing:false,vol:100,palette:['#F51657','#26FF7A']};
var NOTCH_3 = {
  a0: 0.14, a1: 0.56,
  pts: [
    [0.00, 1.00],
    [0.26, 0.84],
    [0.50, 0.77],
    [0.76, 0.82],
    [1.00, 1.00]
  ]
};

var SHARDS = [
  { a0: 3.52, a1: 5.42, rIn: 0.25, rOut: 1.00, dist: 22, phase: 0.2, jagIn: [0.29, 0.25, 0.25, 0.26, 0.28] },
  { a0: 5.42, a1: Math.PI * 2, rIn: 0.25, rOut: 1.00, dist: 24, phase: 1.0, jagIn: [0.30, 0.25, 0.25, 0.28] },
  { a0: 0.00, a1: 2.12, rIn: 0.25, rOut: 1.00, dist: 20, phase: 1.8, jagIn: [0.27, 0.25, 0.25, 0.27, 0.30], notch: NOTCH_3 },
  { a0: 2.34, a1: 2.74, rIn: 0.25, rOut: 1.00, dist: 28, phase: 2.6, jagIn: [0.28, 0.25, 0.29] },
  { a0: 2.94, a1: 3.52, rIn: 0.25, rOut: 1.00, dist: 25, phase: 3.4, jagIn: [0.29, 0.25, 0.27] },
  { a0: NOTCH_3.a0, a1: NOTCH_3.a1, rIn: 0.77, rOut: 1.00, dist: 36, phase: 4.9, chip: true, notch: NOTCH_3 },
  { a0: 2.12, a1: 2.34, rIn: 0.25, rOut: 1.00, dist: 32, phase: 5.5, jagIn: [0.27, 0.25, 0.28] },
  { a0: 2.74, a1: 2.94, rIn: 0.25, rOut: 1.00, dist: 34, phase: 6.1, jagIn: [0.28, 0.25, 0.27] }
];

const PALETTE_SIZE=21;
let cover=null;

function isPlayerLive() {
  return state.playing || state.scratching || state.scrubbing || state.wheelScrubbing;
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(function (v) {
    return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  }).join('');
}

function mixHex(hexA, hexB, t) {
  var parse = function (hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  var a = parse(hexA), b = parse(hexB);
  return rgbToHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  );
}

// Each pair shares a seam on the assembled disc. Only the separation
// of their matching edges contributes to the length of the bolt.
const seams=[
 [0,1,5.42,.64],[1,2,0,.64],[2,5,.35,.77],[2,6,2.12,.64],
 [6,3,2.34,.64],[3,7,2.74,.64],[7,4,2.94,.64],[4,0,3.52,.64]
];
function drawShardGlueLightning(ctx, offsets, radius, scatter, now) {
 if(scatter<.035)return;
 ctx.save();
 ctx.globalAlpha*=Math.min(1,scatter*5);
 ctx.lineJoin='miter';
 for(const [i,j,angle,depth] of seams){
   const x=Math.cos(angle)*radius*depth+offsets[i].x;
   const y=Math.sin(angle)*radius*depth+offsets[i].y;
   const dx=offsets[j].x-offsets[i].x,dy=offsets[j].y-offsets[i].y;
   const length=Math.hypot(dx,dy);
   if(length<2)continue;
   const width=Math.min(5,length*.19);
   ctx.beginPath();
   ctx.moveTo(x,y);
   for(let k=1;k<5;k++){
     const progress=k/5;
     const bend=Math.sin(Math.floor(now*24)*2.1+i+k)*.15;
     ctx.lineTo(x+dx*progress-dy*bend,y+dy*progress+dx*bend);
   }
   ctx.lineTo(x+dx,y+dy);
   // Capri's teleport streak uses a violet outline, pink body and pale core.
   for(const [color,weight] of [['#6E2BFF',1.8],['#F51657',1],['#F8EEF3',.32]]){
     ctx.strokeStyle=color;
     ctx.lineWidth=width*weight;
     ctx.stroke();
   }
 }
 ctx.restore();
}

const base=['#F51657','#26FF7A'];
let accents=base,from=base,target=base,fade=1,layers,previous,blend=1;
function transition(){
 const next=state.playing?accents:base;
 if(next.join()===target.join())return;
 from=state.palette;target=next;fade=0;
}
function colors(dt,reduced){
 if(fade===1&&layers)return;
 fade=reduced?1:Math.min(1,fade+dt/(state.vinyl?.65:.29));
 const t=fade*fade*(3-2*fade);
 state.palette=fade===1?target:target.map((c,i)=>mixHex(from[i],c,t));
 const style=$('radio-win').style;
 style.setProperty('--rp-c1',state.palette[0]);
 style.setProperty('--rp-c2',state.palette[1]);
 style.setProperty('--rp-glow',state.palette[0]+'40');
}
function applyPalette(palette){
 accents=palette;
 transition();
 previous=layers;layers=null;blend=previous?0:1;
}
function extractCoverPalette(imgEl, fallback) {
  cover=imgEl?.complete&&imgEl.naturalWidth?imgEl:null;
  if (!cover || cover.src?.endsWith("radioport-default.svg")) {
    applyPalette(fallback);
    return;
  }
  try {
    const cv=root.createElement('canvas');
    cv.width=cv.height=PALETTE_SIZE;
    const context=cv.getContext('2d');
    const size=Math.min(imgEl.naturalWidth,imgEl.naturalHeight);
    context.imageSmoothingQuality='high';
    context.drawImage(imgEl,(imgEl.naturalWidth-size)/2,(imgEl.naturalHeight-size)/2,size,size,0,0,PALETTE_SIZE,PALETTE_SIZE);
    const data=context.getImageData(0,0,PALETTE_SIZE,PALETTE_SIZE).data;
    var buckets = {};
    let totalR=0,totalG=0,totalB=0,total=0;
    for (var i = 0; i < data.length; i += 4) {
      var r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      if (a < 120) continue;
      totalR+=r;totalG+=g;totalB+=b;total++;
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      var lum = (mx + mn) / 2;
      if (lum < 28 || lum > 235) continue;
      var sat = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * (lum / 255) - 1) + 0.001);
      if (sat < 30) continue;
      var key = Math.round(r / 32) + ',' + Math.round(g / 32) + ',' + Math.round(b / 32);
      if (!buckets[key]) buckets[key] = { r: 0, g: 0, b: 0, score: 0, count: 0 };
      buckets[key].r += r;
      buckets[key].g += g;
      buckets[key].b += b;
      buckets[key].count += 1;
      buckets[key].score += 1 + sat * 0.02;
    }
    var list = Object.keys(buckets).map(function (k) {
      var o = buckets[k];
      return {
        hex: rgbToHex(o.r / o.count, o.g / o.count, o.b / o.count),
        r: o.r / o.count, g: o.g / o.count, b: o.b / o.count,
        score: o.score
      };
    }).sort(function (x, y) { return y.score - x.score; });

    if (!list.length) {
      const tint=total&&rgbToHex(totalR/total,totalG/total,totalB/total);
      applyPalette(state.vinyl&&tint?[tint,tint]:fallback);
      return;
    }
    var c1 = list[0];
    var c2 = list.find(function (c) {
      return (Math.abs(c.r - c1.r) + Math.abs(c.g - c1.g) + Math.abs(c.b - c1.b)) > 130;
    }) || (state.vinyl?c1:{hex:fallback[1]});
    applyPalette([c1,c2].map(c=>{
      const peak=Math.max(c.r,c.g,c.b);
      if(!peak||peak>=205)return c.hex;
      return rgbToHex(c.r*205/peak,c.g*205/peak,c.b*205/peak);
    }));
  } catch (err) {
    applyPalette(fallback);
  }
}

// Paint each fragment from the same cover coordinates so the image lines up.
function buildLayers(size){
 const radius=size*.455,inner=radius*.115;
 const full={a0:0,a1:Math.PI*2};
 function surface(shard){
   const canvas=root.createElement('canvas');
   canvas.width=canvas.height=size;
   const ctx=canvas.getContext('2d');
   ctx.translate(size/2,size/2);
   const {a0,a1,notch,chip}=shard;
   const seamRadius=angle=>{
     if(!notch||angle<notch.a0||angle>notch.a1)return radius;
     const t=(angle-notch.a0)/(notch.a1-notch.a0);
     const index=notch.pts.findIndex(([end])=>end>=t);
     if(index<=0)return radius;
     const [a,r]=notch.pts[index-1], [b,s]=notch.pts[index];
     return radius*(r+(s-r)*(t-a)/(b-a));
   };
   ctx.beginPath();
   if(notch&&!chip){
     ctx.arc(0,0,radius,a0,notch.a0);
     for(const [t,r] of notch.pts){
       const angle=notch.a0+t*(notch.a1-notch.a0);
       ctx.lineTo(Math.cos(angle)*radius*r,Math.sin(angle)*radius*r);
     }
     ctx.arc(0,0,radius,notch.a1,a1);
   }else ctx.arc(0,0,radius,a0,a1);
   if(chip){
     for(const [t] of [...notch.pts].reverse()){
       const angle=notch.a0+t*(notch.a1-notch.a0);
       const r=seamRadius(angle);
       ctx.lineTo(Math.cos(angle)*r,Math.sin(angle)*r);
     }
   }else{
     if(shard===full){ctx.closePath();ctx.moveTo(inner,0);}
     ctx.arc(0,0,inner,a1,a0,true);
   }
   ctx.closePath();
   ctx.save();ctx.clip();
   ctx.fillStyle='#160f23';ctx.fillRect(-radius,-radius,2*radius,2*radius);
   if(cover){
     const side=Math.min(cover.naturalWidth,cover.naturalHeight);
     ctx.imageSmoothingQuality='high';
     ctx.drawImage(cover,(cover.naturalWidth-side)/2,(cover.naturalHeight-side)/2,
       side,side,-radius,-radius,2*radius,2*radius);
   }
   ctx.restore();
   ctx.strokeStyle='#100b1b';ctx.lineWidth=7;ctx.stroke();
   ctx.strokeStyle=(shard===full?accents:base)[0]+'aa';ctx.lineWidth=2;ctx.stroke();
   return ctx;
 }
 return {whole:surface(full),pieces:SHARDS.map(surface)};
}
let settled=false;
let rotation=null;
function stopRotation(){
 if(!rotation)return;
 state.discAngle+=(Number(rotation.currentTime)||0)*.035;
 rotation.cancel();
 rotation=null;
}
function draw(now,dt,reduced=false){
 const canvas=$('radio-disc-canvas'),size=canvas.width,center=size/2;
 const ctx=canvas.getContext('2d'),live=isPlayerLive();
 const vinyl=state.vinyl;
 const still=!live&&state.assemble<.001&&Math.abs(state.discVel)<.01&&fade===1&&blend===1&&layers;
 const cruising=!vinyl&&isDiscCruising(state.playing,state.scratching,state.scrubbing,state.discVel)&&state.assemble>.99&&fade===1&&blend===1&&layers;
 if(rotation&&(!cruising||reduced))stopRotation();
 if(rotation)return 'cruise';
 if(still&&settled===layers)return 'idle';
 settled=still;
 colors(dt,reduced);
 if(!layers)layers=buildLayers(size);
 blend=reduced?1:Math.min(1,blend+dt/.32);
 if(blend===1)previous=null;
 const goal=live?1:0;
 state.assemble=reduced?goal:state.assemble+(goal-state.assemble)*(1-Math.exp(-7*dt));
 if(!reduced&&!state.scratching){
   state.discVel=settleDiscVelocity(state.discVel,state.playing?(vinyl?48:35):0,dt);
   state.discAngle=(state.discAngle+state.discVel*dt)%36000;
 }
 if(vinyl){
   const label=$('vinyl-label');
   const rotationTransform='rotate('+state.discAngle+'deg)';
   if(label)label.style.transform=rotationTransform;
   const overlay=label?.previousElementSibling;
   if(overlay?.classList.contains('vinyl-hud-overlay'))overlay.style.transform=rotationTransform;
   if(!state.playing&&!state.scratching&&!state.scrubbing&&Math.abs(state.discVel)<.01&&fade===1)return 'idle';
   return;
 }
 state.scratchVel*=Math.exp(-8*dt);
 const t=state.assemble,scatter=vinyl?0:1-t*t*(3-2*t);
 ctx.clearRect(0,0,size,size);
 ctx.save();ctx.translate(center,center);ctx.rotate(state.discAngle*Math.PI/180);
 const scale=1-.16*scatter;
 ctx.scale(scale,scale);
 function paint(source){
   const opacity=ctx.globalAlpha;
   const close=Math.max(0,Math.min(1,1-scatter/.055));
   const joined=close*close*(3-2*close);
   if(joined>0){
     ctx.globalAlpha=opacity*joined;
     ctx.drawImage(source.whole.canvas,-center,-center);
   }
   if(joined>.999){ctx.globalAlpha=opacity;return;}
   ctx.globalAlpha=opacity*(1-joined);
   const offsets=SHARDS.map(s=>{
     const angle=(s.a0+s.a1)/2,offset=s.dist*scatter*1.17;
     return {x:Math.cos(angle)*offset,y:Math.sin(angle)*offset};
   });
   if(!reduced&&source===layers&&live)
     drawShardGlueLightning(ctx,offsets,size*.455,scatter,now);
   offsets.forEach(({x,y},i)=>{
     ctx.drawImage(source.pieces[i].canvas,x-center,y-center);
   });
   ctx.globalAlpha=opacity;
 }
 if(previous){ctx.globalAlpha=1-blend;paint(previous);}
 ctx.globalAlpha=blend;paint(layers);ctx.restore();
 if(cruising&&!reduced&&canvas.animate){
   // The compositor can rotate a single cached frame between track changes.
   rotation=canvas.animate([{rotate:'0deg'},{rotate:'360deg'}],{duration:360000/35,iterations:Infinity,easing:'steps(308,end)'});
   return 'cruise';
 }
 if(still)return 'idle';
 if(reduced&&live)return 'cruise';
}
return {state,draw,stopRotation,clearCover(){cover=null;applyPalette(base);previous=null;blend=1;},setPlaying(value){state.playing=Boolean(value);transition();},palette:extractCoverPalette};
}
