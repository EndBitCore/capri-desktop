'use strict';
function readMediaState(){
 const elements=[...document.querySelectorAll('audio,video')],media=elements.find(e=>e.classList?.contains('html5-main-video')&&!e.ended)||elements.find(e=>!e.paused&&!e.ended)||elements.find(e=>e.currentSrc)||elements[0];
 const queue=[...document.querySelectorAll('ytd-playlist-panel-video-renderer')].slice(0,100).map((row,index)=>({id:String(index),title:(row.querySelector?.('#video-title')?.textContent||'').trim().slice(0,200),artist:(row.querySelector?.('#byline')?.textContent||'').trim().slice(0,100),selected:Boolean(row.hasAttribute?.('selected'))})).filter(item=>item.title);
 const session=navigator.mediaSession,metadata=session?.metadata,hook=window.__capriMedia;
 const art=metadata?.artwork?.slice().sort((a,b)=>Math.abs((parseInt(a.sizes)||320)-96)-Math.abs((parseInt(b.sizes)||320)-96)).find(a=>/^https?:\/\//i.test(a.src))?.src||media?.poster||'';
 const timeline=hook?.position?.(),position=Number.isFinite(media?.currentTime)?media.currentTime:timeline?.position??null,duration=Number.isFinite(media?.duration)?media.duration:timeline?.duration||0;
 return {queue,repeat:media?media.loop:undefined,shuffle:queue.length>1?Boolean(media?.__capriShuffle):undefined,title:String(metadata?.title||document.title||'Браузер Capri').slice(0,300),artist:String(metadata?.artist||'').slice(0,200),album:String(metadata?.album||'').slice(0,200),artwork:art,mediaId:String((media?.currentSrc||'')+'|'+(metadata?.title||document.title||'')),sampledAt:Date.now(),playing:media?!media.paused&&!media.ended:session?.playbackState==='playing',advancing:media?!media.seeking&&(media.readyState===undefined||media.readyState>=3):Boolean(timeline&&session?.playbackState==='playing'),seeking:Boolean(media?.seeking),hasMedia:Boolean(media||metadata),position,duration,playbackRate:Number(media?.playbackRate||timeline?.playbackRate)||1,volume:media?media.volume:1,muted:media?media.muted:false,previous:Boolean(hook?.has('previoustrack')),next:Boolean(hook?.has('nexttrack')),canBoostRate:Boolean(media),canSeek:Boolean(duration>0&&(media||hook?.has('seekto'))),canPlay:Boolean(media||hook?.has('play')||hook?.has('pause'))};
}
async function controlMedia(action,value){
 const elements=[...document.querySelectorAll('audio,video')],media=elements.find(e=>e.classList?.contains('html5-main-video')&&!e.ended)||elements.find(e=>!e.paused&&!e.ended)||elements.find(e=>e.currentSrc)||elements[0],hook=window.__capriMedia;
 if(action==='disc-boost'){
   if(!media||media.paused||media.ended||!Number.isFinite(value)||value<=1)return;
   media.__capriDiscBoost?.();
   const base=media.playbackRate, source=media.currentSrc, started=performance.now();
   if(!Number.isFinite(base)||base<=0)return;
   if(base>=4)return;
   const boost=Math.min(value,2)-1;
   let applied=base,timer;
   function restore(){
     clearInterval(timer);
     for(const event of ['pause','ended','emptied'])media.removeEventListener(event,restore);
     delete media.__capriDiscBoost;
     if(media.playbackRate===applied)media.playbackRate=base;
   }
   function update(){
     const progress=Math.min(1,(performance.now()-started)/1400);
     if(progress===1||media.paused||media.ended||media.currentSrc!==source||media.playbackRate!==applied){
       restore();
       return;
     }
     applied=Math.min(4,base*(1+boost*(1-progress)**2));
     media.playbackRate=applied;
   }
   media.__capriDiscBoost=restore;
   for(const event of ['pause','ended','emptied'])media.addEventListener(event,restore);
   timer=setInterval(update,50);
   update();
   return;
 }
 if(action==='repeat'){
   if(!media)throw Error('Повтор недоступен');
   media.loop=!media.loop;
   return;
 }
 if(action==='shuffle'){
   if(!media||document.querySelectorAll('ytd-playlist-panel-video-renderer').length<2)throw Error('Перемешивание недоступно');
   if(media.__capriShuffle){
     media.removeEventListener('ended',media.__capriShuffle,true);
     delete media.__capriShuffle;
   }else{
     media.__capriShuffle=event=>{
       const links=[...document.querySelectorAll('ytd-playlist-panel-video-renderer:not([selected]) a[href]')];
       if(!links.length)return;
       event.stopImmediatePropagation();
       links[Math.floor(Math.random()*links.length)].click();
     };
     media.addEventListener('ended',media.__capriShuffle,true);
   }
   return;
 }
 if(action==='queue'){
   const rows=[...document.querySelectorAll('ytd-playlist-panel-video-renderer')];
   if(!Number.isInteger(Number(value))||!rows[Number(value)])throw Error('Очередь изменилась');
   const link=rows[Number(value)].querySelector('a');
   if(!link)throw Error('Трек недоступен');
   link.click();return;
 }
 const invoke=async(name,args={})=>{if(!hook?.has(name))return false;await hook.invoke(name,args);return true;};
 if(action==='previous'||action==='next'){if(!await invoke(action==='previous'?'previoustrack':'nexttrack'))throw Error('Сайт не предоставляет переключение треков.');return;}
 if(action==='volume'){
   if(!elements.length)throw Error('Регулятор громкости недоступен на этой странице.');
   const level=Math.max(0,Math.min(1,Number(value)));
   let gain=window.__capriTabVolume;
   if(!gain){
     gain=window.__capriTabVolume={level};
     const apply=({target})=>{
       if(!target?.matches?.('audio,video'))return;
       if(Math.abs(target.volume-gain.level)>.001)target.volume=gain.level;
     };
     document.addEventListener('play',apply,true);
     document.addEventListener('volumechange',apply,true);
   }
   gain.level=level;
   for(const element of elements){element.volume=level;element.muted=false;}
   return;
 }
 if(action==='seek'){const duration=Number.isFinite(media?.duration)?media.duration:hook?.position?.()?.duration;if(!duration)throw Error('Перемотка недоступна.');const seekTime=Math.max(0,Math.min(duration,Number(value)));if(media&&Number.isFinite(media.duration)&&media.duration>0){media.currentTime=seekTime;return;}if(!await invoke('seekto',{seekTime}))throw Error('Перемотка недоступна.');return;}
 if(action==='stop'){
   if(await invoke('stop'))return;
   if(!await invoke('pause'))media?.pause();
   if(Number.isFinite(media?.duration)&&media.duration>0)media.currentTime=0;
   return;
 }
 const pause=action==='pause'||action==='toggle'&&(media?!media.paused:navigator.mediaSession?.playbackState==='playing');
 if(await invoke(pause?'pause':'play'))return;
 if(!media)throw Error('Не найден плеер на странице.');if(pause)media.pause();else await media.play();
}
const stateScript='('+readMediaState.toString()+')()';
const commandScript=(action,value)=>'('+controlMedia.toString()+')('+JSON.stringify(action)+','+JSON.stringify(value??null)+')';
module.exports={readMediaState,controlMedia,stateScript,commandScript};
