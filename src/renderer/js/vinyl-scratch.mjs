export function createVinylScratch(){
 let context,filter,gain,source,timer;
 let volume=0;
 function stop(){
   clearTimeout(timer);
   if(context&&gain)gain.gain.setTargetAtTime(0,context.currentTime,.025);
 }
 function play(delta,level=1){
   if(!volume||Math.abs(delta)<.1)return;
   if(!context){
     context=new AudioContext();
     const buffer=context.createBuffer(1,context.sampleRate,context.sampleRate);
     const data=buffer.getChannelData(0);
     let warm=0;
     for(let i=0;i<data.length;i++){
       warm=warm*.96+(Math.random()*2-1)*.04;
       data[i]=warm;
     }
     source=context.createBufferSource();
     source.buffer=buffer;source.loop=true;
     filter=context.createBiquadFilter();filter.type='bandpass';filter.Q.value=1.6;
     const low=context.createBiquadFilter();low.type='lowpass';low.frequency.value=1250;
     gain=context.createGain();gain.gain.value=0;
     source.connect(filter);filter.connect(low);low.connect(gain);gain.connect(context.destination);
     source.start();
   }
   if(context.state==='suspended')void context.resume().catch(()=>{});
   const speed=Math.min(1,Math.abs(delta)/28);
   filter.frequency.setTargetAtTime(280+speed*480,context.currentTime,.025);
   gain.gain.setTargetAtTime(volume*level*(.14+speed*.36),context.currentTime,.02);
   clearTimeout(timer);timer=setTimeout(stop,70);
 }
 return {play,stop,configure(settings){volume=settings.muted?0:Math.max(0,Math.min(1,settings.volume??.7));if(!volume)stop();},dispose(){stop();source?.stop();void context?.close();}};
}
