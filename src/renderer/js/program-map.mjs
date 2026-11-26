// One size series: area encodes installer-reported bytes; color carries no category.
export const formatBytes = value => Number.isFinite(value) && value >= 0 ? new Intl.NumberFormat('ru', {maximumFractionDigits:1}).format(value / 1024 ** (value >= 1024 ** 3 ? 3 : 2)) + (value >= 1024 ** 3 ? ' ГБ' : ' МБ') : 'Неизвестно';
export function treemap(items, x=0, y=0, w=100, h=100) {
  const valid=items.filter(p=>Number.isFinite(p.bytes)&&p.bytes>0);
  function split(rows,x,y,w,h) {
    if (!rows.length) return [];
    if (rows.length===1) return [{item:rows[0],x,y,w,h}];
    const sum=rows.reduce((n,p)=>n+p.bytes,0);
    let k=1, part=rows[0].bytes;
    while(k<rows.length-1 && part<sum/2) part+=rows[k++].bytes;
    const ratio=part/sum;
    return w>=h ? [...split(rows.slice(0,k),x,y,w*ratio,h),...split(rows.slice(k),x+w*ratio,y,w*(1-ratio),h)]
      : [...split(rows.slice(0,k),x,y,w,h*ratio),...split(rows.slice(k),x,y+h*ratio,w,h*(1-ratio))];
  }
  return split(valid,x,y,w,h);
}
export const onDrive = (program, drive) => !drive || (drive === '?' ? !program.drive : program.drive === drive);
