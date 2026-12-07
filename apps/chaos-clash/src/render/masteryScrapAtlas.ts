import { type MasteryRank } from '@games/chaos-core';
import * as THREE from 'three/webgpu';
import type { Scan } from './scans';

const STOCK_HASH = 'fc04b00afe8a25d76b3d667ec2d5d139c8a4b9dd69d1d2c227df84a198907931';
const SIDE = 1024;
/** Only the original High atlas/UVs were authored; variants fail closed. */
export const MASTERY_SCRAP_FILE = 'scrap-bot.high.glb';
const path = (name: string) => (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/') + 'models/' + name;
export const MAX_MASTERY_SCRAP_RANKS = 2;

export function applyMasteryScrapDelta(rgba: Uint8Array, width: number, height: number, bytes: Uint8Array): Uint8Array | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width<1 || height<1 || width>SIDE || height>SIDE ||
      rgba.byteLength!==width*height*4 || bytes.byteLength<12) return null;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), entries=view.getUint32(8,true);
  if(view.getUint32(0,true)!==width||view.getUint32(4,true)!==height||entries>width*height||bytes.byteLength!==12+entries*7)return null;
  let previous=-1;
  for(let i=0;i<entries;i++){
    const idx=view.getUint32(12+i*7,true);
    if(idx<=previous||idx>=width*height)return null;
    previous=idx;
  }
  const result=rgba.slice();
  for(let i=0;i<entries;i++){
    const at=12+i*7,idx=view.getUint32(at,true)*4;
    result[idx]=bytes[at+4];result[idx+1]=bytes[at+5];result[idx+2]=bytes[at+6];
  }
  return result;
}

export async function readMasteryScrapBase(scan: Scan): Promise<Uint8Array|null> {
  if(scan.sourceFile!==MASTERY_SCRAP_FILE || !globalThis.crypto?.subtle || typeof DecompressionStream!=='function')return null;
  try{
    const r=await fetch(path(MASTERY_SCRAP_FILE),{signal:AbortSignal.timeout(3500)});
    if(!r.ok)return null;
    const digest=await crypto.subtle.digest('SHA-256',await r.arrayBuffer());
    const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(hex!==STOCK_HASH)return null;
    const image=scan.map.image as CanvasImageSource & {width:number;height:number};
    if(image?.width!==SIDE||image?.height!==SIDE)return null;
    const stage=document.createElement('canvas');stage.width=stage.height=SIDE;
    const ctx=stage.getContext('2d',{willReadFrequently:true});
    if(!ctx)return null;
    ctx.drawImage(image,0,0);
    const data=ctx.getImageData(0,0,SIDE,SIDE).data;
    return new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
  }catch{return null;}
}

export async function createMasteryScrapAtlas(scan: Scan, base: Uint8Array, rank: MasteryRank): Promise<THREE.DataTexture|null> {
  try{
    const raw=await fetch(path('mastery/scrap-star-'+rank+'.rgbdelta'),{signal:AbortSignal.timeout(3000)});
    if(!raw.ok||!raw.body)return null;
    const plain=new Uint8Array(await new Response(raw.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    const rgba=applyMasteryScrapDelta(base,SIDE,SIDE,plain);
    if(!rgba)return null;
    const tex=new THREE.DataTexture(rgba,SIDE,SIDE,THREE.RGBAFormat,THREE.UnsignedByteType);
    tex.name='scrap-bot-mastery-'+rank;
    tex.colorSpace=scan.map.colorSpace;tex.flipY=scan.map.flipY;tex.anisotropy=scan.map.anisotropy;
    tex.wrapS=scan.map.wrapS;tex.wrapT=scan.map.wrapT;
    tex.magFilter=scan.map.magFilter;tex.minFilter=scan.map.minFilter;tex.generateMipmaps=scan.map.generateMipmaps;
    tex.needsUpdate=true;return tex;
  }catch{return null;}
}
