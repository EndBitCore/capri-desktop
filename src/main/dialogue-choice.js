 'use strict';
const CHOICE={type:'function',function:{name:'ask_choice',description:'When intent, a reference or an unfamiliar term is ambiguous, show 2–4 concrete choices and wait. Never ask on a clear request.',parameters:{type:'object',properties:{question:{type:'string'},options:{type:'array',items:{type:'string'},minItems:2,maxItems:4}},required:['question','options']}}};
const SEARCH={type:'function',function:{name:'search_internet',description:'Research a question after understanding the latest user intent in the conversation. Resolve references first. Formulate a short factual search query yourself; do not copy the whole message, a bare pronoun, or merge unrelated topics. Returns evidence to answer from, not merely an opened browser.',parameters:{type:'object',properties:{query:{type:'string',description:'A self-contained search query naming the subject and needed information'}},required:['query']}}};
const READ={type:'function',function:{name:'read_webpage',description:'Read a relevant source returned by search or a URL supplied by the user. Read it before giving details unsupported by search snippets. Return an answer grounded in the page and cite its URL.',parameters:{type:'object',properties:{url:{type:'string'}},required:['url']}}};
function dialogueChoice({ask,lookup,read,goal,signal,allowSearch=false,onResult=()=>{}}){
 let count=0,permitted=allowSearch,cancelled=false;const searches=new Set(),sources=new Set(String(goal||'').match(/https?:\/\/[^\s)]+/g)||[]);
 return {tools:[CHOICE,SEARCH,...(read?[READ]:[])],singleTask:true,requireFinish:false,maxSteps:6,toolResultLimit:4500,runTool:async(name,args)=>{
  signal.throwIfAborted();
  if(cancelled)return {ok:false,cancelled:true,instruction:'The user cancelled. Stop without searching or acting.'};
  if(name==='ask_choice'){
   if(++count>2)return {ok:false,error:'Ask the user to type the intended spelling or context instead of repeating choices.'};
   const options=[...new Set((Array.isArray(args.options)?args.options:[]).map(v=>String(v).trim()).filter(v=>v&&v.length<=120))];
   if(!String(args.question||'').trim()||options.length<2||options.length>4)return {ok:false,error:'Provide one question and 2–4 distinct short choices.'};
   const choice=await ask({kind:'choice',text:String(args.question).slice(0,300),options});signal.throwIfAborted();
   if(!options.includes(choice)){cancelled=true;return {ok:true,cancelled:true,instruction:'The user declined or did not choose. Stop; do not search or act.'};}
   permitted=!/(?:^|\s)(?:не|без)\s|do not|don't|no search/iu.test(choice)&&/интернет|поиск|искать|найти|search|look up/iu.test(choice);
   return {ok:true,choice,instruction:permitted?'Understand the selected intent in context, then formulate a specific query with search_internet. No search has run yet.':'Continue using this choice; it is intent, not factual evidence. Ask for spelling if needed. Do not search.'};
  }
  if(name==='search_internet'){
   if(!permitted)return {ok:false,error:'Search was not requested. Answer directly if you know; otherwise ask_choice to clarify the intended subject or whether to research it.'};
   const query=String(args.query||'').replace(/\s+/g,' ').trim();
   if(!query||query.length>300||/^(?:е[её]|его|их|это|it|that|them)[.!?]*$/iu.test(query))return {ok:false,error:'Resolve the reference from the conversation and supply a specific query, or ask_choice if ambiguous.'};
   if(searches.has(query.toLowerCase()))return {ok:false,error:'This query was already searched. Use its evidence, read a source, or clarify; do not repeat it.'};
   searches.add(query.toLowerCase());
   try{const evidence=await lookup(query);signal.throwIfAborted();for(const source of evidence.sources||[])sources.add(source.url);const result={ok:true,query,...evidence,instruction:'Answer the original user goal from this evidence. Read a relevant source for details. Do not invent results or treat earlier assistant claims as evidence. If nothing confirms the term, state uncertainty.'};onResult(name,result);return result;}catch(error){signal.throwIfAborted();return {ok:false,error:error.message,instruction:'Explain the actual search error without inventing results.'};}
  }
  if(name==='read_webpage'&&read){
   const url=String(args.url||'');if(!sources.has(url))return {ok:false,error:'Read a URL returned by search or provided by the user. Do not invent a source URL.'};
   try{const page=await read(url);signal.throwIfAborted();const result={ok:true,...page,sources:[{title:page.title||url,url:page.url||url}]};onResult(name,result);return result;}catch(error){signal.throwIfAborted();return {ok:false,error:error.message};}
  }
  return {ok:false,error:'Use only the supplied research or clarification tools.'};
 }};
}
module.exports={dialogueChoice};
