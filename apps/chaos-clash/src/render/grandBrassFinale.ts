import * as THREE from 'three/webgpu';

export const FINALE_MAX_CASTERS = 4;
export type BrassPalette = 'blue' | 'red' | 'amber';
export type BrassBell = 0 | 1 | 2; // authored order L, R, C
export interface FinaleCue {
  type: 'finale'; phase: 'charge' | 'wave' | 'interrupt';
  id: number; team: 0 | 1; x: number; y: number;
  /** Normalized simulation direction, not destination coordinates. */
  tx: number; ty: number; beat: number; reach: number; width: number;
  troopReach?: number; troopWidth?: number;
}
type Slot = { id: number; team: 0 | 1; began: number; last: number; phase: 0 | 1 | 2; beat: number;
  x: number; y: number; tx: number; ty: number; reach: number; width: number; troopReach: number; troopWidth: number };
const visibleFor = (phase: number) => phase === 0 ? 1.20 : phase === 1 ? .32 : 0;
const newSlot = (): Slot => ({id:-1,team:0,began:0,last:0,phase:2,beat:-1,x:0,y:0,tx:0,ty:1,reach:0,width:0,troopReach:0,troopWidth:0});
const svgNs='http://www.w3.org/2000/svg';
const ink=(team:BrassPalette)=>team==='blue'?'#abdbff':team==='amber'?'#ffc68a':'#ffb0bc';
type Ribbon={root:SVGGElement; sparks:SVGPathElement; lines:Array<{outline:SVGPathElement; color:SVGPathElement}>};
function valid(e: object): e is FinaleCue {
  const q = e as Partial<FinaleCue>;
  return q.type==='finale' && (q.phase==='charge'||q.phase==='wave'||q.phase==='interrupt') &&
    Number.isInteger(q.id) && q.id!>0 && (q.team===0||q.team===1) &&
    Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.tx) && Number.isFinite(q.ty) &&
    Math.abs(q.tx!*q.tx!+q.ty!*q.ty!-1)<.006 &&
    Number.isFinite(q.reach) && q.reach!>0 && q.reach!<16 && Number.isFinite(q.width) && q.width!>0 && q.width!<5 &&
    (q.phase!=='wave'||(Number.isInteger(q.beat)&&q.beat!>=0&&q.beat!<=2)) &&
    (q.troopReach===undefined||(Number.isFinite(q.troopReach)&&q.troopReach>=q.reach!&&q.troopReach<16)) &&
    (q.troopWidth===undefined||(Number.isFinite(q.troopWidth)&&q.troopWidth>=q.width!&&q.troopWidth<5));
}

export interface FinaleRenderHooks {
  /** Must additionally check that the card is registered in this match/host. */
  enabled: () => boolean;
  /** Renderer viewer palette only. Does not change targeting. */
  palette: (team: 0 | 1) => BrassPalette;
  reducedMotion: () => boolean;
  /** Same toWorld convention as the stock battle renderer. */
  toWorld: (out: THREE.Vector3, x: number, y: number, height: number) => THREE.Vector3;
}

/**
 * A pooled overlay projected from the exact arena coordinates of an accepted
 * cast. This keeps the note strokes visible on the bloom-free low/Medium path
 * without compiling a renderer pipeline in the middle of an attack.
 */
export class GrandBrassFinaleFx {
  private readonly slots = Array.from({length:FINALE_MAX_CASTERS},newSlot);
  private readonly layer=document.createElementNS(svgNs,'svg');
  private readonly ribbons:Ribbon[]=[];
  private readonly origin = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private lastEventTick = -1;
  private lastTime = -Infinity;
  private frameTime = -Infinity;
  private disposed = false;
  private w=0;
  private h=0;

  constructor(parent:HTMLElement, private readonly hooks: FinaleRenderHooks) {
    this.layer.classList.add('cc-finale-layer');
    this.layer.setAttribute('aria-hidden','true');
    this.layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;display:none;z-index:3';
    parent.prepend(this.layer);
    for(let k=0;k<FINALE_MAX_CASTERS;k++){
      const root=document.createElementNS(svgNs,'g');
      root.style.display='none';
      this.layer.append(root);
      const lines=[];
      for(let i=0;i<3;i++){
        const outline=document.createElementNS(svgNs,'path'),color=document.createElementNS(svgNs,'path');
        for(const path of [outline,color]){
          path.setAttribute('fill','none');
          path.setAttribute('stroke-linecap','round');
          path.setAttribute('stroke-linejoin','round');
          root.append(path);
        }
        outline.setAttribute('stroke','#2d2037');
        lines.push({outline,color});
      }
      const sparks=document.createElementNS(svgNs,'path');
      sparks.setAttribute('fill','#fff2ab');
      sparks.setAttribute('stroke','#8b4a21');
      sparks.setAttribute('stroke-width','1.5');
      sparks.setAttribute('stroke-linejoin','round');
      root.append(sparks);
      this.ribbons.push({root,sparks,lines});
    }
  }

