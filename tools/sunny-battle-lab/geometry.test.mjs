import {test} from 'node:test';
import {ok} from 'node:assert/strict';
import {STOCK_GEOMETRY, SUNNY_WIDE_GEOMETRY} from '../../packages/chaos-core/src/arenaSpec.ts';
import {makeProjection} from './geometry.mjs';
for (const spec of [STOCK_GEOMETRY,SUNNY_WIDE_GEOMETRY]) test('inverts quarter-tiles on '+spec.geometryId,()=>{
  const {screen,world}=makeProjection(spec);
  for(let x=0;x<=spec.width;x+=.25)for(let y=0;y<=spec.height;y+=.25){
    const p=screen(x,y), a=world(p.x,p.y);
    ok(Math.abs(a.x-x)<1e-9&&Math.abs(a.y-y)<1e-9);
  }
  ok(screen(spec.mid,spec.riverMax).y<screen(spec.mid,spec.riverMin).y);
});
