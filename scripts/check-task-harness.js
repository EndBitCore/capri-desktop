'use strict';
const {app}=require('electron');const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
app.setPath('userData',path.join(process.env.APPDATA,'capri-desktop'));
app.whenReady().then(async()=>{
 const brain=require('../src/main/brain');const llm=require('../src/main/llm');const pctools=require('../src/main/pctools');const config=require('../src/main/config');const {TaskHarness,TaskLedger}=require('../src/main/task-harness');const {Extensions}=require('../src/main/extensions');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-harness-smoke-'));const fixture=path.join(dir,'plan.txt');const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),180000);let exit=1;
 try {
  const model=brain.pick();const goal=`Создай файл ${fixture} с текстом CAPRI_AGENT_OK, затем прочитай его и проверь точное содержимое. Никаких других изменений.`;
  const ledger=new TaskLedger(path.join(dir,'tasks.json'),state=>console.log(state.tasks[0]?.status,state.tasks[0]?.calls,state.tasks[0]?.phase));
  const h=new TaskHarness({goal,model:model.name,provider:'capri',signal:ctl.signal,abort:()=>ctl.abort(),extensions:new Extensions(path.join(dir,'extensions')),ledger,confirm:async()=>false,choose:async()=>null,capabilities:async()=>({ok:true}),delegate:request=>require('../src/main/specialist').runSpecialist({llm,cfg:config.load(),provider:'capri',model:model.name,harness:h,signal:ctl.signal,...request}),runTool:async(name,args)=>{
   if(!['create_file','read_file'].includes(name)||path.resolve(String(args.path||''))!==fixture)return {ok:false,error:'Smoke test: only the exact supplied fixture may be created/read.'};
   return pctools.run(name,args,{confirm:async()=>false});
  }});
  const tools=h.configure(pctools.TOOLS);
  const text=process.argv.includes('--specialist')?await (async()=>{const report=await h.run('delegate_task',{group:'files',task:goal});const finish=await h.run('finish_task',{success:report.ok,summary:report.summary||report.error,verifiedBy:report.verifiedBy||[]});if(!finish.ok)throw Error(finish.error);return report.summary;})():await llm.chat('capri',config.load(),{model:model.name,messages:[{role:'system',content:'You are Capri. Respond in Russian.\n'+h.prompt()},{role:'user',content:goal}],tools,runTool:(n,a)=>h.run(n,a),onRound:()=>h.round(),finish:r=>h.finish(r),stateNote:()=>h.stateNote(),singleTask:true,requireFinish:'actions',maxSteps:14,maxTokens:1200,toolResultLimit:2500},()=>{},ctl.signal);
  const answer=h.complete(text);fs.writeFileSync(path.join(os.tmpdir(),'capri-task-harness-smoke.json'),JSON.stringify(h.task,null,2));
  if(h.task?.status!=='completed'||fs.readFileSync(fixture,'utf8').trim()!=='CAPRI_AGENT_OK')throw Error(answer);
  console.log('PASS',answer);exit=0;
 }catch(error){console.error('FAIL',error.message);}
 finally{clearTimeout(timer);brain.stop();if(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))fs.rmSync(dir,{recursive:true,force:true});app.exit(exit);}
});
