import sharp from 'sharp';
import { resolve } from 'node:path';
const base=resolve('apps/chaos-clash');
const out=resolve(base,'public/cards');
const art=resolve(base,'art-astra/cards');
const frame=resolve(art,'frames/mythic.png');
const sources=[
 ['phoenix',process.argv[2],'#302354','#190e2b','#ff9965'],
 ['octoOverlord',process.argv[3],'#4a2265','#151035','#c177ff'],
 ['junkGolem',process.argv[4],'#43243c','#221219','#ffab59'],
 ['riftjawLeviathan',process.argv[5],'#342565','#110e2e','#61d5eb']
];
for(const [id,src,top,bottom,accent] of sources){
 const actor=await sharp(src).resize(480,600,{fit:'contain',background:'#0000'}).png().toBuffer();
 const backdrop=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><radialGradient id="r"><stop stop-color="${accent}" stop-opacity=".52"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><rect width="480" height="600" fill="url(#b)"/><ellipse cx="240" cy="300" rx="231" ry="279" fill="url(#r)"/><circle cx="240" cy="286" r="193" fill="none" stroke="${accent}" stroke-opacity=".24" stroke-width="2"/><circle cx="240" cy="286" r="209" fill="none" stroke="${accent}" stroke-opacity=".16"/></svg>`);
 const card=await sharp(backdrop).composite([{input:actor},{input:frame}]).png().toBuffer();
 await Promise.all([
    sharp(card).resize(384,480).webp({quality:84}).toFile(resolve(out,id+'.webp')),
    sharp(actor).resize(288,360).webp({quality:84}).toFile(resolve(out,'hero',id+'.webp')),
 ]);
}
