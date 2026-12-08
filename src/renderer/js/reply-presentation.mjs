export const VOICE_BRIEF_RULE = 'Write the full useful answer for the text chat, with details and steps when needed. Before it, put [[voice: a natural spoken summary of the same answer in 1–3 short sentences, at most 70 words]]. This hidden voice summary must keep the actual conclusion, important uncertainty and next action; it must not invent facts or add a new claim. Then write the complete written reply without this tag. Speak in natural conversational sentences, without headings, service phrases or reading out URLs. For a clarification, keep the same single question and its concrete alternatives in speech and text so the user can answer aloud. For a routine action, a short confirmation of the verified result is enough. Never put code, links or lists in the spoken summary. For explicit read-aloud, exact quotation or translation requests, omit the voice tag and provide the requested text.';

export function voiceTag(raw) {
  return /\[\[voice:\s*([\s\S]{1,1600}?)\]\]/iu.exec(String(raw || ''))?.[1]?.trim() || '';
}

export function spokenReply(raw, visible, maxWords = 80) {
  let text = voiceTag(raw) || String(visible || '');
  text = text.replace(/```[\s\S]*?(?:```|$)/gu, ' ').replace(/!\[[^\]]*\]\([^)]*\)/gu, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1').replace(/https?:\/\/\S+/giu, ' ')
    .replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)/gmu, '').replace(/[*_`]/gu, '').replace(/\s+/gu, ' ').trim();
  const sentences = text.match(/[^.!?]+(?:[.!?]+|$)/gu) || [];
  text = sentences.slice(0, 3).join('').trim();
  const words = text.split(/\s+/u);
  if (words.length > maxWords) {
    const clipped = words.slice(0, maxWords).join(' ');
    const end = clipped.search(/[.!?][^.!?]*$/u);
    text = end > clipped.length * .4 ? clipped.slice(0, end + 1) : clipped.replace(/[,;:—–-]+$/u, '') + '…';
  }
  return text;
}

export function explicitReadAloud(request) {
  return /прочитай вслух|зачитай|озвучь|повтори|read aloud|read out|repeat exactly/iu.test(String(request || ''));
}
