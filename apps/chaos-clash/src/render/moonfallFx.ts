/** Optional lazy Mutiny Moon renderer. No async assets, camera shake, flashes or per-frame meshes. */
import * as THREE from 'three/webgpu';
import {MoonfallTimeline,type MoonfallCue,type V3,type MoonfallVisualSample} from './moonfallTimeline';
import {POSITIONS,NORMALS,COLORS,INDICES} from './moonfallMoonletMesh';
export type MoonfallStageOptions={reduced:()=>boolean, alternateRival:()=>boolean, friendlyTeam:()=>0|1};
const METAL=['#655167','#ffe4a3','#fff2ce'];
const fill=new THREE.Color();
function lunarBrackets(){
 const position:number[]=[],shade:number[]=[];
 const q=24;
 function piece(inner:number,outer:number,aa:number,bb:number,color:string,y:number){
  fill.set(color);
  const point=(a:number,r:number)=>{position.push(Math.cos(a)*r,y,Math.sin(a)*r);shade.push(fill.r,fill.g,fill.b);};
  for(let j=0;j<q;j++) {
   const a=aa+(bb-aa)*j/q,b=aa+(bb-aa)*(j+1)/q;
   point(a,inner);point(b,inner);point(a,outer);point(a,outer);point(b,inner);point(b,outer);
  }
 }
 for(let i=0;i<4;i++){
  const a=i*Math.PI/2;
  // Exact event radius outermost. Dark keyline stays readable over the river,
  // ivory, slate, and neon even with all team colour disabled.
  piece(.78,1,a+.10,a+1.47,METAL[0]!,0);
  piece(.835,.961,a+.13,a+1.44,METAL[1]!,.001);
  piece(.70,.87,a-.075,a+.075,METAL[2]!,.003);
 }
 return new THREE.BufferGeometry()
  .setAttribute('position',new THREE.Float32BufferAttribute(position,3))
  .setAttribute('color',new THREE.Float32BufferAttribute(shade,3));
}
function lunarRock(){
 return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(POSITIONS,3))
  .setAttribute('normal',new THREE.Float32BufferAttribute(NORMALS,3))
  .setAttribute('color',new THREE.Float32BufferAttribute(COLORS,3)).setIndex(INDICES);
}
export class MoonfallFx {
 readonly timeline:MoonfallTimeline;
 readonly brackets:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
 readonly rock:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
 private readonly matrix=new THREE.Matrix4();
 private readonly q=new THREE.Quaternion();
 private readonly turns=new THREE.Euler();
 private readonly at=new THREE.Vector3();
 private readonly size=new THREE.Vector3();
 private readonly warmScale=new THREE.Matrix4().makeScale(0,0,0);
 private readonly c=new THREE.Color();
 private readonly detached=new Set<number>();
 private disposed=false;
 private warming=false;
 private readonly write=(s:Readonly<MoonfallVisualSample>)=>{this.writeSample(s);};
 constructor(scene:THREE.Scene, private options:MoonfallStageOptions,max=12){
  const cap=Math.max(1,Math.min(16,max|0));
  this.timeline=new MoonfallTimeline(cap);
  this.brackets=new THREE.InstancedMesh(lunarBrackets(),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false,depthWrite:false}),cap);
  this.rock=new THREE.InstancedMesh(lunarRock(),new THREE.MeshStandardMaterial({vertexColors:true,metalness:.04,roughness:.64,toneMapped:true}),cap);
  this.brackets.name='Moonfall authoritative ground brackets';this.rock.name='Mutiny Moon authored detached moonlet';
  this.brackets.renderOrder=4;
  for(const a of [this.brackets,this.rock]){
   a.setMatrixAt(0,this.warmScale);a.setColorAt(0,this.c.set('#fff'));a.count=0;
   a.frustumCulled=false;a.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(a);
  }
 }
 /** Arm a zero-sized instance for the existing whole-scene compile; do
  * not begin another asynchronous compile in parallel on WebKit. */
 prepareWarm(){
  if(this.disposed)return ()=>{};
  this.warming=true;this.brackets.count=this.rock.count=1;
  return ()=>{this.warming=false;this.brackets.count=this.rock.count=0;};
 }
 async warm(fn:(node:THREE.Object3D)=>Promise<void>){
  if(this.disposed)return;
  this.warming=true;
  this.brackets.count=this.rock.count=1;
  try{await Promise.all([fn(this.brackets),fn(this.rock)]);}
  finally{this.warming=false;this.brackets.count=this.rock.count=0;}
 }
 onCue(ev:MoonfallCue,tick:number,ground:V3,source?:V3|null){return !this.disposed&&this.timeline.onCue(ev,tick,ground,source);}
 update(tick:number,alpha:number){
  if(this.disposed||this.warming)return;
  this.brackets.count=this.rock.count=0;this.detached.clear();
  this.timeline.forEachSample(tick,alpha,this.options.reduced(),this.write);
  if(this.brackets.count){this.brackets.instanceMatrix.needsUpdate=true;this.brackets.instanceColor!.needsUpdate=true;}
  if(this.rock.count)this.rock.instanceMatrix.needsUpdate=true;
 }
 private writeSample(s:Readonly<MoonfallVisualSample>){
  const elapsed=s.phase==='warning';
  const rival=s.team!==this.options.friendlyTeam(), alt=rival&&this.options.alternateRival();
  this.c.set(!elapsed?'#ffd19b':alt?'#ffd589':rival?'#ffc3c0':'#f7ffff');
  this.matrix.makeScale(s.radius,1,s.radius).setPosition(s.x,s.y,s.z);
  this.brackets.setMatrixAt(this.brackets.count,this.matrix);
  this.brackets.setColorAt(this.brackets.count++,this.c);
  if(!s.visibleRock)return;
  if(s.suppressOrbitMoonlet)this.detached.add(s.id);
  this.q.setFromEuler(this.turns.set(s.fallT*.9,s.fallT*1.8,s.fallT*.66));
  this.matrix.compose(this.at.set(s.rockX,s.rockY,s.rockZ),this.q,this.size.setScalar(1+.21*s.fallT));
  this.rock.setMatrixAt(this.rock.count++,this.matrix);
  // Same white calibrator on every rock, including instancing capacity beyond slot zero.
  this.rock.setColorAt(this.rock.count-1,this.c.set('#fff'));this.rock.instanceColor!.needsUpdate=true;
 }
 moonletDetached(owner:number){return this.detached.has(owner);}
 reset(tick=0){this.timeline.reset(tick);this.brackets.count=this.rock.count=0;this.detached.clear();}
 dispose(){if(this.disposed)return;this.reset();this.disposed=true;for(const o of [this.brackets,this.rock]){o.removeFromParent();o.geometry.dispose();o.material.dispose();o.dispose();}}
}
