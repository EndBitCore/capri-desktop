'use strict';

// Workload changes response budgets, never the selected model or PC permissions.
const PROFILES = Object.freeze({
  fast: Object.freeze({ scale: 1, context: 8000, review: false }),
  basic: Object.freeze({ scale: 1, context: 8000, review: false }),
  heavy: Object.freeze({ scale: 2, context: 14000, review: true }),
  extra: Object.freeze({ scale: 3, context: 20000, review: true }),
  max: Object.freeze({ scale: 4, context: 28000, review: true }),
});
const EFFORTS = { fast: 'low', basic: 'medium', heavy: 'high', extra: 'xhigh', max: 'max' };
function nativeEffort(provider, model, mode = 'basic') {
  let effort = Object.hasOwn(EFFORTS, mode) ? EFFORTS[mode] : 'medium';
  if (provider === 'chatgptplan') return { native: 'codex', effort };
  if (provider === 'claudeplan' || provider === 'claude') return { native: 'claude', effort };
  const name = String(model || '').replace(/^openai\//, '');
  if (provider === 'openai' && /^(?:gpt-[5-9](?:[.-]|$)|o[134](?:-|$))/.test(name) && !/chat-latest/.test(name)) {
    if (/^gpt-5\.(?:[2-9])(?:-|$)/.test(name) && effort === 'max') effort = 'xhigh';
    else if (/^(?:o[134]|gpt-5(?:\.1)?(?:-|$))/.test(name) && ['xhigh', 'max'].includes(effort)) effort = 'high';
    if (/-pro(?:-|$)/.test(name) && effort === 'low') effort = 'medium';
    return { native: 'openai', effort };
  }
  return { native: null, effort: null };
}
function responseProfile(cfg = {}, model = cfg.chatModel) {
  const mode = Object.hasOwn(PROFILES, cfg.chatEffort) ? cfg.chatEffort : 'basic';
  const profile = PROFILES[mode];
  const base = { short: 640, normal: 1024, long: 2048 }[cfg.replyLen] || 1024;
  const reasoningMode = {low:'fast',medium:'basic',high:'heavy'}[cfg.llmReasoning] || mode;
  const control = nativeEffort(cfg.provider, model, reasoningMode);
  const reasoningBudget = control.native === 'openai' ? { fast: 4096, basic: 4096, heavy: 8192, extra: 16384, max: 24576 }[reasoningMode] : 0;
  const saver = cfg.provider === 'capri' && cfg.brainSpeed === 'saver';
  const maxTokens = Math.max(reasoningBudget, Math.min(4096, Math.round(base * profile.scale)));
  const chosenLimit = Number.isInteger(cfg.llmMaxTokens) && cfg.llmMaxTokens >= 256 && cfg.llmMaxTokens <= 32768 ? cfg.llmMaxTokens : null;
  return { ...profile, ...control, mode, reasoningMode, context: saver ? Math.min(profile.context, 6000) : profile.context, maxTokens: chosenLimit ?? (saver ? Math.min(maxTokens, 2048) : maxTokens) };
}
module.exports = { responseProfile, nativeEffort };