  consume(events: readonly object[], tick: number, seconds: number) {
    if(this.disposed || !this.hooks.enabled() || !Number.isInteger(tick)||tick<0||!Number.isFinite(seconds)||seconds<0)return;
    if(tick<this.lastEventTick||seconds+1e-6<this.lastTime)this.reset();
    if(tick===this.lastEventTick)return;
    this.lastEventTick=tick;this.lastTime=seconds;
    for(const e of events){
      if(!valid(e))continue;
      let k: Slot | undefined;
      for(const slot of this.slots)if(slot.id===e.id){k=slot;break;}
      if(e.phase==='charge'){
        if(!k)for(const slot of this.slots)if(slot.id<0||seconds-slot.began>3.05){k=slot;break;}
        if(!k)continue; // budget pressure drops a cue, never fabricates one
        k.id=e.id;k.team=e.team;k.began=seconds;k.phase=0;k.beat=-1;
      } else {
        // A renderer joining mid-cast without its accepted charge does not infer state.
        if(!k||k.team!==e.team||k.phase===2)continue;
        if(e.phase==='interrupt'){k.phase=2;continue;}
        if(e.beat<=k.beat)continue; // duplicate, or stale/out-of-order wave
        k.beat=e.beat;k.phase=1;
      }
      k.last=seconds;k.x=e.x;k.y=e.y;k.tx=e.tx;k.ty=e.ty;k.reach=e.reach;k.width=e.width;
      k.troopReach=e.troopReach??e.reach;k.troopWidth=e.troopWidth??e.width;
    }
  }

  draw(seconds:number,camera:THREE.Camera,width:number,height:number){
    if(this.disposed)return;
    if(!this.hooks.enabled()||!Number.isFinite(seconds)){this.reset();return;}
    if(seconds+1e-6<this.frameTime)this.reset();
    this.frameTime=seconds;
    if(width<=0||height<=0)return;
    if(width!==this.w||height!==this.h){
      this.w=width;this.h=height;this.layer.setAttribute('viewBox',`0 0 ${width} ${height}`);
    }
    const quiet=this.hooks.reducedMotion();
    let active=0;
    for(let k=0;k<this.slots.length;k++){
      const s=this.slots[k]!,r=this.ribbons[k]!,age=Math.max(0,seconds-s.last);
      if(s.id<0||age>=visibleFor(s.phase)||seconds-s.began>3.05){
        r.root.style.display='none';
        if(s.id>=0&&seconds-s.began>3.05)s.id=-1;
        continue;
      }
      this.hooks.toWorld(this.origin,s.x,s.y,.045);
      const charge=s.phase===0;
      const progress=charge||quiet?1:Math.min(1,.80+.20*age/.24);
      const bands=charge||quiet?1:s.beat+1;
      const tint=charge?ink(this.hooks.palette(s.team)):s.beat===0?'#c2f5ff':s.beat===1?'#fff3c4':'#ffce58';
      let flare='';
      let visible=0;
      for(let band=0;band<r.lines.length;band++){
        const line=r.lines[band]!;
        if(band>=bands){
          line.color.style.display=line.outline.style.display='none';
          continue;
        }
        const front=Math.max(.35,s.reach*progress-band*.40);
        const half=s.width*Math.max(.48,progress-band*.10);
        // The aim stays on the accepted footprint; released sound travels at
        // bell height so the bands are not swallowed by the models' shoulders.
        const h=charge?.10:quiet?.48:1.85+.89*s.beat-.43*band;
        this.project(this.a,s,front-.25,-half,h,camera);
        this.project(this.b,s,front+.20,0,h+(charge?.30:.83),camera);
        this.project(this.c,s,front-.25,half,h,camera);
        if([this.a,this.b,this.c].some(v=>v.z<-1||v.z>1)){
          line.color.style.display=line.outline.style.display='none';continue;
        }
        const at=(v:THREE.Vector3)=>`${((v.x+1)*width*.5).toFixed(1)} ${((1-v.y)*height*.5).toFixed(1)}`;
        const path=`M ${at(this.a)} Q ${at(this.b)} ${at(this.c)}`;
        if(band===0&&!charge&&!quiet&&s.beat===2){
          const diamond=(v:THREE.Vector3,dx:number,dy:number,size:number)=>{
            const x=Math.round((v.x+1)*width*.5+dx),y=Math.round((1-v.y)*height*.5+dy);
            return `M ${x} ${y-size} l ${size*.65} ${size} l ${-size*.65} ${size} l ${-size*.65} ${-size} Z`;
          };
          flare=diamond(this.b,0,-5-age*35,6)+diamond(this.a,9+age*22,-6,4)+diamond(this.c,-9-age*22,-6,4);
        }
        const weight=charge?2.8:quiet?3.7:s.beat===2?Math.max(2.2,6.2-band*.95):Math.max(2.4,4.3-band*.72);
        line.outline.setAttribute('stroke-width',String(weight+2.5));
        line.color.setAttribute('stroke-width',String(weight));
        line.color.setAttribute('stroke',band===0?tint:band===1?'#fff5d4':tint);
        for(const el of [line.outline,line.color]){
          el.setAttribute('d',path);el.style.display='';
          if(charge)el.setAttribute('stroke-dasharray','8 8');
          else el.removeAttribute('stroke-dasharray');
        }
        visible++;
      }
      if(flare)r.sparks.setAttribute('d',flare);
      r.sparks.style.display=flare?'':'none';
      r.root.style.display=visible?'':'none';
      r.root.style.opacity=String(charge?.90:Math.max(.40,1-age/.70));
      if(visible)active++;
    }
    this.layer.style.display=active?'':'none';
  }

  private project(out:THREE.Vector3,s:Slot,front:number,lateral:number,h:number,camera:THREE.Camera){
    return out.set(
      this.origin.x+s.tx*front-s.ty*lateral,
      h,
      this.origin.z-s.ty*front-s.tx*lateral,
    ).project(camera);
  }
  /** Call on any seek/rewind/replay context swap before processing the new tick. */
  reset(){
    for(const s of this.slots)s.id=-1;
    this.lastTime=-Infinity;this.frameTime=-Infinity;this.lastEventTick=-1;
    this.layer.style.display='none';
    for(const r of this.ribbons)r.root.style.display='none';
  }
  dispose(){
    if(this.disposed)return;
    this.reset();this.disposed=true;this.layer.remove();
  }
}
