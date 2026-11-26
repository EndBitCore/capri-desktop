// Smooth small differences between browser snapshots without running time backwards.
// A real seek or track change is applied immediately.
export class PlaybackClock {
 constructor(){this.key=null;this.base=0;this.at=0;this.rate=0;this.correction=0;this.settle=1;this.duration=0;this.lastSample=null;this.changedAt=0;this.lastPacket=-Infinity;this.seekUntil=0;}
 position(now=performance.now()){const elapsed=Math.max(0,(now-this.at)/1000),value=this.base+elapsed*this.rate+this.correction*Math.min(1,elapsed/this.settle);return Math.max(0,Math.min(this.duration||Infinity,value));}
 seek(value,now=performance.now()){this.base=value;this.at=now;this.correction=0;this.seekUntil=now+1800;}
 accept(state,now=performance.now(),wall=Date.now()){
  const key=[state.sourceId||state.source||'',state.mediaId||state.title||''].join('|'),changed=this.key!==key;
  if(!changed&&Number.isFinite(state.sampledAt)&&state.sampledAt<this.lastPacket)return;
  if(changed){this.key=key;this.lastSample=null;this.lastPacket=-Infinity;this.seekUntil=0;this.duration=0;}
  if(Number.isFinite(state.duration)&&state.duration>0)this.duration=state.duration;
  const sample=Number.isFinite(state.position)?state.position:null,running=Boolean(state.playing&&state.advancing!==false&&sample!==null),rate=running?(Number(state.playbackRate)||1):0;
  if(sample===null){this.base=changed?0:this.position(now);this.at=now;this.rate=0;this.correction=0;return;}
  // Ignore late snapshots taken before the user's in-flight seek reached the page.
  if(!changed&&now<this.seekUntil&&Math.abs(sample-this.position(now))>1.2)return;
  const current=this.position(now),age=Number.isFinite(state.sampledAt)?Math.max(0,Math.min(1,(wall-state.sampledAt)/1000)):0,target=sample+age*rate;
  if(changed||this.lastSample===null||Math.abs(sample-this.lastSample)>=.005)this.changedAt=now;
  const stalled=!changed&&state.playing&&(!running||now-this.changedAt>=1600);
  this.lastPacket=state.sampledAt??this.lastPacket;this.lastSample=sample;
  if(changed||state.seeking||Math.abs(target-current)>2.5&&!stalled||!state.playing){this.base=target;this.at=now;this.correction=0;}
  else {this.base=current;this.at=now;this.correction=stalled?0:target-current;this.settle=Math.max(.4,Math.abs(this.correction)/Math.max(.05,Math.abs(rate)*.2));}
  this.rate=stalled?0:rate;
 }
}
