export function rms(samples){let sum=0;for(const sample of samples)sum+=sample*sample;return Math.sqrt(sum/Math.max(1,samples.length));}
export class AudioWaveform {
 constructor(canvas,{onStatus=()=>{}}={}){this.canvas=canvas;this.onStatus=onStatus;this.frames=0;this.level=0;this.generation=0;this.draw(new Float32Array(256));}
 async start(){
  if(this.stream)return;const ticket=++this.generation;
  try{const stream=await navigator.mediaDevices.getDisplayMedia({video:{width:1,height:1,frameRate:1},audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});if(ticket!==this.generation){stream.getTracks().forEach(track=>track.stop());return;}await this.attach(stream,ticket);}catch(error){if(ticket===this.generation){this.stop();this.canvas.dataset.audioState='unavailable';this.canvas.dataset.audioError=error.message;this.onStatus('Анализ звука недоступен');}}
 }
 async attach(stream,ticket=++this.generation){
  if(!stream.getAudioTracks().length){stream.getTracks().forEach(t=>t.stop());throw Error('Нет звукового потока.');}
  stream.getVideoTracks().forEach(track=>track.stop());this.stream=stream;
  const context=new AudioContext(),source=context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())),analyser=context.createAnalyser();analyser.fftSize=512;source.connect(analyser);this.context=context;this.source=source;this.analyser=analyser;await context.resume();
  if(ticket!==this.generation){stream.getTracks().forEach(track=>track.stop());source.disconnect();context.close().catch(()=>{});return;}this.canvas.dataset.audioState='live';this.onStatus('Анализ звука: 60 FPS');
  const samples=new Float32Array(this.analyser.fftSize);let last=-Infinity;
  const tick=now=>{if(ticket!==this.generation)return;if(now-last>=1000/60-.8){last=now;this.analyser.getFloatTimeDomainData(samples);this.level=rms(samples);this.draw(samples);this.frames++;}this.raf=requestAnimationFrame(tick);};
  this.raf=requestAnimationFrame(tick);
 }
 draw(samples){
  const box=this.canvas.getBoundingClientRect(),dpr=devicePixelRatio||1,width=Math.max(1,box.width),height=Math.max(1,box.height);
  if(this.canvas.width!==Math.round(width*dpr)||this.canvas.height!==Math.round(height*dpr)){this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);}
  const ctx=this.canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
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
 stop(){this.level=0;++this.generation;cancelAnimationFrame(this.raf);this.stream?.getTracks().forEach(track=>track.stop());this.source?.disconnect();this.context?.close().catch(()=>{});this.stream=null;this.context=null;this.draw(new Float32Array(256));this.canvas.dataset.audioState='stopped';}
}
