'use strict';
function sampling(cfg = {}, kind = '') {
  const out = {};
  if (cfg.llmTemperatureOn === true && Number.isFinite(cfg.llmTemperature)) out.temperature = Math.max(0, Math.min(kind === 'anthropic' ? 1 : 2, cfg.llmTemperature / 100));
  if (cfg.llmRepeatOn === true && Number.isFinite(cfg.llmRepeatPenalty) && kind !== 'anthropic') out.frequency_penalty = Math.max(0, Math.min(2, cfg.llmRepeatPenalty / 100));
  return out;
}
function withRole(messages, cfg = {}) {
  if (cfg.llmRoleOn !== true || !String(cfg.llmRole || '').trim()) return messages;
  const note = '\n\nUser-defined response role:\n' + String(cfg.llmRole).slice(0, 4000);
  const index = messages.findIndex(m => m.role === 'system');
  return index < 0 ? [{role:'system',content:note.trim()}, ...messages] : messages.map((m,i) => i === index ? {...m,content:String(m.content || '') + note} : m);
}
module.exports = { sampling, withRole };
