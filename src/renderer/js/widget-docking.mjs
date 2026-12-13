function overlap(a0,a1,b0,b1){return Math.min(a1,b1)-Math.max(a0,b0);}

export function dockOffset(rect, neighbours, range=16){
 let best=null;
 for(const other of neighbours){
  const across=overlap(rect.x,rect.x+rect.width,other.x,other.x+other.width);
  const down=overlap(rect.y,rect.y+rect.height,other.y,other.y+other.height);
  const offsets=[];
  if(down>=16)offsets.push({x:other.x+other.width-rect.x,y:0},{x:other.x-rect.x-rect.width,y:0});
  if(across>=16)offsets.push({x:0,y:other.y+other.height-rect.y},{x:0,y:other.y-rect.y-rect.height});
  for(const offset of offsets){
   const distance=Math.abs(offset.x)+Math.abs(offset.y);
   if(distance<=range&&(!best||distance<best.distance))best={...offset,distance};
  }
 }
 return best;
}

export function touchingWidgets(first, others, bounds){
 const group=[first], remaining=new Set(others);
 remaining.delete(first);
 for(const widget of group){
  for(const candidate of remaining){
   if(!dockOffset(bounds(widget),[bounds(candidate)],0))continue;
   group.push(candidate);
   remaining.delete(candidate);
  }
 }
 return group;
}
