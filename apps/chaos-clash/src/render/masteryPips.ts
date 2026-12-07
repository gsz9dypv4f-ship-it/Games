import * as THREE from 'three/webgpu';
import { masteryStar, type Entity, type MasteryStarLoadout } from '@games/chaos-core';

/** Gold enamel stars sit just outside the original team ring. */
export const MASTERY_MAX_PIPS = 60;

export function masteryUnitRank(e:Pick<Entity,'kind'|'card'|'variant'|'clone'|'owner'>, loadout:readonly MasteryStarLoadout[]|undefined) {
  return loadout && e.kind!=='tower' && e.card && e.variant==='normal' && !e.clone
    ? masteryStar(loadout[e.owner]?.[e.card]) : undefined;
}

export function masteryPipGeometry() {
  const positions = [0,0,0], colors:number[] = [], indices:number[] = [];
  const gold = new THREE.Color('#fff099'), edge = new THREE.Color('#63380e');
  colors.push(gold.r,gold.g,gold.b);
  for(const [scale,c] of [[.73,gold],[1,edge]] as const){
    for(let i=0;i<10;i++){
      const a=Math.PI/2+i*Math.PI/5, r=(i%2?.52:1)*scale;
      positions.push(r*Math.cos(a),0,-r*Math.sin(a)); colors.push(c.r,c.g,c.b);
    }
  }
  for(let i=0;i<10;i++){
    const a=1+i,b=1+(i+1)%10,c=10+a,d=10+b;
    indices.push(0,a,b, a,c,d, a,d,b);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  return g;
}
