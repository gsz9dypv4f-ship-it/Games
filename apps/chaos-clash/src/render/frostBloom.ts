import * as THREE from 'three/webgpu';
import { toWorldInto } from './coords';
import { prefersLessMotion } from '../accessibility';

/** The farthest crystal is decoration, not a larger Freeze Pulse hitbox. */
const BOUNDARY_UV = 102 / 128;
const CAPACITY = 3;
const LIFE = 1.05;
const WORLD_HEIGHT = 0.095;
const ATLAS_URL = `${import.meta.env.BASE_URL}vfx/frost-bloom.webp`;
let connection:Promise<THREE.Texture|null>|undefined;

function frostTexture() {
  if(connection)return connection;
  const pending=new THREE.TextureLoader().loadAsync(ATLAS_URL).then((tex)=>{
    if(tex.image.width!==256||tex.image.height!==256){tex.dispose();return null;}
    tex.colorSpace=THREE.SRGBColorSpace;
    tex.magFilter=tex.minFilter=THREE.LinearFilter;
    tex.generateMipmaps=false;
    return tex;
  }).catch(()=>null);
  connection=pending;
  void pending.then(tex=>{ if(!tex&&connection===pending)connection=undefined; });
  return pending;
}
type Slot = { mesh:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>; age:number; active:boolean };

/** One shared alpha texture, no extra particles/lights/shadows. At most three
 * depth-tested quads at once; old cast retires if the pool is completely full. */
export class FrostBloom {
  readonly ready:Promise<void>;
  private readonly geo=new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  private readonly slots:Slot[]=[];
  private disposed=false;
  private playable=false;

  constructor(scene:THREE.Scene,warm?: (mesh:THREE.Object3D)=>Promise<void>){
    this.ready=frostTexture().then(async tex=>{
      if(!tex||this.disposed)return;
      for(let i=0;i<CAPACITY;i++){
        const mat=new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false,alphaTest:.015});
        const mesh=new THREE.Mesh(this.geo,mat);
        mesh.name=`frost-bloom-perimeter-${i}`;
        mesh.renderOrder=2;
        mesh.visible=false;
        mesh.material.opacity=0;
        scene.add(mesh);
        this.slots.push({mesh,age:0,active:false});
      }
      if(warm){
        const sample=this.slots[0]!.mesh;
        sample.scale.setScalar(.001);
        sample.visible=true;
        try { await warm(sample); }catch{ /* first draw may build its pipeline */ }
        sample.visible=false;
      }
      if(!this.disposed)this.playable=true;
    });
  }

  emit(x:number,y:number,r:number):boolean{
    if(!this.playable||!(r>0&&Number.isFinite(r)))return false;
    let s=this.slots.find(entry=>!entry.active);
    if(!s)s=this.slots.reduce((a,b)=>b.age>a.age?b:a);
    toWorldInto(s.mesh.position,x,y,WORLD_HEIGHT);
    s.mesh.scale.setScalar(r / BOUNDARY_UV);
    s.mesh.visible=true;
    s.mesh.material.opacity=prefersLessMotion()?.58:.70;
    s.age=0;
    s.active=true;
    return true;
  }

  update(dt:number){
    const reduced=prefersLessMotion();
    for(const s of this.slots){
      if(!s.active)continue;
      s.age+=Math.max(0,dt);
      if(s.age>=LIFE){s.active=false;s.mesh.visible=false;continue;}
      // The radius never grows. Reduced motion only has a gentle fade.
      const phase=reduced?.67:.71+.19*Math.min(1,s.age/.14);
      s.mesh.material.opacity=phase*Math.min(1,(LIFE-s.age)/.43);
    }
  }

  dispose(){
    this.disposed=true;
    this.playable=false;
    for(const s of this.slots){s.mesh.removeFromParent();s.mesh.material.dispose();}
    this.slots.length=0;
    this.geo.dispose();
  }
}
