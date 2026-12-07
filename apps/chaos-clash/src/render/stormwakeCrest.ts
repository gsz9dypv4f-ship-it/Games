import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeScanInstances, packPose, commitPose, type Scan, type ScanInstances } from './scans';
import type { PartPose } from '../models/kit';

const MAX_STORMWAKE_CRESTS=8;

export class StormwakeCrest {
 private count=0;
 constructor(private readonly scene:THREE.Scene,private readonly si:ScanInstances,private readonly map:THREE.Texture,private readonly mask:THREE.Texture){
   si.mesh.name='evolution-stormwake-crest';
   scene.add(si.mesh);
 }
 begin(){this.count=0;}
 write(world:THREE.Matrix4,poses:Record<string,PartPose>,team:0|1,tint:THREE.Color){
   if(this.count>=MAX_STORMWAKE_CRESTS)return;
   const i=this.count++;
   this.si.mesh.setMatrixAt(i,world);
   this.si.mesh.setColorAt(i,tint);
   packPose(this.si.pose,i,poses,team,0,0,0);
 }
 end(){
   const mesh=this.si.mesh;
   const was=mesh.count;
   mesh.count=this.count;mesh.visible=this.count>0;
   if(was||this.count){
     mesh.instanceMatrix.needsUpdate=true;
     if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
     commitPose(this.si);
   }
 }
 dispose(){
   const mesh=this.si.mesh;
   this.scene.remove(mesh);mesh.geometry.dispose();
   for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])material.dispose();
   mesh.dispose();
   this.map.dispose();this.mask.dispose();
 }
}

/** The compact armor is already in stock scan space. Keep the stock procedural
 * head pivot and feed it the same pose as the body in flight, dive and death. */
export async function prepareStormwakeCrest(scene:THREE.Scene,scan:Scan,cancelled:()=>boolean){
  if(scan.rig!=='wyrm'||scan.skin||!scan.bones.head)return;
  const loaded=await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/evolution/stormwake.glb');
  const meshes:THREE.Mesh[]=[];
  loaded.scene.traverse(n=>{if((n as THREE.Mesh).isMesh)meshes.push(n as THREE.Mesh);});
  const clean=()=>{
    for(const m of meshes){
      m.geometry.dispose();
      for(const p of Array.isArray(m.material)?m.material:[m.material]){
        (p as THREE.MeshStandardMaterial).map?.dispose();p.dispose();
      }
    }
  };
  const m=meshes[0], mat=m?.material;
  if(cancelled()||meshes.length!==1||!m||!mat||Array.isArray(mat)||m.geometry.index?.count!==96*3){clean();return;}
  const geo=m.geometry, map=(mat as THREE.MeshStandardMaterial).map,uv=geo.getAttribute('uv');
  if(!map||!uv||uv.count!==geo.getAttribute('position')?.count){clean();return;}
  mat.dispose();
  map.colorSpace=THREE.SRGBColorSpace;
  const skin=new Float32Array(uv.count*2), flags=new THREE.Uint8BufferAttribute(new Uint8Array(uv.count*2),2);
  for(let i=0;i<uv.count;i++){
    skin[i*2]=5;skin[i*2+1]=1;
    flags.setXY(i,0,uv.getX(i)>.75?1:0);
  }
  geo.setAttribute('_skin',new THREE.BufferAttribute(skin,2));geo.setAttribute('_mat',flags);
  const mask=new THREE.DataTexture(new Uint8Array(4),1,1);mask.needsUpdate=true;
  const si=makeScanInstances({...scan,geometry:geo,outlineGeometry:undefined,map,teamMask:mask,pbr:undefined},MAX_STORMWAKE_CRESTS,{shadows:false,bloom:false,outline:false});
  return new StormwakeCrest(scene,si,map,mask);
}
