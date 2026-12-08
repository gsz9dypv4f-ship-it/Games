import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { CARD_MODEL, builtUnit, modelKind } from '../models';
import { TITAN_CHARGE_SECONDS, titanGauntletPose, titanSnapDigits } from '../models/titan';
import { bindSnapDissolve, snapDissolveAt, snapDissolveGeometry } from './snapDissolve';

describe('Titan phone art',()=>{
  it('has a light placeholder with articulated digits and an independently raised gauntlet',()=>{
    const sprite=String('titan') as keyof typeof CARD_MODEL;
    expect(modelKind({card:sprite,variant:'normal'})).toBe('titan');
    expect(CARD_MODEL[sprite]).toBe('titan');
    for(const [tier,budget] of [['high',16000],['low',6000]] as const){
      const parts=builtUnit('titan',tier);
      expect(parts.map(p=>p.name)).toEqual(expect.arrayContaining(['armL','snapFinger','snapThumb']));
      const tris=parts.reduce((n,part)=>n+[part.lit[0],part.glow[0]]
        .reduce((a,g)=>a+(g?(g.index?.count??g.getAttribute('position').count)/3:0),0),0);
      expect(tris).toBeLessThan(budget);
    }
    expect(titanGauntletPose(TITAN_CHARGE_SECONDS,false).rx).toBeLessThan(-2);
    expect(titanSnapDigits(0,true).snapFinger.rx).toBeLessThan(-.9);
    expect(titanSnapDigits(.22,true).snapFinger.rx).toEqual(-0);
  });
  it('ships both lazy-load rig tiers with the Snap animation and a skinned effect socket',()=>{
    const root=new URL('../../public/models/',import.meta.url);
    const titan=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8')).titan;
    const clips=['idle','walk','attack','hit','death','deploy','ability','snap_release'];
    expect(titan).toMatchObject({lazy:true,sharedRig:true,rig:'skinned'});
    expect(Object.keys(titan.anim.clips)).toEqual(expect.arrayContaining(clips));
    for (const [tier,budget,kib,tex] of [['high',16000,780,1024],['low',6000,400,512]] as const) {
      const lod=titan[tier];
      const file=readFileSync(new URL(lod.file,root));
      expect(file.length).toBe(lod.bytes);
      expect(file.length).toBeLessThan(kib*1024);
      expect(lod.tris).toBeLessThanOrEqual(budget);
      expect(lod.texture.atlas).toBe(tex);
      expect(file.toString('ascii',0,4)).toBe('glTF');
      const data=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
      expect(data.meshes).toHaveLength(1);
      expect(data.meshes[0].primitives).toHaveLength(1);
      expect(data.extensionsUsed).toContain('EXT_meshopt_compression');
      expect(data.animations.map((a:{name:string})=>a.name)).toEqual(expect.arrayContaining(clips));
      const nodes=data.nodes as {name?:string;children?:number[]}[];
      const socket=nodes.findIndex(node=>node.name==='FX_Snap');
      expect(socket).toBeGreaterThanOrEqual(0);
      const anchor=nodes.findIndex(node=>node.children?.includes(socket));
      expect(nodes[anchor]?.name).toBe('hand.L');
      expect(data.skins[0].joints).toContain(anchor);
      for (const digit of ['middle.L','thumb.L'])
        expect(data.skins[0].joints).toContain(nodes.findIndex(node=>node.name===digit));
    }
  });
  it('shares source geometry without leaking per-instance erosion between matches',()=>{
    const geo=new THREE.BoxGeometry(), a=snapDissolveGeometry(geo,4), b=snapDissolveGeometry(geo,4);
    expect(a.geometry.attributes.position).toBe(geo.attributes.position);
    expect(b.attr).not.toBe(a.attr);
    const m = new THREE.InstancedMesh(a.geometry,new THREE.MeshBasicMaterial(),4);
    bindSnapDissolve(m,a.attr);
    snapDissolveAt(m,1,.625);
    expect(a.attr.getX(0)).toBe(0);
    expect(a.attr.getX(1)).toBe(.625);
    expect(b.attr.getX(1)).toBe(0);
    snapDissolveAt(m,1,0);
    expect(a.attr.getX(1)).toBe(0);
  });
  it('ships a small framed GOD portrait and a distinct transparent hero',async()=>{
    const base=new URL('../../public/cards/',import.meta.url);
    const src=new URL('titan.webp',base), hero=new URL('hero/titan.webp',base);
    expect(existsSync(src)&&existsSync(hero)).toBe(true);
    const bytes=readFileSync(src);
    expect(bytes.length).toBeLessThan(30000);
    const {data,info}=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    expect([info.width,info.height]).toEqual([384,480]);
    expect(data[3]).toBe(255);
    expect(data[(240*384+12)*4]).toBeGreaterThan(100);
    const cutout=await sharp(readFileSync(hero)).ensureAlpha().raw().toBuffer();
    expect(cutout[3]).toBe(0);
  });
});
