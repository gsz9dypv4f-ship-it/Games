import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sampleSkinAttachment } from './skinAttachment';
import { type ArmorSpec } from './evolutionArmorSpecs';

const CAP=8;
type Asset={geometry:THREE.BufferGeometry[]; maps:[THREE.Texture,THREE.Texture,THREE.Texture]};

/** Complete, shape-validated rig-bound assets, lazy-loaded at match start only. */
export async function prepareEvolutionArmor(spec:ArmorSpec):Promise<Asset|null> {
 const url=import.meta.env.BASE_URL+'models/evolution/'+spec.name;
 const g:Array<THREE.BufferGeometry|undefined>=Array.from({length:spec.parts.length});
 const textures:THREE.Texture[]=[];
 const mats=new Set<THREE.Material>(), maps=new Set<THREE.Texture>();
 let invalid=false;
 try{
  const gltf=await new GLTFLoader().loadAsync(url+'.glb');
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(x=>{
   if(!(x as THREE.Mesh).isMesh)return;
   const e=x as THREE.Mesh;
   for(const m of Array.isArray(e.material)?e.material:[e.material]){
    mats.add(m);
    const map=(m as THREE.MeshStandardMaterial).map;if(map)maps.add(map);
   }
   const i=spec.parts.findIndex(([bone])=>bone===e.userData.runtime_binding);
   if(i<0||g[i]||Array.isArray(e.material)||e.geometry.index?.count!==spec.parts[i]![1]*3){
    invalid=true;e.geometry.dispose();return;
   }
   g[i]=e.geometry.applyMatrix4(e.matrixWorld);
  });
  if(invalid||g.some(part=>!part))throw new Error('invalid evolution armor');
  const loader=new THREE.TextureLoader();
  const results=await Promise.allSettled(['blue','red','amber'].map(x=>loader.loadAsync(url+'-'+x+'.png')));
  for(const t of results)if(t.status==='fulfilled')textures.push(t.value);
  if(textures.length!==3)throw new Error('incomplete team palette');
  for(const t of textures){
   const src=t.image as HTMLImageElement;
   if(src.width!==48||src.height!==48)throw new Error('invalid palette size');
   t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.generateMipmaps=false;t.minFilter=t.magFilter=THREE.NearestFilter;
  }
  return {geometry:g as THREE.BufferGeometry[],maps:textures as Asset['maps']};
 }catch{
  for(const part of g)part?.dispose();
  for(const t of textures)t.dispose();
  return null;
 }finally{
  for(const m of mats)m.dispose();
  for(const m of maps)m.dispose();
 }
}

export function disposeEvolutionArmorAsset(asset:Asset){
 for(const g of asset.geometry)g.dispose();
 for(const t of asset.maps)t.dispose();
}

/** One draw per rigid part and active team; no extra rig, shadow, or post-processing. */
export class BoundEvolutionArmor {
 private readonly counts:[number,number]=[0,0];
 private readonly aligned:THREE.Matrix4[];
 private readonly work=new THREE.Matrix4();
 private readonly mesh:THREE.InstancedMesh[][];
 private readonly materials:THREE.MeshStandardMaterial[];
 constructor(private readonly scene:THREE.Scene,private readonly asset:Asset,spec:ArmorSpec){
  this.aligned=spec.parts.map(()=>new THREE.Matrix4());
  const white=new THREE.Color(1,1,1);
  this.materials=asset.maps.slice(0,2).map(map=>new THREE.MeshStandardMaterial({map,roughness:.48,metalness:.12,side:THREE.FrontSide}));
  this.mesh=([0,1] as const).map(team=>asset.geometry.map((g,i)=>{
   const m=new THREE.InstancedMesh(g,this.materials[team],CAP);
   m.count=0;m.visible=false;m.frustumCulled=false;
   m.name=spec.meshPrefix+'-'+team+'-'+spec.parts[i]![0];
   m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.setColorAt(CAP-1,white);m.instanceColor?.setUsage(THREE.DynamicDrawUsage);
   scene.add(m);
   return m;
  }));
 }
 begin(){this.counts[0]=this.counts[1]=0;}
 write(root:THREE.Matrix4,team:0|1,data:Float32Array,bones:number,bindings:readonly number[],row:number,prev:number,w:number,tint:THREE.Color){
  if(this.counts[0]+this.counts[1]>=CAP||bindings.length!==this.aligned.length)return;
  for(let i=0;i<bindings.length;i++){
   if(!sampleSkinAttachment(this.aligned[i]!,data,bones,bindings[i]!,row,prev,w))return;
  }
  const i=this.counts[team]++;
  for(let part=0;part<this.aligned.length;part++){
   const mesh=this.mesh[team]![part]!;
   mesh.setMatrixAt(i,this.work.multiplyMatrices(root,this.aligned[part]!));
   mesh.setColorAt(i,tint);
  }
 }
 end(amber=false){
  this.materials[1].map=this.asset.maps[amber?2:1];
  for(const team of [0,1] as const)for(const m of this.mesh[team]!){
   m.count=this.counts[team];m.visible=m.count>0;
   if(m.count){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
  }
 }
 dispose(){
  for(const list of this.mesh)for(const m of list){this.scene.remove(m);m.dispose();}
  for(const m of this.materials)m.dispose();
  disposeEvolutionArmorAsset(this.asset);
 }
}
