function overlap(a0,a1,b0,b1){return Math.min(a1,b1)-Math.max(a0,b0);}

// Only square corners reached by the neighbour, including partial joins.
export function joinedCorners(rect, neighbours) {
 const left=rect.x, right=left+rect.width, top=rect.y, bottom=top+rect.height;
 const corners=new Set();
 for(const other of neighbours){
  if(other===rect)continue;
  const x=other.x, y=other.y, endX=x+other.width, endY=y+other.height;
  if(overlap(top,bottom,y,endY)>=16){
   const side=left===endX?'l':right===x?'r':null;
   if(side && y<=top)corners.add('t'+side);
   if(side && endY>=bottom)corners.add('b'+side);
  }
  if(overlap(left,right,x,endX)>=16){
   const side=top===endY?'t':bottom===y?'b':null;
   if(side && x<=left)corners.add(side+'l');
   if(side && endX>=right)corners.add(side+'r');
  }
 }
 return [...corners].sort().join(' ');
}

export function dockOffset(rect, neighbours, range=16){
 let best=null;
 // The joining edge and the parallel alignment each have their own tolerance.
 const align=(start,end)=>{
  const delta=Math.abs(start)<=Math.abs(end)?start:end;
  return Math.abs(delta)<=range?delta:0;
 };
 for(const other of neighbours){
  const across=overlap(rect.x,rect.x+rect.width,other.x,other.x+other.width);
  const down=overlap(rect.y,rect.y+rect.height,other.y,other.y+other.height);
  function consider(x,y,distance){
   if(distance<=range && (!best || distance<best.distance))best={x,y,distance};
  }
  if(down>=16){
   const y=align(other.y-rect.y,other.y+other.height-rect.y-rect.height);
   for(const x of [other.x+other.width-rect.x,other.x-rect.x-rect.width])consider(x,y,Math.abs(x));
  }
  if(across>=16){
   const x=align(other.x-rect.x,other.x+other.width-rect.x-rect.width);
   for(const y of [other.y+other.height-rect.y,other.y-rect.y-rect.height])consider(x,y,Math.abs(y));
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
