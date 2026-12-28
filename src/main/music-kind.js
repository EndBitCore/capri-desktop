'use strict';

// Explicit track metadata takes precedence over guessing from a video title.
function musicKind({ app = '', url = '', title = '', artist = '', album = '', genre = '' } = {}) {
  if (/\b(?:podcast|interview|tutorial|gameplay|walkthrough|lecture|reaction|news)\b|подкаст|интервью|прохождение|лекция|урок|обзор|новости/iu.test(title)) return 'speech';
  if (/^(music|музыка)$/i.test(genre) ||
      /(?:spotify|foobar2000|aimp|tidal|deezer|applemusic)/i.test(app) ||
      /^https?:\/\/(?:music\.youtube\.com|music\.yandex\.[a-z.]+|open\.spotify\.com|music\.apple\.com)\//i.test(url) ||
      (album && artist)) return 'music';
  if (/\b(?:official\s+(?:music video|audio)|music video|lyrics|lyric video|instrumental|remix|cover|soundtrack|MV)\b|музыкальный клип|(?:^|\s)кавер(?:\s|$)/iu.test(title)) return 'music';
  return 'unknown';
}

module.exports = { musicKind };
