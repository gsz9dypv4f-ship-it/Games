import {NodeIO,Accessor} from '@gltf-transform/core';
import {ALL_EXTENSIONS,EXTMeshoptCompression} from '@gltf-transform/extensions';
import {dedup,prune,quantize,reorder} from '@gltf-transform/functions';
import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
const base=path.resolve(process.argv[2]??'..');
const read=async n=>JSON.parse(await fs.readFile(path.join(base,n),'utf8'));
const pal=await read('palette.json');
const manifest=await read('manifest.json');
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
await fs.mkdir(path.join(base,'out'),{recursive:true});
for(const [level,max,limit,size] of [['high',16000,798720,1024],['low',6000,409600,512]]){
 const d=await read(level+'-mesh.json'),doc=await io.read(path.join(base,'titan.high.glb')),root=doc.getRoot();
 const b=root.listBuffers()[0],node=root.listNodes().find(n=>n.getSkin()&&n.getMesh()),p=node.getMesh().listPrimitives()[0];
 const attr=(type,array,norm=false)=>doc.createAccessor().setType(type).setBuffer(b).setArray(array).setNormalized(norm);
 const rgba=Buffer.alloc(size*size*4),mask=Buffer.alloc(size*size);
 for(let y=0;y<size;y++){
  const [,dark,light,team]=pal[Math.min(pal.length-1,Math.floor(y*pal.length/size))];
  const a=Buffer.from(dark,'hex'),z=Buffer.from(light,'hex');
  for(let x=0;x<size;x++){
   const i=y*size+x,t=(x/(size-1))**.80;
   for(let c=0;c<3;c++)rgba[4*i+c]=Math.round(a[c]+(z[c]-a[c])*t);
   rgba[4*i+3]=244;mask[i]=team*255;
  }
 }
 const paint=await sharp(rgba,{raw:{width:size,height:size,channels:4}}).png({compressionLevel:9,adaptiveFiltering:true}).toBuffer();
 const team=await sharp(mask,{raw:{width:size,height:size,channels:1}}).resize(size/2,size/2,{kernel:'nearest'}).png({compressionLevel:9}).toBuffer();
 const joints=new Uint8Array(d.weights.length*4),weights=new Float32Array(d.weights.length*4),flags=new Uint8Array(d.weights.length*2);
 for(let i=0;i<d.weights.length;i++){
  for(let j=0;j<d.weights[i].length;j++){joints[i*4+j]=d.weights[i][j][0];weights[i*4+j]=d.weights[i][j][1];}
  flags[i*2]=[6,7,8].includes(d.mats[i])?92:0;flags[i*2+1]=pal[d.mats[i]][3]*255;
 }
 for(const a of p.listSemantics())p.setAttribute(a,null);
 p.setAttribute('POSITION',attr(Accessor.Type.VEC3,new Float32Array(d.positions)))
 .setAttribute('NORMAL',attr(Accessor.Type.VEC3,new Float32Array(d.normals)))
 .setAttribute('TEXCOORD_0',attr(Accessor.Type.VEC2,new Float32Array(d.uvs)))
 .setAttribute('JOINTS_0',attr(Accessor.Type.VEC4,joints))
 .setAttribute('WEIGHTS_0',attr(Accessor.Type.VEC4,weights))
 .setAttribute('_MAT',attr(Accessor.Type.VEC2,flags,true))
 .setIndices(attr(Accessor.Type.SCALAR,new Uint16Array(d.indices)))
 .setMaterial(doc.createMaterial('Original forged Titan prototype').setMetallicFactor(0).setRoughnessFactor(.65).setDoubleSided(true)
 .setBaseColorTexture(doc.createTexture('Titan paint (PNG)').setImage(paint).setMimeType('image/png'))
 .setOcclusionTexture(doc.createTexture('Team tint mask (PNG)').setImage(team).setMimeType('image/png')));
 await doc.transform(dedup(),prune({keepAttributes:true,keepLeaves:true}),
  reorder({encoder:MeshoptEncoder}),quantize({pattern:/^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/}));
 for(const e of root.listExtensionsUsed())if(e.extensionName==='EXT_texture_webp')e.dispose();
 doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
 const tris=p.getIndices().getCount()/3,file='titan.'+level+'.glb',packed=await io.writeBinary(doc);
 if(tris>max||packed.length>limit)throw Error(level+' over budget '+[tris,packed.length]);
 const c=(await io.readBinary(packed)).getRoot(),snap=c.listNodes().find(n=>n.getName()==='FX_Snap');
 if(snap?.getParentNode()?.getName()!=='hand.L'||c.listAnimations().length!==9||c.listMeshes()[0].listPrimitives().length!==1)throw Error('Rig contract was not preserved');
 await fs.writeFile(path.join(base,'out',file),packed);
 manifest.titan[level]={...manifest.titan[level],tris,bytes:packed.length,texture:{atlas:size,atlasBytes:paint.length,mask:size/2,maskBytes:team.length}};
 console.log(level,{tris,bytes:packed.length,bones:node.getSkin().listJoints().length,snap:snap.getParentNode().getName()});
}
manifest.titan.sourceBytes=(await fs.stat(path.join(base,'high-mesh.json'))).size+(await fs.stat(path.join(base,'low-mesh.json'))).size;
await fs.writeFile(path.join(base,'out/titan-entry.json'),JSON.stringify(manifest.titan,null,2)+'\n');
