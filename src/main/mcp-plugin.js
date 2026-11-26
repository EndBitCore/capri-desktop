'use strict';
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const fs=require('node:fs');
async function run(server,request,{cwd=process.cwd()}={}) {
 if(!server||typeof server.command!=='string'||!server.command||server.url)throw Error('Поддерживается MCP stdio; HTTP/OAuth требуют отдельного подключения.');
 const expand=value=>String(value).replace(/\$\{(?:CLAUDE|CODEX)_PLUGIN_ROOT\}/g,cwd);
 if(!Array.isArray(server.args||[])||(server.args||[]).some(x=>typeof x!=='string'))throw Error('Некорректные аргументы MCP');
 let command=expand(server.command),args=(server.args||[]).map(expand);
 const path=require('node:path');
 if(command==='node')command=process.execPath;
 if(process.platform==='win32'&&/^(npx|npm)(?:\.cmd)?$/i.test(command)){
  const cli=(process.env.PATH||'').split(path.delimiter).map(dir=>path.join(dir,'node_modules','npm','bin',command.toLowerCase().startsWith('npx')?'npx-cli.js':'npm-cli.js')).find(file=>fs.existsSync(file));
  if(!cli)throw Error('Для этого MCP установите Node.js с npm/npx и перезапустите Capri.');
  command=process.execPath;args=[cli,...args];
 }
 if(!Array.isArray(server.args||[])||args.some(x=>x.length>8000))throw Error('Некорректные аргументы MCP');
 const child=spawn(command,args,{cwd,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,ELECTRON_RUN_AS_NODE:'1',...Object.fromEntries(Object.entries(server.env||{}).map(([k,v])=>[k,expand(v)]))}});
 const stop=()=>child.kill();process.once('exit',stop);
 let next=0,buffered=0;const pending=new Map();let timer;
 const fail=error=>{for(const p of pending.values())p.reject(error);pending.clear();};
 child.on('error',fail);child.on('exit',()=>fail(Error('MCP-сервер завершил работу.')));child.stdin.on('error',fail);child.stderr.resume();
 const send=message=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');
 const lines=readline.createInterface({input:child.stdout,crlfDelay:Infinity});
 lines.on('line',line=>{
  buffered+=line.length;if(buffered>4*1024*1024){fail(Error('Слишком большой ответ MCP'));child.kill();return;}
  try{const message=JSON.parse(line),p=pending.get(message.id);
   if(p){pending.delete(message.id);message.error?p.reject(Error(message.error.message||'Ошибка MCP')):p.resolve(message.result);}
   else if(message.method&&message.id!=null)send(message.method==='ping'?{id:message.id,result:{}}:{id:message.id,error:{code:-32601,message:'Client capability not supported'}});
  }catch{fail(Error('Некорректный JSON-RPC ответ MCP'));}
 });
 const rpc=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});send({id,method,params});});
 timer=setTimeout(()=>{fail(Error('MCP: превышен лимит 25 секунд'));child.kill();},25000);
 try{
  const hello=await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'capri',version:'0.9.33'}});
  if(!['2024-11-05','2025-03-26','2025-06-18'].includes(hello.protocolVersion))throw Error('Версия MCP не поддерживается: '+hello.protocolVersion);
  send({method:'notifications/initialized'});
  if(request.tool==='list_tools')return {ok:true,...await rpc('tools/list',request.arguments?.cursor?{cursor:request.arguments.cursor}:{})};
  if(request.tool!=='call_tool'||!request.arguments?.name)throw Error('Укажите инструмент MCP');
  const result=await rpc('tools/call',{name:request.arguments.name,arguments:request.arguments.arguments||{}});
  return {ok:!result.isError,...result};
 }finally{process.removeListener('exit',stop);clearTimeout(timer);lines.close();child.stdin.end();child.kill();}
}
if(require.main===module){let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>input+=chunk);process.stdin.on('end',async()=>{
 try{const request=JSON.parse(input),servers=JSON.parse(fs.readFileSync('mcp-config.json','utf8'));const result=await run(servers[request.arguments?.server],request);process.stdout.write(JSON.stringify(result));}
 catch(error){process.stdout.write(JSON.stringify({ok:false,error:error.message}));}
});}
module.exports={run};
