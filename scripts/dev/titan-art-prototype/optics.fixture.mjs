import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import { View } from './src/render/view';
const q=new URLSearchParams(location.search),mode=q.get('mode')||'phone',kind=q.get('kind')||'new',pose=q.get('pose')||'idle',lod=q.get('lod')||'high';
const phone=mode==='phone',desk=mode==='desk',close=!phone&&!desk;
const width=phone?390:desk?1366:600,height=phone?845:desk?768:660;
const file=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/models/titan.'+lod+'.glb?kind='+kind);
const s=new T.Scene(),r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
r.setSize(width,height);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.15;document.body.append(r.domElement);
s.add(new T.HemisphereLight(0xfff5e8,0x656482,1.9));
for(const [position,color,brightness] of [[[1,6,4],0xffe9c4,2.6],[[-2,3,-3],0xa9c3ff,.75]]){const d=new T.DirectionalLight(color,brightness);d.position.set(...position);s.add(d);}
let snap,bones;
for(const team of (close?[0]:[0,1])){
 const o=clone(file.scene);
 o.traverse(n=>{
  if(!n.isSkinnedMesh)return;
  const {map,aoMap}=n.material,c=document.createElement('canvas');c.width=map.image.width;c.height=map.image.height;
  const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(aoMap.image,0,0,c.width,c.height);
  const mask=g.getImageData(0,0,c.width,c.height).data;g.clearRect(0,0,c.width,c.height);g.drawImage(map.image,0,0);
  const pixels=g.getImageData(0,0,c.width,c.height);
  for(let i=0;i<pixels.data.length;i+=4){
   const a=mask[i]/255, shade=Math.max(.55,pixels.data[i+3]/255),l=(pixels.data[i]*.213+pixels.data[i+1]*.715+pixels.data[i+2]*.072)/255;
   for(let k=0;k<3;k++)pixels.data[i+k]=Math.round(shade*((1-a)*pixels.data[i+k]+a*255*[[.24,.57,1],[1,.18,.25]][team][k]*(l*1.05+.09)));
   pixels.data[i+3]=255;
  }
  g.putImageData(pixels,0,0);const tex=new T.CanvasTexture(c);tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;
  n.material=new T.MeshStandardMaterial({map:tex,metalness:0,roughness:.67,side:T.DoubleSide});n.frustumCulled=false;bones=n.skeleton.bones.length;
 });
 const mixer=new T.AnimationMixer(o),clip=T.AnimationClip.findByName(file.animations,pose);
 mixer.clipAction(clip).play();mixer.setTime(pose==='ability'?1.22:pose==='snap_release'?.12:.62);
 if(close)o.rotation.y=+.45;
 else{o.position.set(team===0?-3.25:3.25,0,7);o.scale.setScalar(2*1.16*1.3*1.5*(phone?1.2:1)*1.18);o.rotation.y=team===0?Math.PI:0;}
 s.add(o);o.updateMatrixWorld(true);snap=o.getObjectByName('FX_Snap').getWorldPosition(new T.Vector3()).toArray();
}
let c;
if(close){c=new T.PerspectiveCamera(32,width/height,.1,400);c.position.set(1,.88,1.58);c.lookAt(0,.55,0);}
else{const v=new View('medium');v.resize(width,height);c=v.camera;}
r.render(s,c);
window.review={pose,kind,mode,lod,bones,snap,cam:c.position.toArray(),tris:r.info.render.triangles,png:r.domElement.toDataURL()};
