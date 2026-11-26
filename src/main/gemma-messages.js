'use strict';
// Gemma requires alternating roles. Keep separate user requests separate after interrupted replies.
function gemmaMessages(messages) {
  if (messages.some(m => m.role === 'tool' || m.tool_calls || m.role === 'function')) return messages;
  const system = messages.filter(m => m.role === 'system');
  const turns = messages.filter(m => m.role === 'user' || m.role === 'assistant');
  while (turns[0]?.role === 'assistant') turns.shift();
  const out = [];
  for (const msg of turns) {
    const prev = out.at(-1);
    if (!prev || prev.role !== msg.role) { out.push({ ...msg }); continue; }
    if(msg.role==='user'){out.push({role:'assistant',content:'[The previous reply was interrupted. The next user message is a separate turn; answer it without combining independent requests.]'},{...msg});continue;}
    if (typeof prev.content === 'string' && typeof msg.content === 'string') prev.content += `\n\n${msg.content}`;
    else {
      const parts = content => Array.isArray(content) ? content : [{ type: 'text', text: String(content || '') }];
      prev.content = [...parts(prev.content), { type: 'text', text: '\n\n' }, ...parts(msg.content)];
    }
  }
  return [...system, ...out];
}
module.exports = { gemmaMessages };
