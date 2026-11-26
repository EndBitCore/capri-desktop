import {COLORS} from './fx.js';
const NS='http://www.w3.org/2000/svg';
function coordinate(token,size){const terms=token.replace(/calc|[()]/g,'').match(/[+-]?\s*\d*\.?\d+(?:%|px)?/g)||[];return terms.reduce((sum,term)=>sum+parseFloat(term.replace(/\s/g,''))*(term.includes('%')?size/100:1),0);}
export function outlinePoints({width,height,clip='none'}){
 const points=clip.startsWith('polygon(')?clip.slice(8,-1).split(',').map(pair=>{const xy=pair.match(/calc\([^)]*\)|[+-]?\d*\.?\d+(?:px|%)?/g)||[];return xy.length===2?[coordinate(xy[0],width),coordinate(xy[1],height)]:null;}):[];
 return points.length>=3&&points.every(Boolean)?points:[[0,0],[width,0],[width,height],[0,height]];
}
export function windowOutline(parent,rect,{life=900,draw=170,electric=false}={}){
 if(electric)return electricOutline(parent,rect,{life,draw});
 const svg=document.createElementNS(NS,'svg');svg.classList.add('window-energy-outline');svg.setAttribute('aria-hidden','true');svg.setAttribute('viewBox',`-4 -4 ${rect.width+8} ${rect.height+8}`);svg.setAttribute('width',rect.width+8);svg.setAttribute('height',rect.height+8);svg.setAttribute('fill','none');Object.assign(svg.style,{position:'absolute',left:(rect.x-4)+'px',top:(rect.y-4)+'px',overflow:'visible',pointerEvents:'none',zIndex:'9997'});
 const points=outlinePoints(rect),d='M '+points.map(p=>p.join(' ')).join(' L ')+' Z';
 const path=document.createElementNS(NS,'path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke','#ff3156');path.setAttribute('stroke-width','1.25');path.setAttribute('stroke-linejoin','miter');svg.append(path);parent.append(svg);
 const length=path.getTotalLength();path.style.strokeDasharray=String(length);path.animate([{strokeDashoffset:length},{strokeDashoffset:0}],{duration:draw,easing:'ease-out',fill:'both'});
 const pulse=path.cloneNode();pulse.setAttribute('stroke','#ff9caf');pulse.setAttribute('stroke-width','2');pulse.style.strokeDasharray=`16 ${Math.max(1,length-16)}`;pulse.style.filter='drop-shadow(0 0 1.5px #ff1744)';svg.append(pulse);pulse.animate([{strokeDashoffset:0,opacity:0},{offset:.1,opacity:1},{offset:.7,opacity:.85},{strokeDashoffset:-length,opacity:0}],{delay:draw*.5,duration:Math.max(200,life-draw*.5),easing:'linear',fill:'both'});
 svg.animate([{opacity:.8},{offset:.65,opacity:1},{opacity:0}],{duration:life,easing:'ease-out',fill:'both'});return {element:svg,remove:()=>svg.remove()};
}

// Local edge discharges; window content never inherits their flicker or displacement.
function electricOutline(parent,rect,{life,draw}){
 const svg=document.createElementNS(NS,'svg'),points=outlinePoints(rect);
 svg.classList.add('window-energy-outline','window-electric-outline');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');
 svg.setAttribute('viewBox',`-28 -28 ${rect.width+56} ${rect.height+56}`);svg.setAttribute('width',rect.width+56);svg.setAttribute('height',rect.height+56);
 Object.assign(svg.style,{position:'absolute',left:(rect.x-28)+'px',top:(rect.y-28)+'px',overflow:'visible',pointerEvents:'none',zIndex:'9997'});
 const animations=[];
 const stroke=(d,color,width)=>{const path=document.createElementNS(NS,'path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke',color);path.setAttribute('stroke-width',width);path.setAttribute('stroke-linejoin','miter');svg.append(path);return path;};
 const animate=(node,keys,options)=>animations.push(node.animate(keys,{...options,fill:'both'}));
 const contour=stroke('M '+points.map(p=>p.join(' ')).join(' L ')+' Z',COLORS.bolt,.65);
 contour.style.strokeDasharray='61 23 13 17 99 37';
 animate(contour,[{opacity:0},{offset:.18,opacity:.32},{offset:.55,opacity:.18},{opacity:0}],{duration:life,easing:'ease-out'});
 const edges=points.map((a,i)=>{const b=points[(i+1)%points.length];return {a,b,length:Math.hypot(b[0]-a[0],b[1]-a[1])};}),perimeter=edges.reduce((sum,e)=>sum+e.length,0);
 const sample=distance=>{let left=(distance%perimeter+perimeter)%perimeter;for(const e of edges){if(left<=e.length){const t=left/e.length;return [e.a[0]+(e.b[0]-e.a[0])*t,e.a[1]+(e.b[1]-e.a[1])*t];}left-=e.length;}return points[0];};
 const seed=Math.random()*1000,noise=i=>{const n=Math.sin(i*127.1+seed*311.7)*43758.5453;return n-Math.floor(n);};
 const scale=Math.max(.65,Math.min(2,Math.sqrt(rect.width*rect.height)/680));
 const count=Math.min(18,Math.max(8,Math.round(perimeter/230)));
 for(let i=0;i<count;i++){
  const distance=perimeter*(i+noise(i)*.7)/count,span=scale*(48+noise(i+40)*155),arc=[];
  for(let j=0;j<9;j++){
   const p=sample(distance+span*j/8),next=sample(distance+span*j/8+1),dx=next[0]-p[0],dy=next[1]-p[1],m=Math.hypot(dx,dy)||1;
   // Sharp crimson zigzags: mostly inside the edge, with small outward barbs.
   const jag=j===0||j===8?0:(noise(i*19+j)-.68)*31*scale;
   arc.push([p[0]-dy/m*jag,p[1]+dx/m*jag]);
  }
  const d='M '+arc.map(p=>p.join(' ')).join(' L '),group=document.createElementNS(NS,'g');svg.append(group);
  group.append(stroke(d,COLORS.bolt,3.4*scale*(.75+noise(i+40)*.65)));
  const [x,y]=arc[3];
  const [tipX,tipY]=arc[5];
  group.append(stroke(`M ${x} ${y} L ${tipX} ${tipY-8*scale} l ${9*scale} ${-4*scale}`,COLORS.bolt,1.4*scale));
  if(i%4===1){
   const length=(4+noise(i+90)*6)*scale;
   group.append(stroke(`M ${x+3*scale} ${y-6*scale} h ${length}`,COLORS.green,2*scale));
  }
  const delay=i<3?i*24:noise(i+180)*Math.max(1,life-280),duration=Math.min(life-delay,180+noise(i+210)*150);
  animate(group,[{opacity:0},{offset:.12,opacity:1},{offset:.38,opacity:.8},{offset:.6,opacity:.12},{offset:.72,opacity:.48},{opacity:0}],{delay,duration,easing:'linear'});
 }
 parent.append(svg);
 return {element:svg,remove:()=>{for(const animation of animations)animation.cancel();svg.remove();}};
}
