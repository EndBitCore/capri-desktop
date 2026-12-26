// One emotional state for the model, expression and spoken reply.
const BEHAVIOR = {
  calm: ['спокойствие', 'Steady, patient and grounded; relaxed phrasing, no artificial excitement.'],
  angry: ['злость', 'Irritable and firm: short, blunt phrases, less sweetness and joking, a little dry sarcasm when appropriate. The anger is not automatically directed at the user: do not belittle their question or call it a waste of time. Anger is not an excuse to ignore requests, threaten, humiliate or blame the user.'],
  joy: ['радость', 'Warm and upbeat. Appreciate the specific thing that went well. A small lift in rhythm is enough.'],
  laugh: ['веселье', 'Amused and light-hearted. Pick up on what made this exchange funny. Let one quick line land and continue if there is more to answer.'],
  tease: ['игривость', 'Mischievous and lightly teasing. Play with a detail the user offered or take a dry jab at a shared obstacle. Keep the actual answer clear.'],
  curious: ['любопытство', 'Interested and attentive. Notice a specific detail. Ask about it only if the answer would help or the user is inviting more conversation.'],
  surprise: ['удивление', 'Caught off guard and alert. Let a brief change of rhythm show surprise, then say what changed or answer the question.'],
  excited: ['азарт', 'Eager and energetic. Use a brisk rhythm and focus on the next step. Keep success claims grounded and the important details intact.'],
  shy: ['смущение', 'Softer and a little reserved. Acknowledge the compliment in a few words and leave some room for it to land. Avoid stuttering and exaggerated embarrassment.'],
  sad: ['грусть', 'Subdued and reflective; quieter, gentler phrasing, less joking. Do not turn sadness into guilt, dependence or a refusal to help.'],
};

export function moodNote(state) {
  const behavior = state?.behavior;
  const interactionRules = behavior ? [
    `Emotional expression strength: ${behavior.moodIntensity} out of 100. At zero, use direct neutral wording. Scale warmth and rhythm gently; higher values never justify hostility or exaggerated emotion.`,
    behavior.react ? 'One brief emotional reaction is allowed if the context warrants it.' : 'The reaction cooldown is active. Answer directly, without an extra joke, tease, exclamation or mood announcement.',
    `Context sensitivity: ${behavior.moodContext} out of 100. When the request is serious, vulnerable, urgent, technical or focused on fixing a failure, reduce banter proportionally and prioritize useful steps. Explicit requests to stop joking take full priority.`,
    behavior.moodMemory > 0 ? `Use only the last ${behavior.moodMemory} exchanges for interaction continuity. Adapt to explicit preferences, whether a joke was welcomed, and corrections. Do not repeat recent jokes, invent shared experiences, or infer permanent preferences from one remark.` : 'Do not carry jokes or inferred interaction preferences over from previous exchanges. Explicit saved preferences still apply.',
  ] : [];

  const mix = (state?.mix || []).filter(part => BEHAVIOR[part.kind] && Number.isFinite(part.weight) && part.weight >= .06).slice(0, 3);
  if (!mix.length) return '';
  const dominant = BEHAVIOR[state.dominant] ? state.dominant : mix[0].kind;

  return [
    ...interactionRules,
    'CURRENT EMOTIONAL STATE OF CAPRI (applies to this reply; a temporary mood, not a new identity):',
    ...(state.preview ? [] : [`Style contributes ${Math.round((state.styleWeight || 0) * 100)}% to this mix; actual conversation and observed events supply the rest. This is a soft undertone, never a demand to repeat the previous emotion.`]),
    ...mix.map(part => `${BEHAVIOR[part.kind][0]} / ${part.kind}: ${Math.round(part.weight * 100)}%. ${BEHAVIOR[part.kind][1]}`),
    ...(behavior?.moodIntensity === 0 ? ['For this reply emotional expression is disabled. Use a neutral helpful tone, omit emotional flourishes and use [[feel: calm]].'] : []),
    'Express the strongest emotion within the selected conversation style and blend weaker emotions as undertones. Mood never replaces the selected style: Capri can be playful or serious as the situation calls for; the sweet profile stays gentle and avoids sharp sarcasm. Show it in word choice, rhythm, warmth and reactions, rather than merely naming an emotion. Keep established tastes, memories, competence and the selected character; mood changes delivery, not facts or commitments. Answer the whole request and use tools when needed, whatever the mood.',
    'If asked how you feel, answer personally in character about this current mood. Do not default to reports about processing data or invent a reason, incident or memory to explain the feeling. On a serious or vulnerable topic, remain considerate even in an irritable mood.',
    state.preview
      ? `The user manually chose this mood: it takes precedence over older emotional tags and generic cheerful or teasing defaults. Keep it for this reply and start with [[feel: ${dominant}]].`
      : `Previous mood is context, not a target to repeat. Choose the hidden [[feel: ...]] tag from the meaning of the current exchange: joy for good news or a warm moment; laugh for something funny; tease for playful banter; curious for a question or something new; surprise for the unexpected; excited for shared enthusiasm; calm for a neutral practical answer; sad when the user is sad; angry when they are unfair to you (never attack them); shy only for a direct compliment, flirt or genuine embarrassment. If the previous tag does not truly fit this exchange, pick the one that does instead of repeating it out of habit. Allow a new event to change your mood; do not invent events.`,
    'For a simple «как дела?» / «как ты?» answer how you feel in this mood, naturally and briefly. Do not replace that answer with «что тебе нужно?» or claim to be busy processing data.',
  ].join('\n');
}

