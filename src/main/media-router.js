'use strict';

// Windows advertises transport controls per session. Keep the chosen session
// stable while paused, and never route a seek to a different application.
function mediaRouter(browser,windows){
 let volumeApp,level=null,volumeRead=null,lastVolumeRead=0,volumeVersion=0;
 const volumeWrites = new Set();
 function refreshVolume(){
   const app=active.app;
   if(volumeApp!==app){volumeApp=app;level=null;lastVolumeRead=0;volumeVersion++;}
   if(!windows.volume||volumeWrites.size||volumeRead||Date.now()-lastVolumeRead<1000)return;
   const version=volumeVersion;
   lastVolumeRead=Date.now();
   volumeRead=windows.volume({app}).then(result=>{
     if(version===volumeVersion)level=result?result.level/100:null;
   }).catch(()=>{}).finally(()=>{volumeRead=null;});
 }
 let speedSession=null;
 async function restoreSpeed(){
   const session=speedSession;
   speedSession=null;
   if(!session)return;
   clearTimeout(session.timer);
   await session.pending.catch(()=>{});
   await windows.control(session.track,'rate',session.base).catch(()=>{});
 }
 async function spinUp(track,rate){
   await restoreSpeed();
   if(!track.canRate||!Number.isFinite(rate)||Math.abs(rate-1)<.02)return;
   const session={track,base:track.playbackRate||1,start:Date.now()};
   speedSession=session;
   async function tick(){
     if(speedSession!==session)return;
     const delta=(rate-1)*Math.exp(-1.65*(Date.now()-session.start)/1000);
     if(Math.abs(delta)<.03||active?.mediaId!==track.mediaId)return restoreSpeed();
     session.pending=windows.control(track,'rate',session.base*(1+delta));
     try{await session.pending;}catch{if(speedSession===session)await restoreSpeed();return;}
     if(speedSession===session)session.timer=setTimeout(tick,120);
   }
   await tick();
 }
 let serial=0,missingSince=0;
 const choices=()=>last.map(m=>({key:m.key,title:m.title,playing:!!m.playing,app:m.external?m.app:'Capri'}));
 let active=null,preferred='',last=[],reading=null;
 function state(){
   if(reading)return reading;
   reading=read().finally(()=>reading=null);
   return reading;
 }
 async function read(){
     const localRead=browser.state().catch(()=>null);
     const external=await windows.sessions({artwork:false}).catch(()=>[]);
     // Don't hold Windows playback updates behind a navigating background tab.
     let timeout;
     const local=active?.external
       ? await Promise.race([localRead,new Promise(resolve=>{timeout=setTimeout(()=>resolve(last.find(row=>!row.external)),80);})])
       : await localRead;
     clearTimeout(timeout);
     const rows=local?.hasMedia||local?.playing?[{...local,key:'capri'}]:[];
     const used=new Set();
     const unique=external.filter(m=>{
       const own=/^(?:capri(?:\.desktop)?|electron)(?:\.exe)?$/i.test(m.app);
       return !(own&&local?.hasMedia&&m.title.trim()===local.title?.trim());
     });
     // Keep the session key across track changes. Match exact titles first
     // when multiple windows belong to the same application.
     const previous=last.filter(m=>m.external);
     if(active?.external&&!previous.some(row=>row.key===active.key))previous.unshift(active);
     const matches=unique.map(m=>previous.find(old=>old.mediaId===m.mediaId&&!used.has(old.key)&&used.add(old.key)));
     unique.forEach((m,index)=>{
       const old=matches[index]||previous.find(row=>row.app===m.app&&!used.has(row.key));
       const key=old?.key||'windows-'+(++serial);
       used.add(key);
       rows.push({...m,key});
     });
     last=rows;
     const retained=last.find(m=>m.key===(preferred||active?.key));
     const playing=last.find(row=>row.playing);
     if(!retained&&active&&(preferred||!playing)){
       if(!missingSince)missingSince=Date.now();
       if(preferred||Date.now()-missingSince<8000){
         return {...active,playing:false,advancing:false,canSeek:false,canPlay:false,canVolume:false,next:false,previous:false,
           selected:preferred,sources:choices()};
       }
     }
     missingSince=0;
     active=(preferred||retained?.playing?retained:playing)||retained||last[0]||null;
     if(!active)return {hasMedia:false,sources:[]};
     if(active.external){
       refreshVolume();
       active={...active,artwork:windows.coverFor?.(active)??active.artwork,volume:level??0,canVolume:level!==null};
     }
     return {...active,selected:preferred,sources:choices()};

 }
 async function playing(){
   const [local,external]=await Promise.all([
     browser.state().catch(()=>null),
     windows.sessions({artwork:false}).catch(()=>[])
   ]);
   return Boolean(local?.playing||external.some(row=>row.playing));
 }
 return {state,playing,sourceFrame:()=>!active||active.external?null:browser.sourceFrame(),
   restore:()=>{if(!active?.external)browser.restore();},
   async control(action,value,target){
     if(speedSession&&['source','pause','stop','next','previous','toggle'].includes(action))await restoreSpeed();
     if(action==='source'){
       const match=last.find(m=>m.key===value);
       if(!match&&value)throw Error('Источник уже закрыт');
       preferred=value;
       active=match||last.find(m=>m.playing)||last[0]||null;
       missingSince=0;
       return;
     }
     if(missingSince||!active||target&&(active.sourceId!==target.sourceId||(target.key&&active.key!==target.key)||(action!=='volume'&&active.mediaId!==target.mediaId))){
       if(action==='volume')throw Error('Источник звука изменился');
       return;
     }
     if(action==='disc-boost'&&(active.external||!active.canBoostRate))return;
     if(active.external){
       if(['queue','repeat','shuffle'].includes(action))throw Error('Источник не предоставляет управление очередью');
       if(action==='volume'){
         if(!Number.isFinite(value))throw Error('Некорректная громкость');
         const app = active.app;
         if (volumeApp !== app) {
           volumeApp = app;
           level = null;
         }
         const version = ++volumeVersion;
         volumeWrites.add(version);
         try {
           const result = await windows.volume({app,level:Math.round(Math.max(0,Math.min(1,value))*100)});
           if (!result) throw Error('Микшер Windows недоступен');
           if (version === volumeVersion) level = result.level / 100;
         } finally {
           volumeWrites.delete(version);
           lastVolumeRead = Date.now();
         }
         return;
       }
       if(action==='seek'&&!active.canSeek)return;
       const track=active;
       await windows.control(track,action,value);
       if(action==='play'&&Number.isFinite(value))await spinUp(track,value);

       return;
     }
     if(active)return browser.control(action,value,active.sourceId);
   }};
}
module.exports={mediaRouter};
