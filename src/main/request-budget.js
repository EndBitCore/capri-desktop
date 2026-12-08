'use strict';
// Approximate input size, not provider billing. Never shorten the newest request or saved archive.
function textCost(content) {
  if (typeof content === 'string') return Math.ceil(content.length / 2.8);
  if (Array.isArray(content)) return content.reduce((sum, part) => sum + (part?.type === 'text' ? textCost(part.text) : 300), 0);
  return 0;
}
function estimate(messages, tools = []) {
  return messages.reduce((sum, message) => {
    const callTokens = (message.tool_calls || []).reduce((total, call) => total + textCost(call.function?.arguments) + 12, 0);
    return sum + textCost(message.content) + (message.images?.length || 0) * 300 + callTokens + 6;
  }, 0) + Math.ceil(JSON.stringify(tools || []).length / 3.4);
}
function boundContext(messages, tools = [], budget = 8000) {
  let out = [...messages];
  let removed = 0;
  const users = messages.map((m,i)=>m.role === 'user' ? i : -1).filter(i=>i>=0);
  const recentStart = users.at(-2) ?? users.at(-1) ?? messages.length;
  const protectedTurn = messages[recentStart];
  while (estimate(out, tools) > budget) {
    const first = out.findIndex(message => message.role !== 'system');
    const next = out.findIndex((message, i) => i > first && message.role === 'user');
    if (first < 0 || next < 0 || out[first] === protectedTurn) break;
    removed += next - first;
    out = [...out.slice(0, first), ...out.slice(next)];
  }
  return { messages: out, estimatedTokens: estimate(out, tools), removed };
}
const checkConversation = cfg => cfg.talkCheck === true && cfg.provider !== 'claude';
module.exports = { boundContext, estimate, checkConversation };

// Compact prose only. Parameter names, required fields, enums and execution guards stay intact.
function compactTools(tools = []) {
  const copy = value => {
    if (Array.isArray(value)) return value.map(copy);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
      key === 'description' && typeof item === 'string' && item.length > 360
        ? item.slice(0, 180) + ' … ' + item.slice(-180) : copy(item)]));
  };
  return copy(tools);
}
module.exports.compactTools = compactTools;
