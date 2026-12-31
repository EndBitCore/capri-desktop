'use strict';
// Intent controls tools/completion, not the contents of generated programs.
function taskIntent(goal,context=[]) {
  let text=String(goal||'').split('\n\n(Note for you')[0];
  let followUp=false;
  // A refusal must not inherit the previous command as a clarification.
  const refusal = /^\s*(?:пожалуйста[, ]+|please\s+)?(?:не\s+(?:открывай|запускай|удаляй|трогай|создавай|сохраняй|включай|выключай|надо|нужно)|(?:do not|don['’]t)\s+(?:open|run|delete|create|save|launch))(?![\p{L}])/iu;
  if (refusal.test(text) && !/[,;.!?]\s*\p{L}|\s(?:а|затем|вместо этого|instead|then)\s/iu.test(text.replace(/^\s*пожалуйста[, ]+/iu, ''))) {
    return {...taskIntent(''), request:text};
  }
  const standalone = context.length ? taskIntent(text) : null;
  if(standalone && !standalone.actionRequired && !standalone.research){
    const reply=require('./dialogue-context').clarificationReply(text,context);
    if(reply){
      const previous=taskIntent(reply.goal,reply.context);
      if(previous.actionRequired)return {...taskIntent(`${previous.request}\nУточнение пользователя: ${reply.answer}`,[]),followUp:true};
    }
  }
  if (/^\s*(?:проверь|проверить|check)(?:[.!\s]*)$/iu.test(text)) {
    const offer=[...context].reverse().find(m=>m.role==='assistant'&&typeof m.content==='string');
    const target=/(?:могу|можем|предлагаю|готова?|can|could)[^.!?]{0,100}?(?:проверить|проверю|check)\s+([^.!?\n]{3,100})/iu.exec(offer?.content||'')?.[1]?.trim();
    if (target) { text=`проверь ${target}`; followUp=true; }
  }
  const hearingQuestion=/(?:можешь|умеешь|можно|принимать|can you|support)[\s\S]*?(?:голосов|аудиосообщ|voice message|audio message)|(?:не слыш|микрофон.*не работает)/iu.test(text);
  if(/^\s*(?:да|давай|ага|угу|ок(?:ей)?|хорошо|делай|yes|ok(?:ay)?|do it)(?:\s+(?:делай|сделай|создавай|открывай))?[.!\s]*$/iu.test(text)&&context.length){
    const before=context.at(-1)?.role==='user'&&String(context.at(-1).content||'').split('\n\n(Note for you')[0].trim()===text.trim()?context.slice(0,-1):context;
    const previous=before.findLastIndex(m=>m.role==='user'&&!m.scripted);
    if(previous>=0&&typeof before[previous].content==='string'){
      const inherited=taskIntent(before[previous].content,before.slice(0,previous));
      if(inherited.actionRequired)return {...inherited,followUp:true};
    }
  }
  // A prompt describes work for another model. Its subject is not a request to do that work here.
  const promptDraft=/(?:накидай|напиши|составь|подготовь|сделай|создай|сгенерируй|write|draft|create|generate)\s+(?:(?:мне|пожалуйста|a|the|please)\s+)*(?:промпт|prompt)(?![\p{L}])/iu.test(text)
    && !/(?:сохрани|запиши|save)\s+(?:[\s\S]{0,40}?)(?:файл|документ|file|document)|(?:и|затем|потом|then|,\s*and)\s+(?:открой|запусти|удали|установи|open|run|delete|install)(?![\p{L}])/iu.test(text);
  const explaining=promptDraft||/^\s*(?:объясни|расскажи|научи|как\s+(?:сделать|создать|написать)|explain|how\s+to)(?![\p{L}])/iu.test(text);
  const create=!explaining&&/(?:сдела(?:й|ть)|созда(?:й|ть)|напиши|написать|собери|собрать|разработай|сгенерируй|make|create|build|write|develop)/iu.test(text);
  const extension=create&&/плагин|скилл|навык|plugin|skill/iu.test(text);
  const commandText=require('./dialogue-context').requestText(text).replace(
    /^(?:поиграем|сыграем|let['’]s\s+play)(?:[,.!?]+\s*|\s+)(?=(?:открой|открыть|запусти|запустить|open|launch|start|run)\s+\S)/iu, '');
  const pcAction=!explaining&&/^\s*(?:очисти|очистить|очисть|почисти|почистить|empty|clear|открой|открыть|запусти|запустить|закрой|закрыть|удали|удалить|снеси|деинсталлируй|установи|установить|проверь|проверить|найди|найти|скачай|исправь|почини|измени|изменить|перемести|переместить|скопируй|сохрани|включи|выключи|отключи|настрой|напомни|запомни|переименуй|сверни|разверни|выставь|убавь|прибавь|поставь|покажи|прочитай|прочти|отправь|нажми|кликни|набери|напечатай|введи|прокрути|пролистай|вставь|перезагрузи|выключить|open|run|launch|close|delete|remove|uninstall|install|check|find|fix|move|copy|save|set|rename|click|type|press|scroll|paste|read|download|restart|remember|remind)(?![\p{L}])/iu.test(commandText);
  const notebook=!explaining&&/(?:заметк|записк|блокнот|\bnotes?\b|notebook)/iu.test(text)&&!/(?:\.(?:docx?|txt|md)\b|\bfile\b|файл)/iu.test(text);
  const noteMutation=notebook&&/(?:запиши|записать|добавь|добавить|создай|создать|сохрани|сохранить|дополни|переименуй|закрепи|открепи|удали|удалить|\b(?:write|save|create|add|append|rename|pin|unpin|delete|remove)\b)/iu.test(commandText);
  const research=!notebook&&/^\s*(?:найди|найти|поищи|загугли|погугли|узнай|find|search)(?![\p{L}])/iu.test(commandText)&&!/файл|папк|на (?:мо[её]м )?(?:компьютере|пк|диске)|рабоч.{0,8}стол|\b(?:file|folder|desktop|downloads)\b|[a-z]:|\\/iu.test(text);
  const artifact=!notebook&&create&&!extension&&/змейк|игр[ауые]|игру|калькулятор|программ[ау]|приложени[ея]|страниц|сайт|скрипт|файл|документ|отч[её]т|snake|game|calculator|app\b|program|page|script|file|document|report|\.html?\b|\.py\b/iu.test(text);
  const runnable=artifact&&/змейк|игр|калькулятор|программ[ау]|приложени[ея]|страниц|сайт|snake|game|calculator|app\b|program|page|\.html?\b/iu.test(text);
  const html=runnable&&!/python|питон|pygame|\.py\b|c\+\+|c#|rust|java(?!script)|\.exe\b/iu.test(text);
  const interactive=html&&/змейк|игр|калькулятор|приложени|snake|game|calculator|app\b/iu.test(text);
  const desktop=artifact&&/рабоч(?:ий|ем|его|ему|им|ую)\s+стол|desktop/iu.test(text);
  const directory=!notebook&&create&&/папк|folder|directory/iu.test(text);
  const actionRequired=artifact||directory||extension||pcAction&&!research||create&&/громк|ярк|микрофон|настройк|рабоч(?:ий|ем|его|ему|им|ую)\s+стол|desktop/iu.test(text);
  const singleArtifact=artifact&&!/(?:(?<![\p{L}\p{N}])(?:и|and|then)(?![\p{L}\p{N}])|потом|затем|после|,)[\s\S]*?(?:открой|запусти|удали|перемести|скопируй|установи|создай|сделай|open\b|run\b|delete\b|install\b|create\b)/iu.test(text);
  const mutationRequired=artifact||directory||extension||pcAction&&!/^(?:проверь|проверить|найди|найти|покажи|прочитай|прочти|check|find|read)(?![\p{L}])/iu.test(commandText);
  const diagnosticQuestion = /(?:что|како[йея]|какие|почему|куда|сколько|what|which|why|how much)(?![\p{L}])/iu.test(text);
  const liveSystemState = /(?:грузит|нагружает)\s+(?:процессор|диск|систему)|занимает\s+(?:память|место)|свободн[\p{L}]*\s+мест|мест[ао]\s+на\s+диске|нагрузк[\p{L}]*\s+на\s+систему|(?:cpu|memory)\s+usage|free\s+disk\s+space/iu.test(text);
  const localDiagnostics = diagnosticQuestion && liveSystemState
    && !/^(?:что такое|чем отличается|как устроен|what is|how does)(?![\p{L}])/iu.test(commandText);
  const toolRelevant=actionRequired||localDiagnostics||/экран|скрин|монитор|не работает|тормозит|микрофон|слышишь|что.*(?:слыш|видишь)|помни|напомни|зовут|прочитай|переведи.*(?:файл|изображение)|screen|remember|remind/iu.test(text);
  const navigationOnly=!artifact&&!directory&&!extension&&/^(?:открой|открыть|open)(?![\p{L}])/iu.test(commandText)&&!/(?:и|потом|затем|and|then)[\s,]+(?:заполни|прочитай|проверь|расскажи|объясни|найди|скачай|установи|открой|нажми|введи|отправь|сохрани|fill|read|check|summarize|find|download|install|open|click|type|send|save)|авториз|войти|вход|sign in|log in/iu.test(commandText);
  const music = Boolean(require('./song-request').musicPreference(text.split('\nУточнение пользователя:')[0]));
  return {navigationOnly,research,localDiagnostics,toolRelevant:toolRelevant||music||notebook,actionRequired:actionRequired||music||noteMutation,mutationRequired:mutationRequired||music||noteMutation,music,extension,hearingQuestion,artifact,directory,runnable,html,interactive,desktop,singleArtifact,request:text,followUp,maxTokens:runnable?6000:artifact||extension?4096:0};
}
// A self-contained system request doesn't need old conversations or user facts.
// Leave references, personal preferences and clarification replies intact.
function standalonePcRequest(intent) {
  if (!intent.actionRequired && !intent.localDiagnostics || intent.followUp || intent.music ||
      intent.artifact || intent.extension || intent.directory) return false;
  const text = intent.request.trim();
  return /^(?:открой|запусти|закрой|найди|установи|удали|проверь|перемести|переименуй|выставь|убавь|прибавь|покажи|включи|выключи|перезагрузи|open|launch|check|install|delete|move|rename|set|close|restart)\s/iu.test(text)
    && !/(?:^|\s)(?:эт\p{L}*|его|е[её]|их|им|там|тут|туда|оттуда|прошл\p{L}*|предыдущ\p{L}*|снова|ещ[её]|мо[яйеёихю]\p{L}*|мой|любим\p{L}*|обычн\p{L}*|как|тоже|также|последн\p{L}*|втор\p{L}*|перв\p{L}*|указанн\p{L}*|it|them|that|this|there|again|my|previous|last|same|other)(?!\p{L})|помни|заметк|записк|напомни|контакт|предпочт|диалог|переписк|истори|из чата|remember|notes?|chat history/iu.test(text)
    && /файл|папк|приложени|программ|громкост|яркост|процессор|диск|процесс|озу|видеокарт|ярлык|рабоч\p{L}* стол|(?<!\p{L})пк(?!\p{L})|[a-z]:\\|\b(?:cpu|gpu|ram|file|folder|volume|desktop|app)\b/iu.test(text);
}
function artifactPrompt(intent) {
  if(!intent.artifact)return '';
  return `This request requires a REAL saved artifact, not a code block or a promise. Use create_file/create_document or edit_file with the complete content. ${intent.html?'For a game/app with no language specified, create ONE self-contained .html file with inline CSS and JavaScript, no external libraries, no downloads, no Python requirement. Keep it compact but complete and playable.':''} ${intent.desktop?'Save it under the actual Desktop path given in the PC facts. Do not substitute Documents or a temporary folder.':''} Read/check the resulting file. finish_task must reference its actual agentStep. If it fails, report the concrete error; do not claim it exists.`;
}
function shouldUseAgent(intent,{tools=false,handled=false,enabled=true,capable=true,chatty=false}={}) {
  return !intent.research&&enabled&&capable&&(!chatty||intent.actionRequired||intent.localDiagnostics)&&(tools&&intent.toolRelevant||intent.actionRequired&&!handled);
}
module.exports={taskIntent,artifactPrompt,shouldUseAgent,standalonePcRequest};
