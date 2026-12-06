import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';

const input = process.argv[2];
if (!input) throw Error('Pass the approved art-astra/towers directory.');
const output = process.argv[3] ?? fileURLToPath(new URL('../apps/chaos-clash/public/themed-towers', import.meta.url));
const arenas = { sunny: 'sunny-park', neon: 'neon-rooftop', junkyard: 'junkyard', alien: 'alien-world', lab: 'lab' };
const roles = ['king','princess'];
const resize = (p, size) => sharp(p).resize(size, size, { fit: 'fill', kernel: 'lanczos3' });
const source = (names, kind, size) => names.find((f) => f.includes('proof')) ?? names.find((f) => f.endsWith(size+'.png')) ?? names.find((f) => f.includes(kind));
const decoder = async buf => {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject:true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};

for (const [arena, folder] of Object.entries(arenas)) {
  const dir = resolve(input, folder);
  const files = (await readdir(dir)).filter(n => n.endsWith('.png')).sort();
  const shared = arena !== 'alien' && arena !== 'junkyard';
  for (const role of shared ? ['shared'] : roles) {
    const art = files.filter(f => shared || f.includes(role));
    for (const [tier, size] of [['low',512],['high',1024]]) {
      const redFile = source(art.filter(f => f.includes('red')), 'red', size);
      const maskFile = source(art.filter(f => f.includes('team-mask')), 'mask', size);
      if (!redFile || !maskFile) throw Error('Missing approved red paint or mask for '+[arena,role,tier].join('/'));
      const red = await resize(resolve(dir, redFile), size).removeAlpha().toColourspace('srgb').raw().toBuffer();
      const mask = await resize(resolve(dir, maskFile), size).removeAlpha().greyscale().raw().toBuffer();
      let authoredPixels = 0;
      for (let i=0; i<mask.length; i++) {
        const j=i*3, r=red[j], g=red[j+1], b=red[j+2];
        const redStrength = Math.max(0, Math.min(1,(r - Math.max(g,b)-3)/23));
        const strength = mask[i]/255*redStrength;
        if (!strength) continue;
        const gold = Math.round(g + (r - g)*.68*strength);
        red[j+1] = gold;
        authoredPixels++;
      }
      if (authoredPixels < size*size*.005) throw Error('Mask left almost no paint for '+[arena,role,tier].join('/'));
      const png = await sharp(red,{raw:{width:size,height:size,channels:3}}).png().toBuffer();
      const ktx = await encodeToKTX2(new Uint8Array(png),{
        isUASTC:false, qualityLevel:235, compressionLevel:1, generateMipmap:true,
        isSetKTX2SRGBTransferFunc:true, isPerceptual:true, imageDecoder:decoder,
      });
      const dest = resolve(output,arena,tier);
      await mkdir(dest,{recursive:true});
      await writeFile(resolve(dest,role+'-amber.ktx2'),ktx);
      console.log(arena,tier,role,authoredPixels,ktx.byteLength);
    }
  }
}
