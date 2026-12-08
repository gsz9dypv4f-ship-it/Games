import * as T from 'three/webgpu';

type Team=0|1;
type Cue={type:'magma-mail';phase:'route'|'impact';team:Team;x:number;y:number;tx:number;ty:number;radius:number;impactTick?:number};
type Seal={type:'magma-seal';team:Team;x:number;y:number;ty:number;halfWidth:number;endTick:number};
type Cast={q:Cue|null;s:Seal|null;start:number;end:number;impact:number};
export const CAP=768;
const MAX=4, TAU=Math.PI*2;
const fresh=():Cast=>({q:null,s:null,start:0,end:0,impact:-1});
const ink=new T.Color('#402435'), paper=new T.Color('#fff1b7'), coal=new T.Color('#782f27'), ember=new T.Color('#ffad43');
const tones={blue:new T.Color('#77dcff'),red:new T.Color('#ff7da5'),amber:new T.Color('#ffd466')};
export type MagmaHooks={enabled:()=>boolean;reduced:()=>boolean;palette:(side:Team)=>keyof typeof tones;
 world:(out:T.Vector3,x:number,y:number,h:number)=>T.Vector3};
/** Call consume once after each authoritative sim step; draw uses fractional tick. This visual never computes hits. */
export class MagmaMailFx {
 private pool=Array.from({length:MAX},fresh);private last=-1;
 private p=new Float32Array(CAP*3);private c=new Float32Array(CAP*3);private n=0;private v=new T.Vector3();
 private geo=new T.BufferGeometry();
 private mat=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide,depthWrite:false});
 private mesh=new T.Mesh(this.geo,this.mat);
 constructor(private scene:T.Scene,private h:MagmaHooks){
  this.geo.setAttribute('position',new T.BufferAttribute(this.p,3).setUsage(T.DynamicDrawUsage));
  this.geo.setAttribute('color',new T.BufferAttribute(this.c,3).setUsage(T.DynamicDrawUsage));
  this.mesh.name='magma-mail-single-batch';this.mesh.frustumCulled=false;this.mesh.visible=false;
  scene.add(this.mesh);
 }
 reset(){for(const a of this.pool){a.q=null;a.s=null;}this.last=-1;this.n=0;this.geo.setDrawRange(0,0);this.mesh.visible=false;}
 dispose(){this.reset();this.scene.remove(this.mesh);this.geo.dispose();this.mat.dispose();}
 consume(events:readonly object[],tick:number){
  if(!this.h.enabled()){this.reset();return;}
  if(!Number.isSafeInteger(tick)||tick<0)return;
  if(tick<this.last)this.reset();if(tick===this.last)return;this.last=tick;
  for(const event of events){
   const e=event as Cue|Seal;
   if((e.type!=='magma-mail'&&e.type!=='magma-seal')||(e.team!==0&&e.team!==1)||!Number.isFinite(e.x)||!Number.isFinite(e.y)||!Number.isFinite(e.ty))continue;
   if(e.type==='magma-seal'){
    if(!Number.isSafeInteger(e.endTick)||e.endTick<tick||e.endTick>tick+32||!Number.isFinite(e.halfWidth)||e.halfWidth<=0||e.halfWidth>1)continue;
    const a=this.pool.find(v=>v.q?.team===e.team&&v.q.tx===e.x&&v.q.ty===e.ty&&v.impact===tick);
    if(a){a.s=e;a.end=Math.max(a.end,e.endTick);}
    continue;
   }
   if(!Number.isFinite(e.tx)||!Number.isFinite(e.radius)||e.radius<=0||e.radius>8)continue;
   if(e.phase==='route'){
    if(!Number.isSafeInteger(e.impactTick)||e.impactTick!<tick||e.impactTick!>tick+100)continue;
    const a=this.pool.find(v=>!v.q||v.end<tick);
    if(a){a.q=e;a.start=tick;a.end=e.impactTick!+1;a.impact=-1;a.s=null;}
   }else if(e.phase==='impact'){
    const a=this.pool.find(v=>v.q?.team===e.team&&v.q.x===e.x&&v.q.y===e.y&&v.q.tx===e.tx&&v.q.ty===e.ty&&v.impact<0&&Math.abs((v.q.impactTick??-999)-tick)<=1)
      ??this.pool.find(v=>!v.q||v.end<tick);
    if(a){a.q=e;a.start=tick;a.end=tick+17;a.impact=tick;a.s=null;}
   }
  }
 }
 private vertex(x:number,y:number,h:number,c:T.Color){this.h.world(this.v,x,y,h);
  this.v.toArray(this.p,3*this.n);c.toArray(this.c,3*this.n++);
 }
 private tri(a:number,b:number,d:number,e:number,f:number,g:number,h:number,c:T.Color){
  if(this.n+3>CAP)return;this.vertex(a,b,h,c);this.vertex(d,e,h,c);this.vertex(f,g,h,c);
 }
 private quad(x:number,y:number,X:number,Y:number,u:number,v:number,h:number,c:T.Color){
  this.tri(x-u,y-v,x+u,y+v,X+u,Y+v,h,c);this.tri(x-u,y-v,X+u,Y+v,X-u,Y-v,h,c);
 }
 private rim(x:number,y:number,r:number,w:number,c:T.Color,count=16,gap=.09){
  for(let i=0;i<count;i++){
   const a=TAU*i/count+gap,b=TAU*(i+1)/count-gap,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);
   this.tri(x+ca*r,y+sa*r,x+cb*r,y+sb*r,x+ca*(r-w),y+sa*(r-w),.055,c);
   this.tri(x+cb*r,y+sb*r,x+cb*(r-w),y+sb*(r-w),x+ca*(r-w),y+sa*(r-w),.055,c);
  }
 }
 draw(t:number){
  this.n=0;
  if(this.h.enabled()&&Number.isFinite(t))for(const a of this.pool){
   const q=a.q;if(!q||t<a.start||t>a.end)continue;
   const c=tones[this.h.palette(q.team)],reduced=this.h.reduced(),x=q.tx,y=q.ty;
   if(a.impact<0){
    const end=q.impactTick!;if(t>end)continue;
    this.rim(x,y,q.radius,.37,ink,12,.06);this.rim(x,y,q.radius-.06,.22,c,12,.10);
    const dx=x-q.x,dy=y-q.y,L=Math.hypot(dx,dy);
    if(L>.05){const u=-dy/L,v=dx/L;
     for(let i=0;i<4;i++){const f=(i+.06)/4,g=(i+.43)/4;this.quad(q.x+dx*f,q.y+dy*f,q.x+dx*g,q.y+dy*g,u*.112,v*.112,.04,c);}
    }
    if(!reduced){
     const k=Math.min(1,Math.max(0,(t-a.start)/Math.max(1,end-a.start)));
     const px=q.x+dx*k,py=q.y+dy*k,alt=.16+.62*Math.sin(k*Math.PI);
     this.tri(px-.49,py,px+.49,py,px,py-.66,alt,ink);this.tri(px-.30,py,px+.30,py,px,py-.38,alt,paper);
     this.tri(px-.49,py,px+.49,py,px,py+.66,alt,ink);this.tri(px-.30,py,px+.30,py,px,py+.38,alt,ember);
    }
   }else{
    const dt=t-a.impact;
    // Broken embers + cracks, not an opaque AOE overlay. Residue is cosmetic; only seal geometry denotes a persistent live strip.
    this.rim(x,y,q.radius,dt<4?.47:.22,dt<4&&!reduced?ember:coal,12,.14);
    if(a.s&&t<=a.s.endTick)this.quad(a.s.x,a.s.y,a.s.x,a.s.ty,a.s.halfWidth,0,.045,coal);
    for(let i=0;i<6;i++){
     const theta=i*TAU/6+.3,dx=Math.cos(theta),dy=Math.sin(theta),r=q.radius*(.30+.035*(i%3));
     this.tri(x+dx*r-dy*.08,y+dy*r+dx*.08,x+dx*r+dy*.09,y+dy*r-dx*.09,x+dx*(r+.52),y+dy*(r+.52),.06,dt<7?ember:coal);
     if(!reduced&&dt<5){const d=q.radius*(.54+dt*.072);
      this.tri(x+dx*d-dy*.24,y+dy*d+dx*.24,x+dx*d+dy*.24,y+dy*d-dx*.24,x+dx*(d+.57),y+dy*(d+.57),.13+.20*(1-dt/5),paper);}
    }
   }
  }
  this.geo.setDrawRange(0,this.n);this.mesh.visible=this.n>0;
  if(this.n){this.geo.getAttribute('position').needsUpdate=true;this.geo.getAttribute('color').needsUpdate=true;}
  return this.n;
 }
}
