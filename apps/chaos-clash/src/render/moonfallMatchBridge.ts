/** Thin renderer bridge so FxRenderer needn't cast the type before expansion registration lands. */
import type {MoonfallFx} from './moonfallFx';
import type {MoonfallCue,V3} from './moonfallTimeline';
type Source={x:number;y:number;alive?:boolean};
const looksLikeCue=(value:unknown):value is MoonfallCue=>{
 if(!value||typeof value!=='object')return false;
 const e=value as Record<string,unknown>;
 return e.type==='moonfall'&&(e.phase==='warning'||e.phase==='impact')&&(e.team===0||e.team===1)
   &&typeof e.id==='number'&&typeof e.x==='number'&&typeof e.y==='number'&&typeof e.radius==='number';
};
export interface MoonfallBridge {
 readonly tick:number;
 sourceById(id:number):Source | null | undefined;
 world(x:number,y:number,height:number):V3;
 /** Exact GPU-sampled moonlet3 socket, when available. Copied immediately at cue intake. */
 moonletTip?: (id:number)=>V3|null|undefined;
 /** For typed scan visuals only: start art-specific reefing on real warning, not attack ordinal. */
 onWarning?: (owner:number)=>void;
}
/** Returns true only for our event kind; false for generic Chaos Marks, attacks and nearby cues. */
export function routeMoonfall(fx:MoonfallFx,event:unknown,match:MoonfallBridge){
 if(!looksLikeCue(event))return false;
 const centre=match.world(event.x,event.y,.055);
 let tip:V3|null|undefined;
 if(event.phase==='warning'){
  tip=match.moonletTip?.(event.id);
  if(!tip){
   // When legacy scan artwork has no third moonlet, reserve a short fallback leap;
   // when the caster does not exist after cold resume, retain the ground marker alone.
   const source=match.sourceById(event.id);
   if(source&&source.alive!==false)tip=match.world(source.x,source.y,2.72);
  }
 }
 if(fx.onCue(event,match.tick,centre,tip)&&event.phase==='warning')match.onWarning?.(event.id);
 return true;
}
