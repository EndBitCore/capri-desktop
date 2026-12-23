'use strict';

// Keep unambiguous social messages out of PC automation and web search. Other
// requests still use the normal tool path, including follow-ups such as "давай".
function conversationOnly(text) {
  const t = String(text || '').trim().replace(/^(?:капри|capri)[,\s]+/iu, '');
  if (!t || t.length > 400 || /https?:\/\/|\(Files:/i.test(t)) return false;
  if (/(?<![\p{L}])(?:открой|закрой|найди|поищи|загугли|скачай|установи|удали|создай|запусти|проверь|напомни|включи|выключи|покажи|open|close|search|find|install|delete|run|remind)(?![\p{L}])/iu.test(t)) return false;
  const social = /^(?:привет(?:ик|ики)?|здравствуй(?:те)?|доброе утро|добрый (?:день|вечер)|спокойной ночи|как (?:ты|дела|настроение|поживаешь)|кто ты|ты кто|что ты (?:любишь|думаешь|чувствуешь)|я (?:тебя люблю|скучаю|устал[а]?|рад[а]?)|мне (?:грустно|одиноко|весело|скучно)|ты (?:меня любишь|мне нравишься)|давай (?:поговорим|поболтаем|пообщаемся)|расскажи (?:анекдот|шутку)|hello|hi|hey|how are you|i love you|i miss you|i feel sad|let['’]s (?:talk|chat))(?![\p{L}])/iu.test(t);
  if (social || socialReset(t) || /^(?:кто (?:твой|тебя) (?:создатель|создал)|кто тебя создал|ты (?:ии|искусственный интеллект|человек|конструкт)|откуда ты взялась|who (?:created you|is your creator)|are you (?:an ai|human))[?!.\s]*$/iu.test(t)) return true;
  if (/экран|скрин|мой (?:файл|компьютер|пк)|тормозит|не работает|не слыш|не видишь|микрофон|доступ к|установлено|сейчас|сегодня|новост|погод|курс валют|цен[аыу]/iu.test(t)) return false;
  return /^(?:что такое|чем отличается|объясни|расскажи (?:о|про)|скажи|повтори|переведи|what is|explain|repeat|translate)(?![\p{L}])/iu.test(t);
}
function socialReset(text) {
  return /^(?:капри[,\s]+)?(?:пук|х[аa](?:[ -]?ха)*|лол|lol|ахаха+|привет(?:ик)?|здравствуй|доброе утро|добрый (?:день|вечер)|как дела)[!?.…\s]*$/iu.test(String(text).trim());
}

function publicReply(text) {
  return String(text || '')
    .replace(/<\s*capri-memory\b[^>]*>[\s\S]*?(?:<\/\s*capri-memory\s*>|$)/giu, '')
    .replace(/<\s*(?:[|｜]\s*)+DSML\s*(?:[|｜]\s*)+(?:function_calls|calls)\s*>[\s\S]*?(?:<\/\s*(?:[|｜]\s*)+DSML\s*(?:[|｜]\s*)+(?:function_calls|calls)\s*>|$)/giu, '')
    .replace(/<\/?\s*(?:[|｜]\s*)+DSML\b[\s\S]*$/giu, '')
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/giu, '')
    .trim();
}

function hasReplyText(text) {
  const visible = String(text || '').replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '')
    .replace(/\[\[[\s\S]*?\]\]/g, '').replace(/\[(?:feel|mood|emotion)\s*:[^\]]*\]/gi, '');
  return /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(visible);
}

function recallDay(request, now = new Date()) {
  const text = request.split('\n\n(Note for you')[0].trim();
  if (!/говорили|обсуждали|общались|переписк|диалог|наш чат|talked|discussed|(?:помнишь|вспомни).*(?:вчера|числа)|remember.*yesterday/iu.test(text)
      || /открой|удали|отправь|создай|скачай|\(Files:/iu.test(text)) return null;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (/вчера|yesterday/iu.test(text)) {
    start.setDate(start.getDate() - (/позавчера/iu.test(text) ? 2 : 1));
  } else {
    const match = /(?:^|\s)([12]?\d|3[01]|0[1-9])\s*(?:числа|[-‑]го)(?=[?!. ,]|$)/iu.exec(text);
    if (!match || !Number(match[1])) return null;
    const day = Number(match[1]);
    start.setDate(1);
    if (day > now.getDate()) start.setMonth(start.getMonth() - 1);
    start.setDate(day);
    if (start.getDate() !== day) return null;
  }
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end, text };
}

function isInternalReport(text) {
  return /\b(?:recall_conversation|finish_task|recall_heard)\b|(?:ответила|сообщила|объяснила|сказала)\s+пользователю|(?:told|answered|informed) the user/iu.test(text);
}

module.exports = { conversationOnly, hasReplyText, recallDay, isInternalReport, socialReset, publicReply };
