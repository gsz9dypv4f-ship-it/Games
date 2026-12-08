import {test} from 'node:test';
import {deepEqual,ok} from 'node:assert/strict';
import {screen,world} from './geometry.mjs';
test('inverts every projected quarter-tile on the board',()=>{
  for(let x=0;x<=29;x+=.25)for(let y=0;y<=52;y+=.25){
    const p=screen(x,y), a=world(p.x,p.y);
    ok(Math.abs(a.x-x)<1e-9&&Math.abs(a.y-y)<1e-9);
  }
});
test('both bridge centerlines and river bank ordering are preserved',()=>{
  deepEqual(world(.122,.53),{x:5.8,y:26});
  deepEqual(world(.875,.53),{x:23.2,y:26});
  ok(screen(14.5,27).y<screen(14.5,25).y);
});
