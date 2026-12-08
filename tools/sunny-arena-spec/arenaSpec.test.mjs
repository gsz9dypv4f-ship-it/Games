import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { bindArena, resolveArenaSpec, resolveReplayArena, STOCK_GEOMETRY, SUNNY_WIDE_GEOMETRY } from '../../packages/chaos-core/src/arenaSpec.ts';

for (const [spec, dimensions, positions] of [
  [STOCK_GEOMETRY, [29,52,25,27], [[14.5,4.75],[5.8,10.2],[23.2,10.2]]],
  [SUNNY_WIDE_GEOMETRY, [33,60,28,32], [[16.5,5.5],[6.6,11.75],[26.4,11.75]]],
]) test(spec.geometryId + ' mirrored field', () => {
  const a = bindArena(spec.geometryId);
  assert.equal(resolveArenaSpec(spec.geometryId), spec);
  assert.deepEqual([spec.width,spec.height,spec.riverMin,spec.riverMax], dimensions);
  assert.deepEqual(a.towerSpots(0).map(t=>[t.x,t.y]), positions);
  const [blue, red] = [a.towerSpots(0), a.towerSpots(1)];
  assert.equal(blue.length + red.length, 6);
  for (const [i,t] of blue.entries()) {
    assert.equal(red[i].x,t.x);
    assert.equal(red[i].y,spec.height-t.y);
    assert.equal(red[i].type,t.type);
  }
  assert.equal(a.onBridge(spec.mid),false);
  assert.equal(a.inRiver(spec.riverCenter),true);
  for (const [lane,x] of spec.bridges.entries()) {
    assert.equal(a.laneOf(x),lane);
    assert.equal(a.onBridge(x+spec.bridgeHalfWidth-.001),true);
    assert.equal(a.onBridge(x+spec.bridgeHalfWidth+.001),false);
  }
  for (const boundary of [spec.riverMin,spec.riverMax]) assert.equal(a.inRiver(boundary),false);
});
test('bindings are independent and nested data is frozen', () => {
  const [stock,wide] = [bindArena(STOCK_GEOMETRY.geometryId),bindArena(SUNNY_WIDE_GEOMETRY.geometryId)];
  for (const a of [stock,wide]) {
    assert.throws(()=>{a.spec.bridges[0]=0}, TypeError);
    assert.throws(()=>{a.spec.homeTowers[0].y=0}, TypeError);
    assert.throws(()=>{a.spec.height=0}, TypeError);
    a.towerSpots(1)[0].y=0;
    assert.notEqual(a.towerSpots(1)[0].y,0);
  }
  for(let i=0;i<5;i++){
    assert.equal(stock.inRiver(28.5),false);
    assert.equal(wide.inRiver(28.5),true);
    assert.equal(stock.laneOf(15),1);
    assert.equal(wide.laneOf(15),0);
  }
});
test('replay version/geometry dispatch cannot infer or downgrade geometry', () => {
  for (const v of [4,5,6,7]) {
    assert.equal(resolveReplayArena(v,undefined),STOCK_GEOMETRY);
    for (const id of [null,'bad',STOCK_GEOMETRY.geometryId,SUNNY_WIDE_GEOMETRY.geometryId])
      assert.throws(()=>resolveReplayArena(v,id),/Unsupported/);
  }
  assert.equal(resolveReplayArena(8,SUNNY_WIDE_GEOMETRY.geometryId),SUNNY_WIDE_GEOMETRY);
  for (const id of [undefined,null,'bad','__proto__',STOCK_GEOMETRY.geometryId])
    assert.throws(()=>resolveReplayArena(8,id),/Unsupported/);
  for (const v of [0,9,'7']) assert.throws(()=>resolveReplayArena(v,undefined),/Unsupported/);
  for (const id of [undefined,null,'prototype','__proto__']) assert.throws(()=>resolveArenaSpec(id),/Unsupported/);
});
