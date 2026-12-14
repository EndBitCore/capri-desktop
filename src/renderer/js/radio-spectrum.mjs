import {spectrumLevels} from './audio-waveform.mjs';
// Segmented RADIOPORT bars driven by the captured tab audio, without demo sound.
export function createRadioSpectrum(state){
 const levels=new Float32Array(36),peaks=new Float32Array(36);
 let gradientKey,gradient;
 return ({ctx,width,height,samples})=>{
  if(state.vinyl&&ctx.createLinearGradient){
   const key=width+':'+state.palette.join(':');
   if(key!==gradientKey){
    gradient=ctx.createLinearGradient(0,0,width,0);
    gradient.addColorStop(0,state.palette[0]);
    gradient.addColorStop(1,state.palette[1]);
    gradientKey=key;
   }
  }else {gradient=null;gradientKey=null;}
  const slot=width/36,step=Math.max(1,Math.floor(samples.length/36));
  const bars=spectrumLevels(samples);
  if(bars){
    levels.set(bars.subarray(0,36));
    peaks.set(bars.subarray(36));
  }
  for(let i=0;i<36;i++){
   if(!bars){
   let sum=0;for(let j=0;j<step;j++)sum+=(samples[i*step+j]||0)**2;
   const target=Math.min(1,Math.sqrt(sum/step)*4);
   levels[i]+=(target-levels[i])*.35;peaks[i]=Math.max(levels[i],peaks[i]-.012);
   }
   const segments=Math.floor(levels[i]*(height-4)/4.5);
   for(let j=0;j<segments;j++){ctx.fillStyle=gradient||state.palette[i<18?0:1];ctx.fillRect(i*slot+1.5,height-4-(j+1)*4.5+1.5,Math.max(1,slot-3),3);}
   ctx.fillStyle=gradient||state.palette[1];ctx.fillRect(i*slot+1.5,Math.max(2,height-6-peaks[i]*(height-10)),Math.max(1,slot-3),2);
  }
 };
}
