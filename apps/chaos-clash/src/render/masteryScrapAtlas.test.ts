import { expect, it } from 'vitest';
import { applyMasteryScrapDelta, MAX_MASTERY_SCRAP_RANKS } from './masteryScrapAtlas';

function delta(withIds:number[]): Uint8Array {
  const bytes=new Uint8Array(12+withIds.length*7);
  const d=new DataView(bytes.buffer);
  d.setUint32(0,2,true);d.setUint32(4,2,true);d.setUint32(8,withIds.length,true);
  for(const [i,id] of withIds.entries()){
    const n=12+i*7;d.setUint32(n,id,true);bytes.set([247,178,45],n+4);
  }
  return bytes;
}
it('changes only RGB of authored pixels, leaving original stock bytes and every alpha intact',()=>{
  const stock=new Uint8Array([9,11,14,23, 21,23,24,88, 29,31,34,151, 65,66,67,255]);
  const modified=applyMasteryScrapDelta(stock,2,2,delta([1,3]));
  expect(modified).toEqual(new Uint8Array([9,11,14,23, 247,178,45,88, 29,31,34,151, 247,178,45,255]));
  expect(stock[4]).toBe(21);
  expect(MAX_MASTERY_SCRAP_RANKS).toBe(2);
});
it('refuses invalid dimensions, duplicate/reversed indices, truncated bytes and out-of-range texels',()=>{
  const base=new Uint8Array(16);
  for(const invalid of [delta([1,1]),delta([2,1]),delta([4]),delta([1]).subarray(1)])
    expect(applyMasteryScrapDelta(base,2,2,invalid)).toBe(null);
  expect(applyMasteryScrapDelta(base,1024,1024,delta([1]))).toBe(null);
});
