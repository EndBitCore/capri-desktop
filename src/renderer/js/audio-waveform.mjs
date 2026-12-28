export function rms(samples){let sum=0;for(const sample of samples)sum+=sample*sample;return Math.sqrt(sum/Math.max(1,samples.length));}
let processor;
export async function loadScratchProcessor() {
  const response = await fetch(new URL('./scratch.wasm', import.meta.url));
  const {instance} = await WebAssembly.instantiate(await response.arrayBuffer());
  const {memory, samples, scratch, spectrum} = instance.exports;
  processor = {motion:instance.exports, scratch, spectrum, memory, data:new Float32Array(memory.buffer, samples(), 8192)};
}

export function platterVelocity(current,target,seconds,grip){
  return processor?.motion.platter_velocity?.(current,target,seconds,grip)
    ?? target+(current-target)*Math.exp(-grip*seconds);
}
export function platterRate(velocity,motor){
  return processor?.motion.platter_rate?.(velocity,motor) ?? Math.max(-4,Math.min(4,velocity/motor));
}

export function spectrumLevels(samples) {
  if (!processor || samples.length > processor.data.length) return null;
  processor.data.set(samples);
  const address = processor.spectrum(samples.length);
  return new Float32Array(processor.memory.buffer, address, 72);
}

export class TempoAnalyser {
 resetTempo(){
  this.bpm=0;
  this.envelope=[];
  this.lastBin=null;
  this.nextEstimate=400;
  this.candidate=0;
 }
 sampleTempo(){
  if(!processor||!this.vinyl||this.manual)return;
  if(!this.envelope)this.resetTempo();
  const rate=this.context.sampleRate;
  const end=Math.floor(this.context.currentTime*100);
  const buffer=this.tempoSamples??=new Float32Array(this.vinyl.fftSize);
  this.vinyl.getFloatTimeDomainData(buffer);
  const first=Math.max(this.lastBin??end-1,end-Math.floor(buffer.length*100/rate));
  for(let bin=first;bin<end;bin++){
    const start=buffer.length-Math.round((end-bin)*rate/100);
    const stop=buffer.length-Math.round((end-bin-1)*rate/100);
    let energy=0;
    for(let i=start;i<stop;i++)energy+=buffer[i]*buffer[i];
    this.envelope.push(Math.sqrt(energy/(stop-start)));
  }
  this.lastBin=end;
  if(this.envelope.length<this.nextEstimate)return;
  if(this.envelope.length>1200)this.envelope.splice(0,this.envelope.length-1200);
  processor.data.set(this.envelope);
  const bpm=processor.motion.tempo(this.envelope.length);
  if(bpm && Math.abs(bpm-this.candidate)<4)this.bpm=Math.round(bpm);
  this.candidate=bpm;
  this.nextEstimate=this.envelope.length+100;
 }
}

