import { switchLayout } from './layout.js';
export { switchLayout };

const protectedPattern = /(```[\s\S]*?(?:```|$)|`[^`\r\n]*`|<\/?[a-z][^<>\r\n]*>|(?:https?:\/\/|www\.)[^\s<>]+|\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b|\b\d+(?:[.,:]\d+)+\b)/gi;

function polishSegment(input, atStart) {
  return input
    .replace(/[\t ]+/g, ' ')
    .replace(/[ ]+([,.;:!?])/g, '$1')
    .replace(/([.,;:]|[!?]+)(?=[\p{L}\p{N}])/gu, '$1 ')
    .replace(/\.{4,}/g, '...')
    .replace(/ +(?:-{1,2}|[—–]) +/g, ' — ')
    .replace(/[ \t]+(?=\r?\n)|(?<=\n)[ \t]+/g, '')
    .replace(/(^[ ]*|\n|[.!?] +)([\p{Ll}])/gu, (match, prefix, letter, index) =>
      index === 0 && !atStart && /^ *$/.test(prefix) ? match : prefix + letter.toUpperCase());
}

export function fixTextLocally(text) {
  return String(text ?? '').trim().split(protectedPattern)
    .map((part, index) => index % 2 ? part : polishSegment(part, index === 0))
    .join('');
}
