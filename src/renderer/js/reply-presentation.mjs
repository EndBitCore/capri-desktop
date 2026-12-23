export function voiceTag(raw) {
  return /\[\[voice:\s*([\s\S]{1,1600}?)\]\]/iu.exec(String(raw || ''))?.[1]?.trim() || '';
}

export function spokenReply(raw, visible) {
  let text = String(visible || '');
  text = text.replace(/```[\s\S]*?(?:```|$)/gu, ' ').replace(/!\[[^\]]*\]\([^)]*\)/gu, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .replace(/(?:https?:\/\/|www\.)[^\s<>"«»]+/giu, ' ')
    .replace(/(?<![\p{L}\p{N}@.-])(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|ru|рф|io|me|ai|tv|dev|gg|ly|be)(?![\p{L}\p{N}-])(?:[/:?#][^\s<>"«»]*)?/giu, ' ')
    .replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)/gmu, '').replace(/[*_`]/gu, '').replace(/\s+/gu, ' ').trim();
  return text;
}

export function explicitReadAloud(request) {
  return /прочитай вслух|зачитай|озвучь|повтори|read aloud|read out|repeat exactly/iu.test(String(request || ''));
}
