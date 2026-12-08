import {expect,it,vi} from 'vitest';
import {boundedAssetQueue} from './frontierAssetQueue';
it('admits only two concurrent decodes, recovers after an asset fault and preserves order',async()=>{
 const queue=boundedAssetQueue(2),started:number[]=[], done:Array<()=>void>=[];
 const results=[0,1,2,3].map(i=>queue(()=>new Promise<number>((ok,fail)=>{
   started.push(i);done[i]=()=>i===1?fail(Error('missing art')):ok(i);
 })).catch(()=>null));
 await vi.waitFor(()=>expect(started).toEqual([0,1]));
 done[1]();
 await vi.waitFor(()=>expect(started).toEqual([0,1,2]));
 done[0]();
 await vi.waitFor(()=>expect(started).toEqual([0,1,2,3]));
 done[2]();done[3]();
 expect(await Promise.all(results)).toEqual([0,null,2,3]);
});

it('gives the next freed decoder to selected assets without interrupting admitted work',async()=>{
 const queue=boundedAssetQueue(1),entered:number[]=[],done:Array<()=>void>=[];
 const task=(i:number)=>()=>new Promise<number>(resolve=>{
   entered.push(i);done[i]=()=>resolve(i);
 });
 const result=[queue(task(0)),queue(task(1)),queue(task(2),true),queue(task(3),true)];
 await vi.waitFor(()=>expect(entered).toEqual([0]));
 done[0]();await vi.waitFor(()=>expect(entered).toEqual([0,2]));
 done[2]();await vi.waitFor(()=>expect(entered).toEqual([0,2,3]));
 done[3]();await vi.waitFor(()=>expect(entered).toEqual([0,2,3,1]));
 done[1]();expect(await Promise.all(result)).toEqual([0,1,2,3]);
});
