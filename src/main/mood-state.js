'use strict';
const KINDS = new Set(['joy', 'laugh', 'tease', 'curious', 'surprise', 'excited', 'calm', 'shy', 'sad', 'angry']);
const DEFAULT_BEHAVIOR = { moodIntensity: 50, moodSmoothness: 40, moodMemory: 10, moodContext: 80, moodCooldown: 60, moodRecovery: 3 };
const ALIASES = { thrown: 'surprise', fun: 'excited', dizzy: 'sad', sulk: 'sad', happy: 'joy', petted: 'joy', forgiven: 'calm' };
// Style contributes a stable 25%; recent real exchanges and recovery contribute 75%.
const STYLE_MIX = {
  capri: { calm: .45, curious: .35, joy: .2 },
  sweet: { joy: .6, shy: .2, calm: .2 },
  neutral: { calm: 1 },
  strict: { calm: .8, curious: .2 },
  sarcastic: { calm: .45, tease: .4, curious: .15 },
  none: { calm: 1 },
};
function createMoodState(saved = []) {
  let events = Array.isArray(saved) ? saved.filter(e => KINDS.has(e.kind) && Number.isFinite(e.at)).slice(-12) : [];
  let preview = null;
  let behavior = { ...DEFAULT_BEHAVIOR, moodSmoothness: 0 };
  let lastReaction = 0;
  let style = 'capri';
  function configure(value, options = {}) {
    style = Object.hasOwn(STYLE_MIX, value) ? value : 'capri';
    for (const [key, fallback] of Object.entries(DEFAULT_BEHAVIOR)) {
      const limit = key === 'moodMemory' ? 30 : key === 'moodCooldown' ? 600 : key === 'moodRecovery' ? 30 : 100;
      behavior[key] = Number.isFinite(options[key]) ? Math.max(0, Math.min(limit, options[key])) : fallback;
    }
  }
  function interaction(now = Date.now()) {
    const react = behavior.moodIntensity > 0 && (!lastReaction || now - lastReaction >= behavior.moodCooldown * 1000);
    if (react) lastReaction = now;
    return { ...snapshot(now), behavior: { ...behavior, react } };
  }
  function test(kind, blend = false, strength = 1, percentage = false) {
    if (kind === null) { preview = null; return true; }
    if (!KINDS.has(kind)) return false;
    if (!percentage) {
      const weight = Math.max(1, Math.min(20, Math.round(Number(strength) || 1)));
      preview = blend ? { ...preview, [kind]: (preview?.[kind] || 0) + weight } : { [kind]: weight };
      return true;
    }
    const delta = Math.max(-100, Math.min(100, Math.round(Number(strength) || 1))) / 100;
    const current = snapshot().mix;
    const previous = current.find(part => part.kind === kind)?.weight || 0;
    const next = Math.max(0, Math.min(1, previous + delta));
    if (next === previous) return true;
    const rest = current.filter(part => part.kind !== kind);
    const fallback = kind === 'calm' ? 'curious' : 'calm';
    preview = blend && previous < 1
      ? Object.fromEntries(rest.map(part => [part.kind, (1 - next) * part.weight / (1 - previous)]))
      : { [fallback]: 1 - next };
    preview[kind] = next;
    for (const key of Object.keys(preview)) if (preview[key] <= 0) delete preview[key];
    return true;
  }
  function add(kind, source = 'dialogue', now = Date.now()) {
    if (preview && source !== 'event') return null;
    kind = ALIASES[kind] || kind;
    if (!KINDS.has(kind)) return null;
    const last = events.findLast(event => event.kind === kind && event.source === source);
    if (last?.kind === kind && last?.source === source && now - last.at < 4000) return null;
    events = [...events.filter(e => now - e.at < 30 * 60000), { kind, source, at: now }].slice(-12);
    return events;
  }
  function snapshot(now = Date.now()) {
    if (style === 'none') return { behavior: { ...behavior }, mix: [{ kind: 'calm', weight: 1 }], dominant: 'calm', updated: null, preview: false, style, styleWeight: 0 };
    if (preview) {
      const total = Object.values(preview).reduce((sum, weight) => sum + weight, 0);
      const mix = Object.entries(preview).map(([kind, weight]) => ({ kind, weight: weight / total })).sort((a, b) => b.weight - a.weight);
      return { behavior: { ...behavior }, mix, dominant: mix[0].kind, updated: null, preview: true, style, styleWeight: 0 };
    }
    const weights = {};
    let strongest = 0;
    const recentDialogue = events.some(other => ['user', 'dialogue'].includes(other.source) &&
      now - other.at < 10000 && now >= other.at);
    const remembered = events.filter(event => event.at <= now).slice(-Math.max(0, Math.min(12, Math.round(behavior.moodMemory))));
    for (const event of behavior.moodMemory > 0 ? remembered : []) {
      const age = Math.max(0, now - event.at);
      const halfLife = Math.max(5000, behavior.moodRecovery * 60000) * (event.source === 'event' ? 1 : .5);
      const strength = event.source === 'screen' ? (recentDialogue ? .25 : .55) : 1;
      // Even at maximum smoothing, a fresh direct exchange should be recognizable.
      const gradual = 1 - Math.exp(-(age + 1000) / Math.max(1, behavior.moodSmoothness * 150));
      const onset = ['user', 'dialogue'].includes(event.source) ? Math.max(.85, gradual) : gradual;
      const value = strength * onset * Math.exp(-Math.LN2 * age / halfLife);
      if (value <= .02) continue;
      // Repeated interactions reinforce a feeling, with a bound so it can recover.
      weights[event.kind] = Math.min(2, (weights[event.kind] || 0) + value);
      strongest = Math.max(strongest, value);
    }
    // Absolute intensity fades into calm instead of renormalizing one old feeling to 100%.
    weights.calm = Math.max(weights.calm || 0, 1 - strongest, .08);
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    const mixed = Object.fromEntries(Object.entries(weights).map(([kind, value]) => [kind, .75 * value / total]));
    for (const [kind, value] of Object.entries(STYLE_MIX[style])) mixed[kind] = (mixed[kind] || 0) + .25 * value;
    const mix = Object.entries(mixed).map(([kind, weight]) => ({ kind, weight })).sort((a, b) => b.weight - a.weight);
    return { behavior: { ...behavior }, mix, dominant: mix[0].kind, updated: events.at(-1)?.at || null, style, styleWeight: .25 };
  }
  return { add, snapshot, test, configure, interaction };
}
module.exports = { createMoodState, STYLE_MIX, DEFAULT_BEHAVIOR };
