import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const src = resolve(process.argv[2]);
const out = resolve(process.argv[3]);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const settings=JSON.parse(await readFile(resolve(src,'meta.json'),'utf8'));
const { clips, fps, stride, impact }=settings;
const name=settings.name??'phoenix';
const result = {
  name, pipeline:'astra', rig:'skinned', lazy:true, sharedRig:true,
  sourceBytes:settings.sourceBytes??1721264, heightK:settings.heightK??1.72, anim:{clips,fps,stride,impact,...(settings.altUse?{altUse:settings.altUse,impactAlt:settings.impactAlt}:{})}
};
for (const level of ['high','low']) {
  const doc=await io.read(resolve(src,settings.filenames?.[level]??level+'.glb'));
  const root=doc.getRoot();
  const node=root.listNodes().find(n=>n.getSkin()&&n.getMesh());
  const oldParent=node.getParentNode();
  if(oldParent){oldParent.removeChild(node);root.listScenes()[0].addChild(node);}
  node.setTranslation([0,0,0]).setRotation([0,0,0,1]).setScale([1,1,1]);
  const mesh=node.getMesh(), p=mesh.listPrimitives()[0], m=p.getMaterial();
  if(mesh.listPrimitives().length!==1) throw Error('expected a single draw');
  const oldTex=m.getBaseColorTexture(), size=level==='high'?1024:512;
  const atlas=sharp(settings.atlasName?resolve(src,'atlas-'+level+'.png'):Buffer.from(oldTex.getImage())).resize(size,size).ensureAlpha();
  if(!settings.atlasName)atlas.removeAlpha().ensureAlpha(244/255);
  const {data:raw,info}=await atlas.raw().toBuffer({resolveWithObject:true});
  if(info.channels!==4)throw Error('Expected four-channel paint atlas');
  if(settings.shadowLift) for(let i=0;i<raw.length;i+=4) for(let c=0;c<3;c++) {
    const value=raw[i+c];raw[i+c]=Math.round(value+settings.shadowLift*(1-value/255));
  }
  const map=await sharp(raw,{raw:{width:size,height:size,channels:4}}).webp({quality:level==='high'?84:80,alphaQuality:75}).toBuffer();
  const black=Buffer.alloc(16*16);
  const blank=await (settings.mask?sharp(resolve(src,settings.mask)).resize(size/2,size/2):sharp(black,{raw:{width:16,height:16,channels:1}})).greyscale().webp({quality:85}).toBuffer();
  const paint=doc.createTexture('Model paint').setImage(new Uint8Array(map)).setMimeType('image/webp');
  const team=doc.createTexture('Model team mask').setImage(new Uint8Array(blank)).setMimeType('image/webp');
  const uv=p.getAttribute('TEXCOORD_1');
  const count=p.getAttribute('POSITION').getCount();
  const flags=new Uint8Array(count*2), v=[];
  for(let i=0;uv&&i<uv.getCount();i++){
    uv.getElement(i,v);
    flags[i*2+1]=Math.round(255*Math.min(1,Math.max(0,v[0])));
  }
  if(!settings.mask&&!flags.some(x=>x>200)) throw Error('wing team bands lost');
  p.setAttribute('TEXCOORD_1',null)
    .setAttribute('_MAT',doc.createAccessor().setType('VEC2').setArray(flags).setNormalized(true).setBuffer(root.listBuffers()[0]))
    .setMaterial(doc.createMaterial('Model paint and enamel wing bands').setBaseColorTexture(paint).setOcclusionTexture(team).setAlphaMode('OPAQUE').setRoughnessFactor(.67));
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(resample({tolerance:4e-4}),dedup(),prune({keepAttributes:true}),reorder({encoder:MeshoptEncoder}),quantize({pattern:/^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/}));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
  const file=name+'.'+level+'.glb', path=resolve(out,file), data=await io.writeBinary(doc);
  await writeFile(path,data);
  result[level]={file,tris:p.getIndices().getCount()/3,bytes:data.length,bones:node.getSkin().listJoints().length,rig:{},texture:{atlas:size,atlasBytes:map.length}};
}
await writeFile(resolve(src,'entry.json'),JSON.stringify(result,null,2)+'\n');
