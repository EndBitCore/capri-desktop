'use strict';
const {estimate}=require('./request-budget');
// Drop only complete old assistant/tool exchanges; never orphan a tool result or lose the goal.
function compact(messages,tools,budget=7200) {
  const out=structuredClone(messages);
  for(let i=1;i<out.length-4;i++) if(out[i].role==='tool'&&typeof out[i].content==='string'&&out[i].content.length>900)out[i].content=out[i].content.slice(0,900)+' [old result shortened; see runtime state]';
  while(estimate(out,tools)>budget&&out.length>6) {
    const first=out.findIndex((m,i)=>i>0&&m.role==='assistant');
    if(first<0||first>=out.length-3)break;
    let end=first+1;while(end<out.length&&out[end].role==='tool')end++;
    if(out[end]?.role==='user'&&/^Tool results \(not from the user/.test(out[end].content||''))end++;
    out.splice(first,end-first);
  }
  return out;
}
module.exports={compact};