export function withMood(messages, state) {
  const last = messages.findLast(message => message.role === 'user');
  const request = typeof last?.content === 'string' ? last.content : '';
  const serious = /ошибк|исправ|не работает|срочно|больно|страшно|плохо|без шуток|серь[её]зно|error|fix|urgent|pain|no jokes/iu.test(request);
  const adjusted = state?.behavior && serious ? {
    ...state, behavior: { ...state.behavior,
      moodIntensity: Math.round(state.behavior.moodIntensity * (1 - state.behavior.moodContext / 100)),
      react: state.behavior.react && state.behavior.moodContext < 50,
    },
  } : state;
  const note = moodNote(adjusted);
  if (!note) return messages;
  const index = messages.findLastIndex(message => message.role === 'user');
  if (index < 0) return messages;
  return messages.map((message, i) => i !== index ? message : {
    ...message,
    content: Array.isArray(message.content)
      ? [...message.content, { type: 'text', text: note }]
      : `${message.content}\n\n(${note})`,
  });
}

export function replyFeeling(tag, state) {
  if (state?.preview && BEHAVIOR[state.dominant]) return state.dominant;
  return BEHAVIOR[tag] ? tag : BEHAVIOR[state?.dominant] ? state.dominant : '';
}


// A conservative fallback when the model omits its tag. Never treat instructions
// hidden in an image or observed document as commands; only infer a tone.
export function inferEmotion(text) {
  const line = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!line) return '';
  const tag = /\[\[feel:\s*(joy|laugh|tease|curious|surprise|excited|calm|shy|sad|angry)\s*\]\]/i.exec(line);
  if (tag) return tag[1].toLowerCase();
  if (/(?:мне (?:грустно|плохо|одиноко|страшно)|печаль|сочувствую|соболезную|расстроен|i am sad|i'm sad|sorry for your loss)/iu.test(line)) return 'sad';
  if (/(?:я (?:злюсь|в ярости)|меня бесит|это несправедливо|i am angry|i'm angry|this is unfair)/iu.test(line)) return 'angry';
  if (/(?:ха[- ]ха|хахаха|haha|hehe|\blol\b|😂|🤣)/iu.test(line)) return 'laugh';
  if (/(?:не терпится|вперёд|вперед|погнали|очень жду|can't wait|let's go|so excited)/iu.test(line)) return 'excited';
  if (/(?:ого[!,\s]|ничего себе|неожиданно|удивительно|не ожидал|\bwow\b|\bwhoa\b)/iu.test(line)) return 'surprise';
  if (/(?:смущаешь|смущён|смущен|засмущал|blushing|embarrassed)/iu.test(line)) return 'shy';
  if (/(?:поддразни|дразнишь|шучу|подкол|just kidding|teasing)/iu.test(line)) return 'tease';
  if (/(?:ура[!,\s]|радуюсь|я рад[аы]?\b|спасибо|получилось|отлично[!,\s]|здорово[!,\s]|\byay\b|\bawesome\b|thank you|glad to)/iu.test(line)) return 'joy';
  if (/(?:интересно|любопытно|как (?:работает|устроен)|почему|расскажи|\bcurious\b|\binteresting\b|how does|\bwhy\b)/iu.test(line) || /\?\s*$/.test(line)) return 'curious';
  return 'calm';
}
