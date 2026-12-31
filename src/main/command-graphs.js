'use strict';

const originals=require('./command-presets.json');
const retained=new Set([0,1,2,3,4,9,10,12,13,14,15,16,17,20,23,27,28,29,32,36,37,44,45,49]);
const removed=new Set(['astra-24','astra-25','astra-41','local-evening','local-pause','local-find']);
const localPresets=require('./quick-actions').commands.map(([id,,name,...phrases])=>({
  id:'local-'+id,name,enabled:true,phrases,nodes:[{id:'1',kind:'system',value:id,next:''}]
}));
const presets=[...originals.filter((_,index)=>retained.has(index)),...localPresets];
const builtins=new Map(originals.map(graph=>[graph.id,graph]));

function restorePresets(graphs) {
  const present = new Set(graphs.map(graph => graph.id));
  return [...graphs, ...presets.filter(graph => !present.has(graph.id))];
}

// Preserve enabled commands and user edits when upgrading an existing library.
const reservedCommand=compileCommands(localPresets,false);
const fixedPhrases={
  'local-volume':['Громкость 35%','Поставь громкость на 35 процентов'],
  'local-shutdown':['Выключи ПК через 30 минут','Выключи комп через полчаса','Выключи компьютер через 30 минут'],
  'local-restart':['Перезагрузи ПК через 10 минут','Перезагрузи компьютер через десять минут']
};
function upgradePreset(g){
  const fixed=fixedPhrases[g.id];
  if (!fixed || !g.phrases.some(p=>fixed.includes(p))) return g;
  const preset=localPresets.find(item=>item.id===g.id);
  const operation=preset.nodes[0].value;
  const upgrade=list=>[...new Set([...preset.phrases,...list.filter(p=>!fixed.includes(p))])];
  const graph=structuredClone(g);
  graph.phrases=upgrade(graph.phrases);
  if (['Громкость 35%','Выключение через 30 минут','Перезагрузка через 10 минут'].includes(g.name)) graph.name=preset.name;
  if (graph.editor) {
    graph.editor.name=graph.name;
    for(const node of graph.editor.nodes){
      const field=node.type==='voice'?'phrase':'trigger';
      const phrases=String(node.data?.[field] || '').split('|').map(p=>p.trim());
      if(phrases.some(p=>fixed.includes(p))) node.data[field]=upgrade(phrases).join(' | ');
      if(node.type==='local_action' && fixed.includes(node.data.text)){
        node.type='system_action';
        node.data={operation};
      }
    }
  }
  for(const node of graph.nodes){
    if(node.kind==='local' && fixed.includes(node.value)){
      node.kind='system';
      node.value=operation;
    }
  }
  return graph;
}
function libraryWithLocal(graphs) {
  if (!graphs) return presets;
  if (!graphs.some(g=>g.id.startsWith('local-'))) return [...graphs,...localPresets];
  const updated=graphs.map(upgradePreset);
  const old=graphs.find(g=>g.id==='local-find');
  if(old && !updated.some(g=>g.id==='local-text-search'))
    updated.push({...localPresets.find(g=>g.id==='local-text-search'),enabled:old.enabled});
  if(updated.some(g=>removed.has(g.id))) return updated.filter(g=>!removed.has(g.id));
  return updated.some((g,i)=>g!==graphs[i]) ? updated : graphs;
}
function compactLibrary(graphs){
 if(!graphs)return presets;
 return graphs.filter(graph=>{
   if(removed.has(graph.id))return false;
   const original=builtins.get(graph.id);
   if(!original||graph.enabled||presets.includes(original))return true;
   if(graph.name!==original.name||graph.editor&&graph.editor.group!=='main')return true;
   if(JSON.stringify(graph.phrases)!==JSON.stringify(original.phrases))return true;
   if(graph.editor){
     const nodes=graph.editor.nodes;
     if(nodes.length!==original.nodes.length+1||nodes[0]?.type!=='text_cmd')return true;
     if(nodes.some((n,i)=>n.disabled||n.x!==52||n.y!==30+i*125))return true;
   }
   return graph.nodes.length!==original.nodes.length||graph.nodes.some((node,i)=>{
     const saved=original.nodes[i];
     return node.kind!==saved.kind||node.value!==saved.value||node.next!==saved.next||node.otherwise;
   });
 });
}
const allowedKeys=new Set(originals.flatMap(g=>g.nodes.filter(n=>n.kind==='keys').map(n=>n.value)));
const windows=new Set(originals.flatMap(g=>g.nodes.filter(n=>n.kind==='windows').map(n=>n.value)));
const kinds=new Set(['system','local','media','read','prompt','classify','json','windows','site','keys','message','wait','if','lock','clipboard','unsupported']);
function validKeys(value){
 if(typeof value!=='string')return false;
 const parts=value.split('+');
 if(parts.length>5||!parts.length)return false;
 const key=parts.pop();
 const modifiers=parts.map(p=>p.toLowerCase());
 if(new Set(modifiers).size!==modifiers.length||modifiers.some(p=>!['ctrl','control','alt','shift','super','win','meta'].includes(p)))return false;
 return /^(?:[a-z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Left|Right|Up|Down|Space|Enter|Escape|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Plus|Equal|Minus|numadd|numsub)$/i.test(key);
}
function validate(graph){
 if(!graph||!Array.isArray(graph.nodes)||graph.nodes.length>80||!Array.isArray(graph.phrases))throw Error('Некорректный сценарий');
 const nodes=graph.nodes.map(n=>{
   if(!n||!kinds.has(n.kind)||typeof n.id!=='string'||!/^\w{1,32}$/.test(n.id))throw Error('Некорректный узел');
   return {id:n.id,kind:n.kind,disabled:n.disabled===true,value:String(n.value??'').slice(0,500),next:String(n.next||''),otherwise:String(n.otherwise||''),x:Math.max(-2000,Math.min(2000,Number(n.x)||0)),y:Math.max(-2000,Math.min(2000,Number(n.y)||0))};
 });
 const ids=new Set(nodes.map(n=>n.id));
 if(ids.size!==nodes.length||nodes.some(n=>[n.next,n.otherwise].some(id=>id&&!ids.has(id))))throw Error('Проверьте связи узлов');
 const editor=graph.editor?structuredClone(graph.editor):undefined;
 if(editor&&(!Array.isArray(editor.nodes)||!Array.isArray(editor.edges)||editor.nodes.length>81||editor.edges.length>162||JSON.stringify(editor).length>120000))throw Error('Проверьте размер схемы');
 return {editor,entry:graph.entry,voiceOnly:graph.voiceOnly===true,id:String(graph.id||'').slice(0,80),name:String(graph.name||'').trim().slice(0,100)||'Команда',enabled:graph.enabled===true,phrases:graph.phrases.filter(p=>typeof p==='string').slice(0,30).map(p=>p.trim().slice(0,100)).filter(Boolean),nodes};
}
function triggers(graph){
 if(!graph.editor)return [];
 const result=[];
 for(const node of graph.editor.nodes){
   if(node.disabled||!['voice','text_cmd','hotkey','schedule'].includes(node.type))continue;
   const entry=graph.editor.edges.find(edge=>edge.from===node.id&&edge.fromPort==='out')?.to;
   if(entry)result.push({...node,entry});
 }
 return result;
}
function compileCommands(graphs,engine){
 const routes=[];
 function add(graph,phrases,channel,entry){
   for(const phrase of phrases){
     const parts=phrase.trim().split(/\s+/);
     const query=/^\{(?:text|query)\}$/iu.test(parts.at(-1));
     if(query)parts.pop();
     const prefix=parts.join(' ').toLowerCase();
     if(prefix)routes.push({graph,entry,prefix,query,channel,words:parts.length});
   }
 }
 for(const graph of graphs){
   if(!graph.editor){
     add(graph,graph.phrases,graph.voiceOnly?1:2);
     continue;
   }
   for(const trigger of triggers(graph)){
     if(!['voice','text_cmd'].includes(trigger.type))continue;
     const phrases=String(trigger.data?.phrase||trigger.data?.trigger||'').split('|');
     add(graph,phrases,trigger.type==='voice'?1:0,trigger.entry);
   }
 }
 return require('./command-index').compile(routes,engine);
}
function match(graph,text,voice=false,exactOnly=false){
 return compileCommands([graph])(text,voice,exactOnly)?.input??null;
}
// Config replaces the array on save. Reuse the index until an edit or reload.
let indexedLibrary,lookup;
function findCommand(library,text,voice=false){
 const graphs=library||presets;
 if(!lookup||graphs!==indexedLibrary){
   lookup=compileCommands(compactLibrary(graphs).filter(graph=>graph.enabled));
   indexedLibrary=graphs;
 }
 return lookup(text,voice);
}
async function run(graph,input,actions){
 const nodes=new Map(graph.nodes.map(n=>[n.id,n]));
 const visiting=new Set(),checked=new Set();
 function check(id){
   if(!id||checked.has(id))return;
   if(visiting.has(id))throw Error('Обнаружен цикл');
   visiting.add(id);
   const node=nodes.get(id);
   if(!node.disabled&&node.kind==='unsupported')throw Error('Сначала замените несовместимый узел');
   check(node.next);
   if(!node.disabled&&node.kind==='if')check(node.otherwise);
   visiting.delete(id);
   checked.add(id);
 }
 const first=graph.editor?nodes.get(input.entry||graph.entry):graph.nodes[0];
 if(!first)throw Error('Соедините выход триггера со входом действия');
 check(first.id);
 let output=input.query,clip='';
 const seen=new Set(),messages=[];
 let node=first;
 while(node){
   if(seen.has(node.id))throw Error('Обнаружен цикл');
   seen.add(node.id);
   if(node.disabled){node=nodes.get(node.next);continue;}
   const value=node.value.replace(/\{\{(input|output|llm_output|clipboard)\}\}|\{query\}/g,(_,key)=>{
     if(key==='clipboard')return clip;
     if(key==='output'||key==='llm_output')return output;
     return input.query;
   });
   let next=node.next;
   switch(node.kind){
     case 'system':
     case 'local':
       output=await actions.system(value,node.kind==='local');
       messages.push(output);
       break;
     case 'if': {
       const matched=node.value==='{{output}} != ""'?Boolean(output):output.toLowerCase().includes(value.toLowerCase());
       if(!matched)next=node.otherwise;
       break;
     }
     case 'media': await actions.media(value);break;
     case 'read':
       if(value==='write')actions.write(output);
       else output=clip=actions.read();
       break;
     case 'tts': messages.push(value);break;
     case 'prompt': case 'classify': case 'json':
       output=await actions.ask(node.kind,value,output);
       if(!next)messages.push(output);
       break;
     case 'message': messages.push(value);break;
     case 'wait': await new Promise(resolve=>setTimeout(resolve,Math.min(3000,Math.max(0,Number(value)||0))));break;
     case 'site': {
       const url=new URL(node.value.replace(/\{query\}/g,()=>encodeURIComponent(input.query)));
       if(!['https:','http:'].includes(url.protocol))throw Error('Укажите адрес HTTP или HTTPS');
       await actions.site(url.href);break;
     }
     case 'windows': if(windows.has(value))await actions.windows(value);else await actions.app(node.value);break;
     case 'lock': await actions.lock();break;
     case 'clipboard': await actions.clipboard();break;
     case 'keys': await actions.keys(value);break;
     default: throw Error('Для этого узла нужен встроенный аналог Капри');
   }
   node=nodes.get(next);
 }
 return messages.join('\n')||'Команда выполнена.';
}
module.exports={reservedCommand,libraryWithLocal,localPresets,validKeys,compactLibrary,restorePresets,allowedKeys,presets,windows:[...windows],validate,triggers,match,compileCommands,findCommand,run};
