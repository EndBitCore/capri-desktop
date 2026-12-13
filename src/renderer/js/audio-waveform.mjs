export function rms(samples){let sum=0;for(const sample of samples)sum+=sample*sample;return Math.sqrt(sum/Math.max(1,samples.length));}
export class AudioWaveform {
 constructor(canvas,{onStatus=()=>{},drawSamples=null}={}){this.canvas=canvas;this.onStatus=onStatus;this.renderSamples=drawSamples;this.frames=0;this.level=0;this.generation=0;this.draw(new Float32Array(256));}
 async start(){
  if(this.stream)return;const ticket=++this.generation;
  try{const stream=await navigator.mediaDevices.getDisplayMedia({video:{width:1,height:1,frameRate:1},audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});if(ticket!==this.generation){stream.getTracks().forEach(track=>track.stop());return;}await this.attach(stream,ticket);}catch(error){if(ticket===this.generation){this.stop();this.canvas.dataset.audioState='unavailable';this.canvas.dataset.audioError=error.message;this.onStatus('Анализ звука недоступен');}}
 }
 async attach(stream,ticket=++this.generation){
  if(!stream.getAudioTracks().length){stream.getTracks().forEach(t=>t.stop());throw Error('Нет звукового потока.');}
  stream.getVideoTracks().forEach(track=>track.stop());this.stream=stream;
  const context=new AudioContext(),source=context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())),analyser=context.createAnalyser();analyser.fftSize=512;source.connect(analyser);
  if(this.renderSamples){
   this.vinyl=context.createAnalyser();
   this.vinyl.fftSize=8192;
   source.connect(this.vinyl);
  }this.context=context;this.source=source;this.analyser=analyser;await context.resume();
  if(ticket!==this.generation){stream.getTracks().forEach(track=>track.stop());source.disconnect();context.close().catch(()=>{});return;}this.canvas.dataset.audioState='live';this.onStatus('Анализ звука активен');
  const samples=new Float32Array(this.analyser.fftSize);
  const tick=()=>{
    if(ticket!==this.generation)return;
    if(!this.paused){
      this.analyser.getFloatTimeDomainData(samples);
      this.level=rms(samples);
      this.draw(samples);
      this.frames++;
    }
    this.timer=setTimeout(tick,this.paused?250:1000/30);
  };
  tick();
 }
 draw(samples){
  const box=this.canvas.getBoundingClientRect(),dpr=devicePixelRatio||1,width=Math.max(1,box.width),height=Math.max(1,box.height);
  if(this.canvas.width!==Math.round(width*dpr)||this.canvas.height!==Math.round(height*dpr)){this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);}
  const ctx=this.canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  if(this.renderSamples){this.renderSamples({ctx,width,height,samples});return;}
  if(document.documentElement.dataset.theme==='capri'){
   ctx.fillStyle='#07050B';ctx.fillRect(0,0,width,height);
   ctx.fillStyle='rgba(245,22,87,0.34)';ctx.fillRect(0,height/2-.5,width,1);
   const bars=Math.max(16,Math.min(48,Math.floor(width/6))),step=Math.max(1,Math.floor(samples.length/bars)),slot=width/bars,bw=Math.max(2,slot-2);
   for(let i=0;i<bars;i++){
    const v=Math.min(1,Math.abs(samples[i*step]||0)*2.8);
    const bh=Math.max(3,v*height*.88);
    ctx.fillStyle=i%2===0?'#26FF7A':'#F51657';
    ctx.fillRect(i*slot+1,(height-bh)/2,bw,bh);
   }
   return;
  }
  ctx.strokeStyle='#5d223c';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,height/2);ctx.lineTo(width,height/2);ctx.stroke();
  ctx.strokeStyle='#ed5a8f';ctx.lineWidth=1;ctx.beginPath();for(let i=0;i<samples.length;i++){const x=i/(samples.length-1)*width,y=height/2-Math.max(-1,Math.min(1,samples[i]*2.4))*height*.47;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();
 }
 // Play a short grain of the actual tab audio in the direction of the hand.
 scratch(delta,volume){
  if(volume<=0||Math.abs(delta)<.3)return;
  // GSMTC exposes playback commands, not PCM. Use a short filtered vinyl
  // sound when no tab samples are available, without opening the microphone.
  const ctx=this.context||(this.effectContext??=new AudioContext());
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  const now=ctx.currentTime;
  if(now<this.nextGrain)return;
  this.nextGrain=now+.026;
  const buffer=ctx.createBuffer(1,this.vinyl?.fftSize||8192,ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  this.vinyl?.getFloatTimeDomainData(samples);
  if(!this.vinyl||rms(samples)<.0001){
    let noise=0,phase=0;
    for(let i=0;i<samples.length;i++){
      noise=.79*noise+.21*(Math.random()*2-1);
      phase+=2*Math.PI*(230+900*(i/samples.length))/ctx.sampleRate;
      samples[i]=.33*noise+.13*Math.sin(phase)+.05*Math.sin(phase*2.7);
    }
  }
  if(delta<0)samples.reverse();
  const node=ctx.createBufferSource(),gain=ctx.createGain();
  node.buffer=buffer;node.playbackRate.value=Math.min(2.4,.48+Math.abs(delta)*.09);
  gain.gain.setValueAtTime(0,now);
  gain.gain.linearRampToValueAtTime(.42*volume,now+.006);
  gain.gain.linearRampToValueAtTime(0,now+.06);
  node.connect(gain);gain.connect(ctx.destination);
  node.start(now);node.stop(now+.061);
 }
 stop(){this.effectContext?.close().catch(()=>{});this.effectContext=null;this.vinyl=null;this.nextGrain=0;this.level=0;++this.generation;clearTimeout(this.timer);this.stream?.getTracks().forEach(track=>track.stop());this.source?.disconnect();this.context?.close().catch(()=>{});this.stream=null;this.context=null;this.draw(new Float32Array(256));this.canvas.dataset.audioState='stopped';}
}
