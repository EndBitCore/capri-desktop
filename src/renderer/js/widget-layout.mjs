// Project saved positions into a narrower viewport without changing the saved layout.
export function fitWidgetLayout(items, availableWidth, gap=14, availableHeight=Infinity) {
  const width=Math.max(1,availableWidth),placed=[],pending=[],result=new Map();
  const overlaps=(a,b)=>{
    if(a.x+a.width===b.x||b.x+b.width===a.x||a.y+a.height===b.y||b.y+b.height===a.y)return false;
    return a.x<b.x+b.width+gap&&a.x+a.width+gap>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y;
  };
  const normalized=items.map(item=>({...item,width:Math.min(item.width,width)}));
  // Keep positions that already fit; displaced cards fill the remaining spaces.
  for(const item of normalized){
    if(Number.isFinite(item.x)&&Number.isFinite(item.y)&&item.x>=0&&item.y>=0&&item.x+item.width<=width&&!placed.some(p=>overlaps(item,p))){placed.push(item);result.set(item.id,item);}
    else pending.push(item);
  }
  for(const item of pending){
    const maxX=width-item.width;
    const preferredX=Math.max(0,Math.min(maxX,item.x||0)),preferredY=Math.max(0,item.y||0);
    const xs=new Set([0,maxX,preferredX]),ys=new Set([0,preferredY]);
    if(Number.isFinite(availableHeight))ys.add(availableHeight-item.height);
    for(const p of placed){
      xs.add(p.x+p.width+gap);xs.add(p.x-item.width-gap);
      ys.add(p.y+p.height+gap);ys.add(p.y-item.height-gap);
    }
    const distance=p=>Math.abs(p.x-preferredX)+Math.abs(p.y-preferredY);
    let position=null,bestDistance=Infinity;
    // Select the best legal slot as we generate candidates. Sorting the full
    // Cartesian product did unnecessary work whenever an expansion displaced
    // several desktop widgets.
    for(const x of xs)for(const y of ys){
      if(x<0||x>maxX||y<0||y+item.height>availableHeight)continue;
      const candidate={x,y},d=distance(candidate);
      if(d>bestDistance)continue;
      if(placed.some(other=>overlaps({...item,...candidate},other)))continue;
      if(d<bestDistance||!position||y<position.y||y===position.y&&x<position.x){position=candidate;bestDistance=d;}
    }
    const fitted={...item,...(position||{x:preferredX,y:preferredY})};placed.push(fitted);result.set(item.id,fitted);
  }
  return result;
}
