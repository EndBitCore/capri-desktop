const GAP_MS = 10 * 60_000;
const REPEAT_MS = 30 * 60_000;
const RECENT_TALK_MS = 5 * 60_000;
const KEEP = 64;
const PROTECTED = new Set(['alert', 'error', 'remind', 'chat', 'done', 'report']);

const keyOf = (line) => String(line || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();

export function ambientAllowed(msg, { mode = 'off', now = 0, lastAt = 0, history = [], lastUserAt = 0, dialogueOpen = false } = {}) {
  if (!msg?.ambient || PROTECTED.has(msg.kind) || msg.reply || msg.actions?.length || msg.guide || msg.chat || msg.progress != null) return true;
  if (mode !== 'rare' || dialogueOpen || (lastUserAt && now - lastUserAt < RECENT_TALK_MS)) return false;
  if (lastAt ? now - lastAt < GAP_MS : now < 30_000) return false;
  const key = keyOf(msg.line);
  return !key || !history.some((entry) => entry.key === key && now - entry.at < REPEAT_MS);
}

export function rememberAmbient(history, line, now) {
  const next = history.filter((entry) => now - entry.at < REPEAT_MS);
  next.push({ key: keyOf(line), at: now });
  return next.slice(-KEEP);
}