export class AudioWaveform extends TempoAnalyser {
 constructor(canvas,{onStatus=()=>{},drawSamples=null}={}){super();this.canvas=canvas;this.onStatus=onStatus;this.renderSamples=drawSamples;this.frames=0;this.level=0;this.generation=0;this.draw(new Float32Array(256));}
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
  // Read layout only on size changes, independently of the 30 Hz audio loop.
  if(this.renderSamples && typeof ResizeObserver !== 'undefined'){
    this.observer=new ResizeObserver(([entry])=>{
      if(ticket===this.generation)this.box=entry.contentRect;
    });
    this.observer.observe(this.canvas);
  }
  const samples=new Float32Array(this.analyser.fftSize);
  const tick=()=>{
    if(ticket!==this.generation)return;
    if(!this.paused){
      this.analyser.getFloatTimeDomainData(samples);
      this.level=rms(samples);
      this.sampleTempo();
      this.draw(samples);
      this.frames++;
    }
    this.timer=setTimeout(tick,this.paused?250:1000/30);
  };
  tick();
 }
 draw(samples){
  const box=this.box??this.canvas.getBoundingClientRect(),dpr=devicePixelRatio||1,width=Math.max(1,box.width),height=Math.max(1,box.height);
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
 // One turn at 33 1/3 RPM takes 1.8 seconds. Keep a continuous playhead
 // while the hand changes direction, even when the underlying tab is seeking.
 captureGroove(){
  this.resetScratch();
  if(!this.vinyl||!this.context)return;
  const samples=new Float32Array(this.vinyl.fftSize);
  this.vinyl.getFloatTimeDomainData(samples);
  if(rms(samples)>.0001){
    this.lastAudio=samples;
    this.lastAudioAt=this.context.currentTime;
  }
 }
 spin(rate,volume){
  if(!Number.isFinite(rate)||Math.abs(rate)<.04||volume<=0)return;
  const ctx=this.context||(this.needleContext??=new AudioContext());
  if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
  if(!this.needle){
    const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const data=buffer.getChannelData(0);
    let last=0;
    for(let i=0;i<data.length;i++){
      const hiss=(Math.random()*2-1)*.003;
      last=last*.86+hiss*.14;
      data[i]=last;
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;
    source.loop=true;
    gain.gain.value=0;
    source.connect(gain);gain.connect(ctx.destination);
    source.start();
    this.needle={source,gain};
  }
  const speed=Math.min(1.35,Math.abs(rate)),now=ctx.currentTime;
  const {source,gain}=this.needle;
  source.playbackRate.setTargetAtTime(Math.max(.3,speed),now,.012);
  gain.gain.setTargetAtTime(volume*Math.min(1,speed*3.5)*(.35+speed*.16),now,.006);
  clearTimeout(this.spinTimer);
  this.spinTimer=setTimeout(()=>this.endSpin(),85);
  if(this.vinyl)this.scratch(rate,volume,speed);
 }
 endSpin(){
  clearTimeout(this.spinTimer);
  if(this.needle){
    const {source,gain}=this.needle;
    const now=gain.context.currentTime;
    gain.gain.setTargetAtTime(0,now,.009);
    source.stop(now+.05);
    this.needle=null;
  }
  this.stopGroove();
  this.nextGrain=0;
  this.previousRate=0;
  this.cursor=0;
 }
 stopGroove(){
  if(!this.groove)return;
  const {node,gain}=this.groove;
  const now=gain.context.currentTime;
  gain.gain.setTargetAtTime(0,now,.004);
  node.stop(now+.025);
  this.groove=null;
 }
 scratch(delta,volume,turnSpeed){
  if(volume<=0||Math.abs(delta)<.04)return;
  if (!this.vinyl || !this.context) return;
  const ctx = this.context;
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  const now=ctx.currentTime;
  if (turnSpeed) turnSpeed = Math.min(1.35,turnSpeed);
  const direction = Math.sign(delta);
  if(turnSpeed && this.groove){
    const groove=this.groove;
    const length=groove.node.buffer.duration;
    const travel=(now-groove.at)*this.previousRate;
    this.cursor=((this.cursor+travel)%length+length)%length;
    if(direction===this.direction){
      groove.at=now;
      this.previousRate=direction*turnSpeed;
      groove.node.playbackRate.setTargetAtTime(turnSpeed,now,.009);
      groove.gain.gain.setTargetAtTime(volume*.28*Math.min(1,turnSpeed*2),now,.025);
      return;
    }
    this.stopGroove();
  }
  if (now < this.nextGrain && direction === this.direction) return;
  const elapsed = Math.max(.012, Math.min(.055, now - (this.lastGrain ?? now - .025)));
  this.direction = direction;
  this.lastGrain = now;
  this.nextGrain = now + .022;
  const buffer = ctx.createBuffer(1,this.vinyl.fftSize,ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  if(turnSpeed && this.lastAudio) samples.set(this.lastAudio);
  else this.vinyl.getFloatTimeDomainData(samples);
  if (rms(samples) > .0001) {
    this.lastAudio ??= new Float32Array(samples.length);
    this.lastAudio.set(samples);
    this.lastAudioAt = now;
  } else if (this.lastAudio && now - this.lastAudioAt < .35) {
    samples.set(this.lastAudio);
  } else return;
  // Keep the hand sound mellow: fast, saturated grains were perceived as a
  // high pitched screech during seeks.
  const speed = turnSpeed ?? Math.min(1.35, .3 + Math.abs(delta) / elapsed / 650);
  const drive = .82 + speed * .08;
  if (processor && samples.length === processor.data.length) {
    processor.data.set(samples);
    processor.scratch(delta < 0, drive);
    samples.set(processor.data);
  } else {
    if (delta < 0) samples.reverse();
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i] * drive;
      samples[i] = x / (1 + Math.abs(x));
    }
  }
  const node=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  filter.type='lowpass';filter.frequency.setValueAtTime(1700,now);filter.Q.value=.45;
  node.buffer=buffer;node.playbackRate.value=speed;
  gain.gain.setValueAtTime(0,now);
  gain.gain.linearRampToValueAtTime((turnSpeed ? .3 : .18)*volume*Math.min(1,speed*2),now+.018);
  node.connect(filter);filter.connect(gain);gain.connect(ctx.destination);
  let offset = 0;
  if(turnSpeed){
    node.loop=true;
    const length=buffer.duration;
    this.cursor??=0;
    this.groove={node,gain,at:now};
    this.previousRate=direction*speed;
    offset=direction<0?(length-this.cursor)%length:this.cursor;
  }
  node.start(now,offset);
  if(!turnSpeed){
    gain.gain.linearRampToValueAtTime(0,now+.075);
    node.stop(now+.076);
  }
 }
 resetScratch(){
   this.endSpin();
   this.lastAudio=null;
   this.lastGrain=undefined;
 }
 stop(){
  this.observer?.disconnect();
  this.observer=this.box=null;
  this.resetTempo();this.resetScratch();this.needleContext?.close().catch(()=>{});this.needleContext=null;this.vinyl=null;this.nextGrain=0;this.level=0;++this.generation;clearTimeout(this.timer);this.stream?.getTracks().forEach(track=>track.stop());this.source?.disconnect();this.context?.close().catch(()=>{});this.stream=null;this.context=null;this.draw(new Float32Array(256));this.canvas.dataset.audioState='stopped';
 }
}
