import { readSplatPly } from '../lib/ply.mjs';
import { readFileSync } from 'node:fs';
import { Matrix4, Euler, Vector3 } from 'three';
const d = await readSplatPly(process.argv[2], { stride: 4 });
const s = JSON.parse(readFileSync(process.argv[3]));
const t = s.transform, D = Math.PI/180;
const m = new Matrix4().compose(new Vector3(...t.position), new (await import('three')).Quaternion().setFromEuler(new Euler(t.rotationDeg[0]*D,t.rotationDeg[1]*D,t.rotationDeg[2]*D,'XYZ')), new Vector3(t.scale,t.scale,t.scale));
const v = new Vector3(); const bins = new Map(); const xz=[];
for (let i=0;i<d.count;i++){ if (d.opacity[i]<0.5) continue; v.set(d.position[i*3],d.position[i*3+1],d.position[i*3+2]).applyMatrix4(m); const b=Math.floor(v.y*4)/4; bins.set(b,(bins.get(b)||0)+1); if (Math.abs(v.y-1)<0.6) xz.push([v.x,v.z]); }
const keys=[...bins.keys()].sort((a,b)=>a-b); const max=Math.max(...bins.values());
for (const k of keys) if (k>-3 && k<6) console.log(k.toFixed(2).padStart(6), '#'.repeat(Math.round(60*bins.get(k)/max)), bins.get(k));
// top-down density map at body height
const W=Number(process.env.W||40), R=Number(process.env.R||4); const g=Array.from({length:W},()=>Array(W).fill(0));
for (const [x,z] of xz){ const gx=Math.floor((x+R)/(2*R)*W), gz=Math.floor((z+R)/(2*R)*W); if(gx>=0&&gz>=0&&gx<W&&gz<W) g[gz][gx]++; }
const gm=Math.max(...g.flat()); console.log('top-down, body height, ±4 m:'); for (const row of g) console.log(row.map(c=>' .:-=+*#%@'[Math.min(9,Math.ceil(9*Math.sqrt(c/gm)))]).join(''));
