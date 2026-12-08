import * as THREE from 'three/webgpu';
import type { SimEvent } from '@games/chaos-core';
import { prefersLessMotion } from '../accessibility';
import { toWorld } from './coords';

const MAX_DUST=400;
const MAX_CASTERS=4;
const ASH = [new THREE.Color('#65545b'),new THREE.Color('#9a8985'),new THREE.Color('#d2bbb0'),new THREE.Color('#e6d7c9')];
const PI2=Math.PI*2;
type Cast={id:number;start:number;p:THREE.Vector3;released?:number};
type Dust={x:number;y:number;z:number;id:number;time:number;count:number};
const random=(id:number,n:number)=>((Math.imul(id^Math.imul(n+1,0x9e3779b9),0x85ebca6b)>>>0)%65521)/65521;
const fPos=new THREE.Vector3(), fScale=new THREE.Vector3(), fRot=new THREE.Quaternion(), fMat=new THREE.Matrix4(), axis=new THREE.Vector3(1,0,1).normalize();

/** Quiet signature: one charge sprite per caster; one bounded ash batch for the
 *  whole board. No overlay, screen-flash, explosion, or local game authority. */
export class TitanSnapFx {
  private readonly casts=new Map<number,Cast>();
  private readonly ashes:Dust[]=[];
  private readonly tex:THREE.CanvasTexture;
  private readonly glows:THREE.Sprite[]=[];
  private readonly dust:THREE.InstancedMesh<THREE.TetrahedronGeometry,THREE.MeshBasicMaterial>;
  constructor(private readonly scene:THREE.Scene,warm:(o:THREE.Object3D)=>void) {
    const c=document.createElement('canvas');c.width=c.height=64;
    const g=c.getContext('2d')!;
    const a=g.createRadialGradient(32,32,0,32,32,32);
    a.addColorStop(0,'rgba(255,255,250,1)');
    a.addColorStop(.16,'rgba(255,242,208,.78)');
    a.addColorStop(.39,'rgba(245,199,126,.39)');
    a.addColorStop(1,'rgba(224,184,136,0)');
    g.fillStyle=a;g.fillRect(0,0,64,64);
    g.strokeStyle='rgba(255,237,186,.68)';g.lineWidth=1.1;
    g.beginPath();g.arc(32,32,13,0,PI2);g.stroke();
    this.tex=new THREE.CanvasTexture(c);this.tex.colorSpace=THREE.SRGBColorSpace;
    for(let i=0;i<MAX_CASTERS;i++){
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:this.tex,transparent:true,depthWrite:false,depthTest:true,toneMapped:false,blending:THREE.AdditiveBlending}));
      sprite.name='titan-snap-gauntlet-light';sprite.renderOrder=7;scene.add(sprite);
      if(i===0)warm(sprite);
      sprite.visible=false;this.glows.push(sprite);
    }
    this.dust=new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1),new THREE.MeshBasicMaterial({toneMapped:false}),MAX_DUST);
    this.dust.name='titan-snap-ash';this.dust.frustumCulled=false;
    this.dust.setColorAt(0,ASH[0]);this.dust.count=1;scene.add(this.dust);warm(this.dust);this.dust.count=0;this.dust.visible=false;
  }

  consume(events:readonly SimEvent[],time:number,troopPoint:(id:number)=>THREE.Vector3|undefined) {
    for(const event of events){
      if(event.type==='snap_charge') this.casts.set(event.id,{id:event.id,start:time,p:toWorld(event.x,event.y,1.5)});
      else if(event.type==='snap_cancel') this.casts.delete(event.id);
      else if(event.type==='snap_release'){
        const cast=this.casts.get(event.id);
        if(cast)cast.released=time;
      }else if(event.type==='snap_vanish' && this.ashes.length<240) {
        const p=troopPoint(event.id)??toWorld(event.x,event.y,.7);
        this.ashes.push({id:event.id,x:p.x,y:p.y,z:p.z,time,count:prefersLessMotion()?2:7});
      }
    }
  }

  update(time:number,muzzle:(id:number)=>THREE.Vector3|undefined) {
    if(!this.casts.size&&!this.ashes.length&&!this.dust.count&&!this.glows[0].visible)return;
    let i=0;
    for(const [id,cast] of this.casts){
      const age=time-cast.start;
      const since=cast.released!==undefined?time-cast.released:undefined;
      if(age>2.35||(since!==undefined&&since>.37)){this.casts.delete(id);continue;}
      if(i>=MAX_CASTERS)break;
      const sprite=this.glows[i++];
      const charge=Math.min(1,Math.max(0,age/1.5));
      const pop=since===undefined?1:Math.max(0,1-since/.37);
      const point=muzzle(cast.id);
      if(point)cast.p.copy(point);
      sprite.visible=true;sprite.position.copy(cast.p);
      sprite.scale.setScalar((.6+2.4*charge)*(since===undefined?1:.9+.17*pop));
      sprite.material.opacity=pop*(prefersLessMotion()?.58:.81)*(charge*.81+.19);
    }
    for(;i<MAX_CASTERS;i++)this.glows[i].visible=false;
    let n=0;
    for(let j=this.ashes.length-1;j>=0;j--){
      const a=this.ashes[j],age=time-a.time;
      if(age>1.89){this.ashes.splice(j,1);continue;}
      const allotment=Math.max(1,Math.min(a.count,Math.floor(MAX_DUST/Math.max(1,this.ashes.length))));
      for(let k=0;k<allotment&&n<MAX_DUST;k++){
        const at=.02+random(a.id,k*3)*.58;
        const length=.94+random(a.id,k*3+1)*.47;
        const t=(age-at)/length;
        if(t<=0||t>=1)continue;
        const r=random(a.id,k*3+2), side=random(a.id,k*3+3)-.46, height=random(a.id,k*3+4)-.4;
        const size=(.041+.069*r)*Math.min(1,t*9)*(1-t)**.68;
        fPos.set(a.x+side*.9+(.24+r*.49)*t,a.y+height*.85+t*(.36+r*.67),a.z+(r-.5)*.87+side*t*.53);
        fRot.setFromAxisAngle(axis,t*6+r*15);
        fScale.set(size,size*(1.6-r*.45),size);
        this.dust.setMatrixAt(n,fMat.compose(fPos,fRot,fScale));
        this.dust.setColorAt(n++,ASH[(k+a.id)%ASH.length]);
      }
    }
    this.dust.count=n;this.dust.visible=n>0;
    if(n){this.dust.instanceMatrix.needsUpdate=true;this.dust.instanceColor!.needsUpdate=true;}
  }

  dispose(){
    for(const sprite of this.glows){this.scene.remove(sprite);sprite.material.dispose();}
    this.tex.dispose();this.scene.remove(this.dust);this.dust.material.dispose();this.dust.geometry.dispose();this.dust.dispose();
  }
}
