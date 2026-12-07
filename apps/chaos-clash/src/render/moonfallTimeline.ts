/** Presentation only. Consume copied sim events; never alter field rules or entity state. */
type Phase='warning'|'impact';
export interface MoonfallCue { readonly type:'moonfall'; readonly phase:Phase; readonly id:number; readonly team:0|1; readonly x:number; readonly y:number; readonly radius:number }
export interface V3 { x:number; y:number; z:number }
type Slot=MoonfallCue & { live:boolean; tick:number; ground:V3; release:V3; hasRelease:boolean };
export const MOONFALL_WARNING_TICKS=15;  // existing CardsStage sim constant, not a damage or protocol parameter
const RETENTION=3, HOLD=6, WINDUP=4;
const finiteV=(v:V3|null | undefined):v is V3=>!!v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const init=():Slot=>({type:'moonfall',phase:'warning',id:0,team:0,x:0,y:0,radius:1,live:false,tick:0,ground:{x:0,y:0,z:0},release:{x:0,y:0,z:0},hasRelease:false});
const same=(a:MoonfallCue,b:MoonfallCue)=>a.team===b.team&&a.id===b.id&&a.x===b.x&&a.y===b.y&&a.radius===b.radius;
export interface MoonfallVisualSample { id:number; team:0|1; phase:Phase; radius:number; x:number; y:number; z:number; visibleRock:boolean; suppressOrbitMoonlet:boolean; rockX:number;rockY:number;rockZ:number;fallT:number }
export class MoonfallTimeline {
 private readonly slots:Slot[];
 private clock=0;
 private readonly sample:MoonfallVisualSample={id:0,team:0,phase:'warning',radius:1,x:0,y:0,z:0,visibleRock:false,suppressOrbitMoonlet:false,rockX:0,rockY:0,rockZ:0,fallT:0};
 constructor(max=12) { this.slots=Array.from({length:Math.max(1,Math.min(16,max|0))},init); }
 reset(tick=0){ for (const s of this.slots)s.live=false;this.clock=tick; }
 private sync(tick:number){
  if(tick<this.clock)this.reset(tick);else this.clock=tick;
  for(const s of this.slots)if(s.live&&tick-s.tick>(s.phase==='warning'?MOONFALL_WARNING_TICKS+RETENTION:HOLD))s.live=false;
 }
 onCue(e:MoonfallCue,tick:number,ground:V3,release?:V3|null):boolean {
  if(!Number.isInteger(tick)||tick<0||!Number.isInteger(e.id)||e.id<0||!Number.isFinite(e.x)||!Number.isFinite(e.y)||!Number.isFinite(e.radius)||e.radius<=0||e.radius>10||!finiteV(ground))return false;
  this.sync(tick);
  const existing=this.slots.find(s=>s.live&&same(s,e));
  if(existing&&(existing.phase===e.phase||e.phase==='warning'))return false;
  // Never end an existing warning early merely to admit another cosmetic cue. A cold
  // impact may overwrite the oldest settled residual only; ordinary max decks stay far below capacity.
  let dst=existing??this.slots.find(s=>!s.live);
  if(!dst&&e.phase==='impact'){
   for (const s of this.slots)if(s.phase==='impact'&&(!dst||s.tick<dst.tick))dst=s;
  }
  if(!dst)return false;
  Object.assign(dst,e);dst.live=true;dst.tick=tick;
  dst.ground.x=ground.x;dst.ground.y=ground.y;dst.ground.z=ground.z;
  dst.hasRelease=e.phase==='warning'&&finiteV(release);
  if(dst.hasRelease&&release){dst.release.x=release.x;dst.release.y=release.y;dst.release.z=release.z;}
  return true;
 }
 forEachSample(tick:number,alpha:number,reduced:boolean,fn:(sample:Readonly<MoonfallVisualSample>)=>void) {
  this.sync(tick);
  const t=tick+Math.max(0,Math.min(1,Number.isFinite(alpha)?alpha:0));
  const a=this.sample;
  for(const s of this.slots)if(s.live){
   a.id=s.id;a.team=s.team;a.phase=s.phase;a.radius=s.radius;
   a.x=s.ground.x;a.y=s.ground.y;a.z=s.ground.z;
   const age=t-s.tick,casting=s.phase==='warning';
   a.visibleRock=casting&&s.hasRelease&&!reduced&&age>=WINDUP&&age<=MOONFALL_WARNING_TICKS;
   a.suppressOrbitMoonlet=a.visibleRock;
   const p=Math.max(0,Math.min(1,(age-WINDUP)/(MOONFALL_WARNING_TICKS-WINDUP)));
   a.fallT=p;
   const h=a.y+.27, lerp=(start:number,end:number)=>start+(end-start)*p;
   a.rockX=lerp(s.release.x,a.x);a.rockZ=lerp(s.release.z,a.z);
   a.rockY=s.release.y+(h-s.release.y)*p*p+Math.sin(Math.PI*p)*.31;
   fn(a);
  }
 }
}
