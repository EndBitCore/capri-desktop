export const VOICE_BRIEF_RULE = 'Write one answer shared by the text chat and speech. Use natural sentences and clear punctuation for reading aloud. Include the details the user needs. Speech reads the visible answer. Do not generate a separate spoken summary or a [[voice: ...]] tag. Preserve exact wording for quotations, translations and explicit read-aloud requests.';

export function voiceTag(raw) {
  return /\[\[voice:\s*([\s\S]{1,1600}?)\]\]/iu.exec(String(raw || ''))?.[1]?.trim() || '';
}

export function spokenReply(raw, visible) {
  let text = String(visible || '');
  text = text.replace(/```[\s\S]*?(?:```|$)/gu, ' ').replace(/!\[[^\]]*\]\([^)]*\)/gu, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1').replace(/https?:\/\/\S+/giu, ' ')
    .replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)/gmu, '').replace(/[*_`]/gu, '').replace(/\s+/gu, ' ').trim();
  return text;
}

export function explicitReadAloud(request) {
  return /прочитай вслух|зачитай|озвучь|повтори|read aloud|read out|repeat exactly/iu.test(String(request || ''));
}
