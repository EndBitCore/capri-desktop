'use strict';

// Keep unambiguous social messages out of PC automation and web search. Other
// requests still use the normal tool path, including follow-ups such as "давай".
function conversationOnly(text) {
  const t = String(text || '').trim().replace(/^(?:капри|capri)[,\s]+/iu, '');
  if (!t || t.length > 400 || /https?:\/\/|\(Files:/i.test(t)) return false;
  if (/(?<![\p{L}])(?:открой|закрой|найди|поищи|загугли|скачай|установи|удали|создай|запусти|проверь|напомни|включи|выключи|покажи|open|close|search|find|install|delete|run|remind)(?![\p{L}])/iu.test(t)) return false;
  const social = /^(?:привет(?:ик|ики)?|здравствуй(?:те)?|доброе утро|добрый (?:день|вечер)|спокойной ночи|как (?:ты|дела|настроение|поживаешь)|кто ты|ты кто|что ты (?:любишь|думаешь|чувствуешь)|я (?:тебя люблю|скучаю|устал[а]?|рад[а]?)|мне (?:грустно|одиноко|весело|скучно)|ты (?:меня любишь|мне нравишься)|давай (?:поговорим|поболтаем|пообщаемся)|расскажи (?:анекдот|шутку)|hello|hi|hey|how are you|i love you|i miss you|i feel sad|let['’]s (?:talk|chat))(?![\p{L}])/iu.test(t);
  if (social) return true;
  if (/экран|скрин|мой (?:файл|компьютер|пк)|тормозит|не работает|не слыш|не видишь|микрофон|доступ к|установлено|сейчас|сегодня|новост|погод|курс валют|цен[аыу]/iu.test(t)) return false;
  return /^(?:что такое|чем отличается|объясни|расскажи (?:о|про)|скажи|повтори|переведи|what is|explain|repeat|translate)(?![\p{L}])/iu.test(t);
}

module.exports = { conversationOnly };
