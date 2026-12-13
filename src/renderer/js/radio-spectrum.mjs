// Segmented RADIOPORT bars driven by the captured tab audio, without demo sound.
export function createRadioSpectrum(state){
 const levels=new Float32Array(36),peaks=new Float32Array(36);
 return ({ctx,width,height,samples})=>{
  const slot=width/36,step=Math.max(1,Math.floor(samples.length/36));
  for(let i=0;i<36;i++){
   let sum=0;for(let j=0;j<step;j++)sum+=(samples[i*step+j]||0)**2;
   const target=Math.min(1,Math.sqrt(sum/step)*4);
   levels[i]+=(target-levels[i])*.35;peaks[i]=Math.max(levels[i],peaks[i]-.012);
   const segments=Math.floor(levels[i]*(height-4)/4.5);
   for(let j=0;j<segments;j++){ctx.fillStyle=j>=segments-2&&levels[i]>.62?'#F8EEF3':state.palette[i<18?0:1];ctx.fillRect(i*slot+1.5,height-4-(j+1)*4.5+1.5,Math.max(1,slot-3),3);}
   ctx.fillStyle=state.palette[1];ctx.fillRect(i*slot+1.5,Math.max(2,height-6-peaks[i]*(height-10)),Math.max(1,slot-3),2);
  }
 };
}
