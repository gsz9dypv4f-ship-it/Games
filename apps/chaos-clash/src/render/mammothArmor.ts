import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sampleSkinAttachment } from './skinAttachment';
const CAP=8;
const PARTS=['head','hull'] as const;
type Bone=typeof PARTS[number];
export type ArmorBindings=Record<Bone,number>;
type Asset={geometry:Record<Bone,THREE.BufferGeometry>;maps:[THREE.Texture,THREE.Texture,THREE.Texture]};
export async function prepareMammothArmor(url=((import.meta.env.BASE_URL??'/').replace(/\/?$/,'/'))+'models/evolution/permafrost-stampede'):Promise<Asset|null> {
 const g:Partial<Asset['geometry']>={};const textures:THREE.Texture[]=[];const attrs=new Set<THREE.Material>();const maps=new Set<THREE.Texture>();
 let invalid=false;
 try{
  const gltf=await new GLTFLoader().loadAsync(url+'.glb');
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(x=>{
   if(!(x as THREE.Mesh).isMesh)return;
   const e=x as THREE.Mesh;
   for(const m of Array.isArray(e.material)?e.material:[e.material]) {
    attrs.add(m);const map=(m as THREE.MeshStandardMaterial).map;if(map)maps.add(map);
   }
   const k=e.userData.runtime_binding as Bone;
   const limit=k==='head'?216:k==='hull'?616:0;
   if(!limit||g[k]||Array.isArray(e.material)||!e.geometry.index||e.geometry.index.count!==limit*3){invalid=true;e.geometry.dispose();return;}
   g[k]=e.geometry.applyMatrix4(e.matrixWorld);
  });
  if(invalid||!g.head||!g.hull)throw new Error('invalid ornament parts');
  const l=new THREE.TextureLoader();
  const settled=await Promise.allSettled(['blue','red','amber'].map(x=>l.loadAsync(url+'-'+x+'.png')));
  for(const q of settled)if(q.status==='fulfilled')textures.push(q.value);
  if(textures.length!==3)throw new Error('incomplete team palette');
  for(const q of textures){
   const src=q.image as HTMLImageElement; if(src.width!==48||src.height!==48)throw new Error('invalid atlas size');
   q.colorSpace=THREE.SRGBColorSpace;q.flipY=false;q.generateMipmaps=false;q.minFilter=q.magFilter=THREE.NearestFilter;
  }
  return {geometry:{head:g.head,hull:g.hull},maps:textures as Asset['maps']};
 }catch{
  for(const k of PARTS)g[k]?.dispose();
  for(const t of textures)t.dispose();
  return null;
 }finally{
  for(const a of attrs)a.dispose();
  for(const m of maps)m.dispose();
 }
}
/** Abort a requested asset after its match ended. */
export function disposeMammothAsset(a:Asset){
 for(const k of PARTS)a.geometry[k].dispose();
 for(const t of a.maps)t.dispose();
}
/** Owner must construct lazily for eligible equipped matches and pass the exact
 * stock rootScanM. No extra inverses, decomposition, shaders, shadows, or scan mutation. */
export class MammothArmor {
 private readonly counts:[number,number]=[0,0];
 private readonly hm=new THREE.Matrix4();
 private readonly bm=new THREE.Matrix4();
 private readonly work=new THREE.Matrix4();
 private readonly white = new THREE.Color(1,1,1);
 private readonly mesh=new Map<string,THREE.InstancedMesh>();
 private readonly materials:THREE.MeshStandardMaterial[];
 constructor(private readonly scene:THREE.Scene,private readonly a:Asset) {
  this.materials=a.maps.slice(0,2).map(map=>new THREE.MeshStandardMaterial({map,roughness:.48,metalness:.12,side:THREE.FrontSide}));
  for(const team of [0,1] as const)for(const k of PARTS){
   const m=new THREE.InstancedMesh(a.geometry[k],this.materials[team],CAP);
   m.count=0;m.visible=false;m.frustumCulled=false;
   m.name='permafrost-'+team+'-'+k;
   m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.setColorAt(CAP-1,this.white);m.instanceColor?.setUsage(THREE.DynamicDrawUsage);
   this.mesh.set(team+'-'+k,m);scene.add(m);
  }
 }
 begin(){this.counts[0]=this.counts[1]=0;}
 write(root:THREE.Matrix4,team:0|1,data:Float32Array,bones:number,b:ArmorBindings,row:number,prev:number,w:number,tint:THREE.Color){
  if(this.counts[0]+this.counts[1]>=CAP
      ||!sampleSkinAttachment(this.hm,data,bones,b.head,row,prev,w)
      ||!sampleSkinAttachment(this.bm,data,bones,b.hull,row,prev,w))return;
  const i=this.counts[team]++;
  for(const k of PARTS){
   const mesh=this.mesh.get(team+'-'+k)!;
   mesh.setMatrixAt(i,this.work.multiplyMatrices(root,k==='head'?this.hm:this.bm));
   mesh.setColorAt(i,tint);
  }
 }
 end(amber=false){
  this.materials[1].map=this.a.maps[amber?2:1];
  for(const team of [0,1] as const)for(const k of PARTS){
   const m=this.mesh.get(team+'-'+k)!;m.count=this.counts[team];m.visible=m.count>0;
   if(m.count){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
  }
 }
 dispose(){
  for(const m of this.mesh.values()){this.scene.remove(m);m.dispose();}
  this.mesh.clear();for(const m of this.materials)m.dispose();
  disposeMammothAsset(this.a);
 }
}
