'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
app.setPath('userData',path.join(process.env.APPDATA,'capri-desktop'));
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const brain=require('../src/main/brain'),llm=require('../src/main/llm'),pctools=require('../src/main/pctools'),config=require('../src/main/config');
 const {TaskHarness,TaskLedger}=require('../src/main/task-harness');const {Extensions}=require('../src/main/extensions');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-snake-task-'));app.setPath('desktop',dir);
 const output=path.resolve('artifacts/snake-check');fs.mkdirSync(output,{recursive:true});
 const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),600000);let win,code=1;const transcript=[];
 try {
  const model=brain.pick(),goal='сделай змейку на рабочий стол';
  const ledger=new TaskLedger(path.join(output,'task-live.json'),state=>{const t=state.tasks[0];console.log(t?.status,t?.calls,t?.phase,t?.steps.at(-1)?.error||'');});
  const h=new TaskHarness({goal,model:model.name,provider:'capri',signal:ctl.signal,abort:()=>ctl.abort(),extensions:new Extensions(path.join(dir,'extensions')),ledger,
   preview:(file,signal)=>require('../src/main/web-preview').preview(file,signal),repair:request=>require('../src/main/artifact-repair').repairPatch({llm,cfg:config.load(),provider:'capri',model:model.name,onRound:()=>h.round(),...request}),confirm:async()=>false,choose:async q=>q.options[0],capabilities:async()=>({ok:true}),runTool:async(name,args)=>{
    if(!['create_file','read_file','check_code','list_folder'].includes(name))return {ok:false,error:'Test: use direct file creation/reading/checking tools. No app installs or launching.'};
    const raw=args.path||args.file;const target=require('../src/main/docs').resolve(raw);const rel=path.relative(dir,target);
    if(rel.startsWith('..')||path.isAbsolute(rel))return {ok:false,error:'Test desktop is '+dir};
    return pctools.run(name,{...args,open:false},{confirm:async()=>false});
   }});
  const tools=h.configure(pctools.TOOLS);
  const answer=await llm.chat('capri',config.load(),{model:model.name,messages:[{role:'system',content:'You are Capri. Respond in Russian.\n'+h.prompt()+'\nActual Desktop path: '+dir},{role:'user',content:goal}],tools,
   runTool:(n,a)=>{transcript.push({name:n,args:a});return h.run(n,a);},recoverCalls:text=>h.recoverCalls(text),onRaw:piece=>transcript.push({raw:piece}),onRound:()=>h.round(),finish:r=>h.finish(r),stateNote:()=>h.stateNote(),singleTask:true,requireFinish:h.intent.actionRequired?true:'actions',maxSteps:14,maxTokens:h.intent.maxTokens,toolResultLimit:2500},()=>{},ctl.signal);
  h.complete(answer);fs.writeFileSync(path.join(output,'task.json'),JSON.stringify(h.task,null,2));
  if(h.task.status!=='completed')throw Error(h.task.message);
  const file=fs.readdirSync(dir).find(name=>/\.html?$/i.test(name));if(!file)throw Error('No generated HTML');
  const saved=path.join(output,'Snake.html');fs.copyFileSync(path.join(dir,file),saved);
  win=new BrowserWindow({width:920,height:780,show:false,webPreferences:{offscreen:true,backgroundThrottling:false,sandbox:true,nodeIntegration:false,contextIsolation:true}});
  const errors=[];win.webContents.on('console-message',(_e,level,message)=>{if(level===3)errors.push(message);});
  win.webContents.session.webRequest.onBeforeRequest((details,cb)=>cb({cancel:/^https?:/i.test(details.url)}));
  await win.loadURL('about:blank');
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Page.enable');
  await win.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source:`window.__test={draws:0,ticks:0,mutations:0,errors:[]};window.addEventListener('error',e=>window.__test.errors.push(e.message));const interval=window.setInterval;window.setInterval=(fn,ms,...args)=>interval(()=>{window.__test.ticks++;fn(...args)},ms);for(const name of ['fillRect','clearRect','drawImage','fill']){const original=CanvasRenderingContext2D.prototype[name];CanvasRenderingContext2D.prototype[name]=function(...args){window.__test.draws++;return original.apply(this,args)}};window.addEventListener('DOMContentLoaded',()=>new MutationObserver(()=>window.__test.mutations++).observe(document.body,{subtree:true,attributes:true,childList:true}));`});
  await win.loadFile(saved);
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));await wait(400);
  await win.webContents.executeJavaScript(`for(const b of document.querySelectorAll('button'))if(/start|играть|начать|старт|новая игра/i.test(b.textContent)){b.click();break;}`);
  win.webContents.sendInputEvent({type:'keyDown',keyCode:'Space'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Space'});
  const before=await win.webContents.executeJavaScript('({...window.__test})');
  for(const key of ['Right','Down','Left','Up']){win.webContents.sendInputEvent({type:'keyDown',keyCode:key});win.webContents.sendInputEvent({type:'keyUp',keyCode:key});await wait(220);}
  const after=await win.webContents.executeJavaScript('({...window.__test,canvas:document.querySelectorAll("canvas").length,text:document.body.innerText.slice(0,300)})');
  const screenshot=await win.webContents.capturePage();fs.writeFileSync(path.join(output,'Snake.png'),screenshot.toPNG());
  fs.writeFileSync(path.join(output,'browser-check.json'),JSON.stringify({before,after,errors},null,2));
  if(after.errors.length||errors.length)throw Error('Browser errors: '+JSON.stringify([...after.errors,...errors]));
  if(after.draws<=before.draws&&after.mutations<=before.mutations)throw Error('No visible updates after keyboard input');
  console.log('PASS',JSON.stringify({file:saved,status:h.task.status,calls:h.task.calls,before,after}));code=0;
 }catch(error){console.error('FAIL',error.message);}
 finally{fs.writeFileSync(path.join(output,'trace.json'),JSON.stringify(transcript,null,2));clearTimeout(timer);win?.destroy();brain.stop();if(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))fs.rmSync(dir,{recursive:true,force:true});app.exit(code);}
});
