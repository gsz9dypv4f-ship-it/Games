import { EVOLUTION_IDS, type EvolutionId } from '@games/chaos-core';
import { type Camera, Vector3 } from 'three/webgpu';
import { prefersLessMotion } from '../accessibility';
import atlas from '../ui/evolutionArt/flares.webp';
import '../ui/evolutionFlare.css';

type Slot = { node:HTMLDivElement; world:Vector3; age:number; active:boolean };
const CAPACITY=4;
const LIFE=470;

/** One tiny alpha sheet and four pooled compositor nodes; no GPU warmup needed. */
export class EvolutionFlare {
  readonly ready:Promise<void>;
  private readonly layer=document.createElement('div');
  private readonly slots:Slot[]=[];
  private readonly scratch=new Vector3();
  private loaded=false;
  private disposed=false;

  constructor(parent:HTMLElement){
    this.layer.className='cc-evo-flare-layer';
    this.layer.setAttribute('aria-hidden','true');
    parent.append(this.layer);
    for(let i=0;i<CAPACITY;i++){
      const node=document.createElement('div');
      node.className='cc-evo-flare';
      node.hidden=true;
      this.layer.append(node);
      this.slots.push({node,world:new Vector3(),age:0,active:false});
    }
    const image=new Image();
    image.src=atlas;
    this.ready=image.decode().then(()=>{
      this.loaded=!this.disposed&&image.naturalWidth===256&&image.naturalHeight===128;
    }).catch(()=>{/* the existing impact ring is the fallback */});
  }

  emit(id:EvolutionId,position:Vector3){
    if(!this.loaded)return;
    const s=this.slots.find(x=>!x.active);
    if(!s)return;
    const cell=EVOLUTION_IDS.indexOf(id);
    if(cell<0)return;
    s.world.copy(position);
    s.age=0; s.active=true;
    s.node.style.backgroundImage=`url("${atlas}")`;
    s.node.style.backgroundPosition=`${cell%4*100/3}% ${(cell>>2)*100}%`;
  }

  update(dt:number,camera:Camera,width:number,height:number){
    const reduced=prefersLessMotion();
    for(const s of this.slots){
      if(!s.active)continue;
      s.age+=Math.max(0,dt)*1000;
      if(s.age>=LIFE){s.active=false;s.node.hidden=true;continue;}
      const v=this.scratch.copy(s.world).project(camera);
      s.node.hidden=v.z < -1 || v.z > 1;
      if(s.node.hidden)continue;
      const x=(v.x+1)*width/2, y=(1-v.y)*height/2;
      const progress=s.age/LIFE;
      const scale=reduced ? .9 : .75+.55*progress;
      s.node.style.transform=`translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) scale(${scale.toFixed(3)})`;
      s.node.style.opacity=String(Math.min(1,progress*12)*(1-progress)*(reduced ? .74 : .95));
    }
  }

  dispose(){this.disposed=true;this.loaded=false;this.layer.remove();}
}
