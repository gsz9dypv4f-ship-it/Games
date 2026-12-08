/** Optional consumer helper. Run once per optional bank decode; never play the pilot.
 * Returns a seconds correction for manifest o, or null if this decoder cannot align.
 * Cue d uses its original duration. No per-track or per-play work is required. */
export interface OffsetCalibration { sampleRate:number; offsetSamples:number; templateI8Base64:string }
export function draftAudioOffset(buffer:AudioBuffer, calibration:OffsetCalibration){
 if(!calibration||!buffer?.numberOfChannels)return null;
 const sr=buffer.sampleRate,m=sr/calibration.sampleRate;
 const bytes=Uint8Array.from(atob(calibration.templateI8Base64),c=>c.charCodeAt(0));
 const original=new Int8Array(bytes.buffer);
 const template=Float32Array.from({length:Math.floor(original.length*m)},(_,i)=>{
   const p=i/m,k=Math.floor(p),mix=p-k;
   return original[k]*(1-mix)+(original[k+1]??0)*mix;
 });
 const d=buffer.getChannelData(0);
 const nominal=Math.round(calibration.offsetSamples*m);
 const from=Math.max(0,nominal-Math.round(sr*.010));
 const to=Math.min(d.length-template.length,nominal+Math.round(sr*.066));
 let power=0;
 for(const v of template)power+=v*v;
 let offset=-1,fit=0;
 for(let o=from;o<=to;o++){
  let xy=0,xx=0;
  for(let k=0;k<template.length;k++){
   const x=d[o+k];xy+=x*template[k];xx+=x*x;
  }
  const score=xx>template.length*.00035? xy/Math.sqrt(xx*power):0;
  if(score>fit){fit=score;offset=o;}
 }
 if(offset<0||fit<.94)return null;
 return {offsetSeconds:(offset-nominal)/sr,leadingSamples:offset-nominal,detectedOffsetSamples:offset,confidence:fit};
}
