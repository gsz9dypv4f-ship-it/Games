import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STOCK_GEOMETRY, SUNNY_WIDE_GEOMETRY } from '../../packages/chaos-core/src/arenaSpec.ts';
import { arenaProjection, fitArenaCamera, makeArenaScene, unprojectToBoard } from './scene.mjs';

for(const spec of [STOCK_GEOMETRY,SUNNY_WIDE_GEOMETRY]) {
 test(spec.geometryId+' banks and crossings use authoritative spans',()=>{
   const scene=makeArenaScene(spec), depth=spec.riverMax-spec.riverMin;
   assert.equal(scene.getObjectByName('river').geometry.parameters.depth,depth);
   assert.equal(scene.getObjectByName('blue-bank').geometry.parameters.depth,spec.riverMin);
   for(const [i,x] of spec.bridges.entries()){
     const bridge=scene.getObjectByName('bridge-'+i);
     assert.equal(bridge.geometry.parameters.width,spec.bridgeHalfWidth*2);
     assert.equal(bridge.geometry.parameters.depth,depth);
     assert.equal(bridge.position.x,x-spec.mid);
   }
 });
 for(const a of [374/663,670/580]) test(spec.geometryId+' project and invert '+a,()=>{
   const m=arenaProjection(spec),camera=fitArenaCamera(spec,a);
   for(let x=0;x<=spec.width;x+=.5)for(let y=0;y<=spec.height;y+=.5){
     const s=m.toWorld(x,y).project(camera);
     assert.ok(Math.abs(s.x)<.901&&Math.abs(s.y)<.901);
     const r=unprojectToBoard(spec,camera,(s.x+1)/2,(1-s.y)/2);
     assert.ok(Math.abs(r.x-x)<1e-8&&Math.abs(r.y-y)<1e-8);
   }
 });
}
