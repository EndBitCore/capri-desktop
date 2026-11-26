'use strict';
// Intent controls tools/completion, not the contents of generated programs.
function taskIntent(goal,context=[]) {
  let text=String(goal||'').split('\n\n(Note for you')[0];
  let followUp=false;
  if (/^\s*(?:проверь|проверить|check)(?:[.!\s]*)$/iu.test(text)) {
    const offer=[...context].reverse().find(m=>m.role==='assistant'&&typeof m.content==='string');
    const target=/(?:могу|можем|предлагаю|готова?|can|could)[^.!?]{0,100}?(?:проверить|проверю|check)\s+([^.!?\n]{3,100})/iu.exec(offer?.content||'')?.[1]?.trim();
    if (target) { text=`проверь ${target}`; followUp=true; }
  }
  const hearingQuestion=/(?:можешь|умеешь|можно|принимать|can you|support)[\s\S]*?(?:голосов|аудиосообщ|voice message|audio message)|(?:не слыш|микрофон.*не работает)/iu.test(text);
  if(/^\s*(?:да|давай|ага|угу|ок(?:ей)?|хорошо|делай|yes|ok(?:ay)?|do it)(?:\s+(?:делай|сделай|создавай|открывай))?[.!\s]*$/iu.test(text)&&context.length){
    const users=context.filter(m=>m.role==='user');const last=users.at(-1);const previous=[...users].reverse().find(m=>{const t=String(m.content||'').split('\n\n(Note for you')[0].trim();return t!==text.trim()&&taskIntent(t).actionRequired;});
    if(previous&&typeof previous.content==='string'){const inherited=taskIntent(previous.content);if(inherited.actionRequired)return {...inherited,followUp:true};}
  }
  const explaining=/^\s*(?:объясни|расскажи|научи|как\s+(?:сделать|создать|написать)|explain|how\s+to)(?![\p{L}])/iu.test(text);
  const create=!explaining&&/(?:сдела(?:й|ть)|созда(?:й|ть)|напиши|написать|собери|собрать|разработай|сгенерируй|make|create|build|write|develop)/iu.test(text);
  const extension=create&&/плагин|скилл|навык|plugin|skill/iu.test(text);
  const commandText=require('./dialogue-context').requestText(text);
  const pcAction=!explaining&&/^\s*(?:очисти|очистить|очисть|почисти|почистить|empty|clear|открой|открыть|запусти|запустить|закрой|закрыть|удали|удалить|установи|установить|проверь|проверить|найди|найти|скачай|исправь|почини|измени|изменить|перемести|переместить|скопируй|сохрани|включи|выключи|настрой|напомни|переименуй|сверни|разверни|выставь|убавь|прибавь|поставь|покажи|отправь|open|run|launch|close|delete|install|check|find|fix|move|copy|save|set|rename)(?![\p{L}])/iu.test(commandText);
  const research=/^\s*(?:найди|найти|поищи|загугли|погугли|узнай|find|search)(?![\p{L}])/iu.test(commandText)&&!/файл|папк|на (?:мо[её]м )?(?:компьютере|пк|диске)|рабоч.{0,8}стол|\b(?:file|folder|desktop|downloads)\b|[a-z]:|\\/iu.test(text);
  const artifact=create&&!extension&&/змейк|игр[ауые]|игру|калькулятор|программ[ау]|приложени[ея]|страниц|сайт|скрипт|файл|документ|отч[её]т|snake|game|calculator|app\b|program|page|script|file|document|report|\.html?\b|\.py\b/iu.test(text);
  const runnable=artifact&&/змейк|игр|калькулятор|программ[ау]|приложени[ея]|страниц|сайт|snake|game|calculator|app\b|program|page|\.html?\b/iu.test(text);
  const html=runnable&&!/python|питон|pygame|\.py\b|c\+\+|c#|rust|java(?!script)|\.exe\b/iu.test(text);
  const interactive=html&&/змейк|игр|калькулятор|приложени|snake|game|calculator|app\b/iu.test(text);
  const desktop=artifact&&/рабоч(?:ий|ем|его|ему|им|ую)\s+стол|desktop/iu.test(text);
  const directory=create&&/папк|folder|directory/iu.test(text);
  const actionRequired=artifact||directory||extension||pcAction&&!research||create&&/громк|ярк|микрофон|настройк|рабоч(?:ий|ем|его|ему|им|ую)\s+стол|desktop/iu.test(text);
  const singleArtifact=artifact&&!/(?:(?<![\p{L}\p{N}])(?:и|and|then)(?![\p{L}\p{N}])|потом|затем|после|,)[\s\S]*?(?:открой|запусти|удали|перемести|скопируй|установи|создай|сделай|open\b|run\b|delete\b|install\b|create\b)/iu.test(text);
  const mutationRequired=artifact||directory||extension||pcAction&&!/^(?:.*?\s)?(?:проверь|проверить|найди|найти|покажи|check|find)(?![\p{L}])/iu.test(text);
  const toolRelevant=actionRequired||/экран|скрин|монитор|не работает|тормозит|микрофон|слышишь|что.*(?:слыш|видишь)|помни|напомни|зовут|прочитай|переведи.*(?:файл|изображение)|screen|remember|remind/iu.test(text);
  const navigationOnly=!artifact&&!directory&&!extension&&/^(?:открой|открыть|open)(?![\p{L}])/iu.test(commandText)&&!/(?:и|потом|затем|and|then)[\s,]+(?:заполни|прочитай|проверь|расскажи|объясни|найди|скачай|установи|открой|нажми|введи|отправь|сохрани|fill|read|check|summarize|find|download|install|open|click|type|send|save)|авториз|войти|вход|sign in|log in/iu.test(commandText);
  return {navigationOnly,research,toolRelevant,actionRequired,mutationRequired,extension,hearingQuestion,artifact,directory,runnable,html,interactive,desktop,singleArtifact,request:text,followUp,maxTokens:runnable?6000:artifact||extension?4096:0};
}
function artifactPrompt(intent) {
  if(!intent.artifact)return '';
  return `This request requires a REAL saved artifact, not a code block or a promise. Use create_file/create_document or edit_file with the complete content. ${intent.html?'For a game/app with no language specified, create ONE self-contained .html file with inline CSS and JavaScript, no external libraries, no downloads, no Python requirement. Keep it compact but complete and playable.':''} ${intent.desktop?'Save it under the actual Desktop path given in the PC facts. Do not substitute Documents or a temporary folder.':''} Read/check the resulting file. finish_task must reference its actual agentStep. If it fails, report the concrete error; do not claim it exists.`;
}
function shouldUseAgent(intent,{tools=false,handled=false,enabled=true,capable=true,chatty=false}={}) {
  return !intent.research&&enabled&&capable&&(!chatty||intent.actionRequired)&&(tools&&intent.toolRelevant||intent.actionRequired&&!handled);
}
module.exports={taskIntent,artifactPrompt,shouldUseAgent};
