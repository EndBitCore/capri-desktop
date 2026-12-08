'use strict';
const {estimate}=require('./request-budget');
// Drop only complete old assistant/tool exchanges; never orphan a tool result or lose the goal.
function compact(messages,tools,budget=7200) {
  const out = [...messages];
  if (estimate(out, tools) <= budget) return out;
  for (let i = 1; i < out.length - 4; i++) {
    const message = out[i];
    if (message.role === 'tool' && typeof message.content === 'string' && message.content.length > 900) {
      out[i] = { ...message, content: message.content.slice(0, 900) + ' [old result shortened; see runtime state]' };
    }
  }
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
