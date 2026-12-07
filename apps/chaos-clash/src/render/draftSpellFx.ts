import * as THREE from 'three/webgpu';
import { float, instancedBufferAttribute, texture, uv, vec2 } from 'three/tsl';
import { DRAFT_SPELL_CAP, DraftSpellMarks, type Board, type DraftSpellEvent } from './draftSpellMarks';

/** Shared renderer for the accepted Checkout and Stamp visual cues. The game
 * should instantiate it only when either card is actually in a match deck. */
export class DraftSpellFx {
 readonly ready: Promise<boolean>;
 private cues:DraftSpellMarks;
 private view:THREE.InstancedMesh<THREE.PlaneGeometry,THREE.MeshBasicNodeMaterial>|null=null;
 private tex:THREE.Texture|null=null;
 private readonly info=new THREE.InstancedBufferAttribute(new Float32Array(DRAFT_SPELL_CAP*2),2);
 private readonly pos=new THREE.Vector3();
 private readonly scale=new THREE.Vector3();
 private readonly rot=new THREE.Quaternion();
 private readonly up=new THREE.Vector3(0,1,0);
 private readonly matrix=new THREE.Matrix4();
 private disposed=false;
 constructor(scene:THREE.Scene,private board:Board,url:string){
  this.cues=new DraftSpellMarks(board);
  this.info.setUsage(THREE.DynamicDrawUsage);
  this.ready=new THREE.TextureLoader().loadAsync(url).then(tex=>{
   if(this.disposed||tex.image.width!==256||tex.image.height!==256){tex.dispose();return false;}
   this.tex=tex;
   tex.colorSpace=THREE.SRGBColorSpace;
   tex.magFilter=tex.minFilter=THREE.LinearFilter;
   tex.generateMipmaps=false;
   const data=vec2(instancedBufferAttribute(this.info,'vec2') as unknown as ReturnType<typeof vec2>);
   const tile=data.x.add(.5).floor();
   const c=tile.mod(2),r=float(1).sub(tile.div(2).floor());
   const coords=uv().mul(124/256).add(2/256).add(vec2(c,r).mul(.5));
   const sample=texture(tex,coords);
   const material=new THREE.MeshBasicNodeMaterial({ transparent:true,depthWrite:false,depthTest:true,toneMapped:false });
   material.colorNode=sample.rgb;
   material.opacityNode=sample.a.mul(data.y);
   const view=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),material,DRAFT_SPELL_CAP);
   view.name='Draft spell marks (one pooled draw)';
   view.count=0;view.visible=false;view.frustumCulled=false;view.renderOrder=2;
   view.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   this.view=view;scene.add(view);
   return true;
  }).catch(()=>false); // optional cue, must never block a match
 }
 receive(events:readonly DraftSpellEvent[],processedTick:number){this.cues.receive(events,processedTick);}
 update(tick:number,reducedMotion:boolean){
  if(!this.view)return;
  const entries=this.cues.visuals(tick,reducedMotion);
  this.view.count=entries.length;this.view.visible=entries.length>0;
  if(!entries.length)return;
  for(const [i,p] of entries.entries()){
   // The authored rail/rim is at cell radius 58; the UV-safe sampled radius is 62.
   this.pos.set(p.x-this.board.width/2,p.impact?.108:.086,this.board.height/2-p.y);
   this.scale.set(p.halfX*62/58,1,p.halfY*62/58);
   this.rot.setFromAxisAngle(this.up,p.spin);
   this.matrix.compose(this.pos,this.rot,this.scale);
   this.view.setMatrixAt(i,this.matrix);
   this.info.setXY(i,p.tile,p.opacity);
  }
  this.view.instanceMatrix.needsUpdate=true;
  this.info.needsUpdate=true;
 }
 reset(){this.cues.reset();if(this.view){this.view.count=0;this.view.visible=false;}}
 dispose(){
  this.disposed=true;this.reset();
  if(this.view){this.view.removeFromParent();this.view.geometry.dispose();this.view.material.dispose();this.view=null;}
  this.tex?.dispose();this.tex=null;
 }
}
