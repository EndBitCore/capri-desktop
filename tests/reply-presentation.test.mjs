import test from 'node:test';
import assert from 'node:assert/strict';
import { spokenReply, voiceTag, explicitReadAloud } from '../src/renderer/js/reply-presentation.mjs';

globalThis.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});
globalThis.window=globalThis;
const {Chat,clean,setSentenceCap}=await import('../src/renderer/js/chat.js');

test('the spoken summary keeps its conclusion while the full written answer stays visible',()=>{
 const raw='[[voice: Причина пока не подтверждена. Сначала проверим сеть.]]\nПодробный ответ.\n\n1. Проверьте соединение.\n2. Сравните результаты.\n3. Не меняйте настройки до проверки.';
 assert.equal(spokenReply(raw,clean(raw)),'Причина пока не подтверждена. Сначала проверим сеть.');
 assert.match(clean(raw),/3\. Не меняйте/);assert.doesNotMatch(clean(raw),/voice:/);
 assert.equal(voiceTag('[[voice: ещё не готово'), '');
});

test('fallback speech stays bounded and does not read code or URLs',()=>{
 const text='# Итог\nПервая мысль. Вторая мысль. Третья мысль. Четвёртая мысль.\n```js\nsecret();\n```\nhttps://example.test/';
 const spoken=spokenReply('',text);assert.match(spoken,/Третья/);assert.doesNotMatch(spoken,/Четвёртая|secret|https/);
 assert.ok(spokenReply('', 'слово '.repeat(400)).split(/\s+/).length<=80);
 assert.equal(explicitReadAloud('прочитай вслух весь текст'),true);assert.equal(explicitReadAloud('объясни подробно'),false);
});

test('streamed text and voice use different content without a second model call',()=>{
 setSentenceCap(0);const spoken=[],shown=[];
 const chat=Object.assign(Object.create(Chat.prototype),{turn:7,answer:'',briefVoice:true,brain:{lang:'ru'},
  panel:{stream:text=>shown.push(text),setFace(){}},host:{chatLive(){}},recordFeeling(){},
  vc:{voiceOn:true,said:text=>spoken.push(text)},voice:{play(){}},
 });
 chat.onDelta(7,'[[voice: Краткий вывод.]]');
 chat.onDelta(7,'\nПодробности: первый шаг. Второй шаг. Третий шаг. Четвёртый шаг. Пятый шаг. Шестой шаг.');
 assert.equal(spoken.at(-1),'Краткий вывод.');assert.match(shown.at(-1),/Шестой шаг/);assert.doesNotMatch(shown.at(-1),/voice:/);
});
