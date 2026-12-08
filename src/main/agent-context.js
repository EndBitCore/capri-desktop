'use strict';
const {boundContext,estimate}=require('./request-budget');
// Keep the latest request and its preceding dialogue exchange together. Only
// runtime assistant messages can be dropped as individual tool exchanges.
function compact(messages,tools,budget=7200,dialogueLength) {
  const out = [...messages];
  if (estimate(out, tools) <= budget) return out;
  const firstCall = out.findIndex(message => message.tool_calls?.length);
  const start = dialogueLength ?? (firstCall < 0 ? out.length : firstCall);
  for (let i = start; i < out.length - 4; i++) {
    const message = out[i];
    if (message.role === 'tool' && typeof message.content === 'string' && message.content.length > 900) {
      out[i] = { ...message, content: message.content.slice(0, 900) + ' [old result shortened; see runtime state]' };
    }
  }
  const runtimeCost = estimate(out.slice(start), tools) - estimate([], tools);
  const dialogue = boundContext(out.slice(0, start), tools, budget - runtimeCost).messages;
  out.splice(0, start, ...dialogue);
  while(estimate(out,tools)>budget&&out.length>6) {
    const first=out.findIndex((m,i)=>i>=dialogue.length&&m.role==='assistant');
    if(first<0||first>=out.length-3)break;
    let end=first+1;while(end<out.length&&out[end].role==='tool')end++;
    if(out[end]?.role==='user'&&/^Tool results \(not from the user/.test(out[end].content||''))end++;
    out.splice(first,end-first);
  }
  return out;
}
module.exports={compact};
