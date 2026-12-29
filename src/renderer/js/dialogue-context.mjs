// Recover explicitly referenced older turns while keeping the recent exchange intact.
export function selectDialogue(dialogue, windowSize) {
  if (windowSize <= 0) return [];
  const recent = dialogue.slice(-windowSize);
  if (windowSize < 3 || dialogue.length <= windowSize) return recent;
  const latest = dialogue.at(-1);
  if (latest?.role !== 'user' || typeof latest.content !== 'string' ||
      !/(?:помнишь|мы обсуждали|раньше обсуждали|remember when|we discussed)/i.test(latest.content)) return recent;

  const words = new Set(latest.content.toLowerCase().match(/[\p{L}\p{N}]{5,}/gu) || []);
  const older = dialogue.slice(0, Math.max(0, dialogue.length - windowSize));
  const candidates = older.map((message, index) => {
    const text = typeof message.content === 'string' ? message.content.toLowerCase() : '';
    const tokens = new Set(text.match(/[\p{L}\p{N}]{5,}/gu) || []);
    const score = [...words].filter(word => tokens.has(word)).length;
    return { index, score };
  }).filter(item => item.score >= 2).sort((a, b) => b.score - a.score || b.index - a.index);
  const match = candidates[0];
  if (!match) return recent;
  // Include the complete exchange around the match, within the configured budget.
  let start = match.index;
  while (start > 0 && older[start].role !== 'user') start--;
  if (older[start]?.role !== 'user' || older[start + 1]?.role !== 'assistant' ||
      match.index > start + 1) return recent;
  const tail = recent.slice(2);
  return [...older.slice(start, start + 2), ...tail.slice(tail.findIndex(m => m.role === 'user'))];
}
