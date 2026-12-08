import { makeGLTFLoader } from './gltf';
import { bindSnapDissolve, snapDissolveGeometry, snapDissolveMaterial } from './snapDissolve';
import { armorBindings, type ArmorBindings, type ArmorCard } from './evolutionArmorSpecs';
import { onTeamPaletteChange } from '../accessibility';
// ╔══════════════════════════════════════════════════════════════════════╗
// ║  SCANNED MODELS (Tripo GLBs, optimised by scripts/build-models.mjs)  ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Each model is ONE InstancedMesh, so a crowd of units still costs one draw
// call per unit type. The pipeline baked a small skeleton into every vertex
// (`_skin` = [bone, weight]); the vertex shader below bends the legs / arms /
// head / tail / rotors from per-instance pose values, fed each frame by the same
// procedural animations the code-built models use (walk cycles with planted
// feet, attacks, hit reactions). The fragment shader tints the light-grey armour
// and the glowing parts in team colours.
//
// Artist-made rigged models (Astra, packed by scripts/pack-astra-units.mjs) carry a real skeleton
// and keyframed clips instead: every clip is sampled once into a float texture of bone matrices,
// and the vertex shader skins each instance from it (4 weights, crossfading two clips), so a crowd
// is still one instanced draw. Their team paint comes from the artist's mask, not from colour
// guessing.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { boundedAssetQueue } from './frontierAssetQueue';
import { isRigidSkin } from './rigidSkin';
import type { PartPose } from '../models/kit';
import type { ClipInfo, SkinAnim } from './skinClips';
import { pilotEnvironment } from './pilotPbr';

// the shader graph below uses TSL loosely typed (its typings don't model swizzles on mixed nodes)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { abs, add, atan, attribute, cos, dot, float, floor, int, ivec2, max, min, mix, mrt, normalize, normalMap, normalView, positionLocal, normalLocal, output, positionViewDirection, pow, saturation, sin, smoothstep, step, texture, textureLoad, toneMapping, uniform, uv, vec2, vec3, vec4 } = TSL as any;
import { bloomState, MODEL_SATURATION, OUTLINE_COLOR, RIM, rimScale, TEAM_RIM, unitOutput } from './materials';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export type ScanRig = 'humanoid' | 'raptor' | 'drone' | 'alien' | 'goo' | 'turret' | 'tower' | 'wyrm' | 'skinned';

/** what the pipeline wrote to public/models/manifest.json (per model + level) */
interface ManifestEntry {
  name: string; rig: ScanRig;
  lazy?:true;
  noOutline?:true;
  high: { file: string; tris: number; bytes: number; rig: Record<string, [number, number, number]> };
  low: { file: string; tris: number; bytes: number; rig: Record<string, [number, number, number]> };
  /** rigged models: Astra's (scripts/pack-astra-units.mjs) and the procedural Blender ones
   *  (scripts/pack-blender-models.mjs, same runtime format): skeleton + keyframed clips, team mask */
  pipeline?: 'astra' | 'blender';
  anim?: { fps: number; clips: Record<string, { frames: number; loop: boolean }>; stride: number; impact: number; impactAlt?: number; altUse?: 'alternate' | 'charge' };
  /** drawn height per world unit of the unit's footprint (matches the model it replaced) */
  heightK?: number;
  /** both levels share one skeleton (the low model can be the High tier's outline shell) */
  sharedRig?: boolean;
  pbr?: true;
  /** Exact Reactor Rex has an animated socket; the fallback model does not. */
  rexJawSocket?: true;
  rexTailTurn?: true;
}
export type Manifest = Record<string, ManifestEntry>;

export interface Scan {
  kind: string;
  rig: ScanRig;
  geometry: THREE.BufferGeometry;
  /** a lighter version of the same model for the outline shell (High), if loaded */
  outlineGeometry?: THREE.BufferGeometry;
  map: THREE.Texture;
  /** surface detail kept from the source model (the Storm Wyrm's scales): tangent-space normals,
   *  and roughness (G) / metalness (B) */
  normalMap?: THREE.Texture;
  rmMap?: THREE.Texture;
  pbr?: { normal: THREE.Texture; orm: THREE.Texture; normalScale: number };
  /** bone pivots in model space (height 1, feet at 0, facing +Z) */
  bones: Record<string, [number, number, number]>;
  tris: number;
  bytes: number;
  /** rigged: every clip sampled into a bone-matrix texture (3 texels per bone per frame) */
  skin?: { tex: THREE.DataTexture; bones: number; anim: SkinAnim; scrapBulwarkBone?: number; evolutionArmor?: ArmorBindings };
  /** A normalized bind-space muzzle point and its GLB jaw bone index. */
  rexJawSocket?: { point: [number, number, number]; bone: number };
  snapSocket?: { point: [number, number, number]; bone: number };
  moonletSocket?: { point: [number, number, number]; bone: number };
  zeppelinSocket?: { point: [number, number, number]; bone: number };
  launchSocket?: { point: [number, number, number]; bone: number };
  rigidWeights?:boolean;
  rexTailTurn?: true;
  /** the artist's team-paint mask (white = team colour), same UVs as `map`; `map`'s alpha is baked shade */
  teamMask?: THREE.Texture;
  /** Loaded discrete LOD and asset name, for strictly versioned cosmetic art. */
  sourceFile?: string;
  /** drawn height per world unit of footprint (see unitSize.scanHeight) */
  heightK?: number;
}

/** The loaded scans (main.ts fills this in the background; battles use whatever is ready).
 *  `?models=classic` keeps the code-built models. */
export const scanStore: { scans: Map<string, Scan> | null; level: 'high' | 'low' | null; enabled: boolean; portraits: boolean } = { scans: null, level: null, enabled: true, portraits: false };
export function installBaseScans(level:'high'|'low', scans:Map<string,Scan>) {
  scanStore.scans=scans;scanStore.level=level;
}
/** Legacy scans keep their existing tier. Frontier meshes use a separate tier
 * and cache so an in-flight legacy install cannot replace the selected art. */
const readyFrontier = { high:new Map<string,Scan>(), low:new Map<string,Scan>() };
let visibleFrontierTier:'high'|'low'='low';
export function activeBattleScans(): Map<string,Scan> | null {
  if(!scansWanted())return null;
  const frontier=readyFrontier[visibleFrontierTier];
  return frontier.size ? new Map([...(scanStore.scans??new Map<string,Scan>()),...frontier]) : scanStore.scans;
}
export function activeModelScan(id:string): Scan|undefined {
  if (!scansWanted())return undefined;
  return readyFrontier[visibleFrontierTier].get(id) ?? scanStore.scans?.get(id);
}
export const scansWanted = () => scanStore.enabled && new URLSearchParams(location.search).get('models') !== 'classic';

export const BONE = { legL: 1, legR: 2, armL: 3, armR: 4, head: 5, tail: 6, rotor0: 6, rotor1: 7, rotor2: 8, rotor3: 9 } as const;

const base = () => (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');

let manifestP: Promise<Manifest> | null = null;
export function loadManifest(): Promise<Manifest> {
  manifestP ??= fetch(`${base()}models/manifest.json`).then((r) => { if (!r.ok) throw new Error(`manifest ${r.status}`); return r.json() as Promise<Manifest>; });
  return manifestP;
}

// Optional visual anchors present in both tiers of the licensed building models.
// Legacy models have no named socket and keep the existing effect origin.
const BUILDING_LAUNCH_MARKERS: Readonly<Record<string, readonly [string, string] | undefined>> = {
  teslaCoil: ['FX_Electric_Crown', 'crown'],
  boomBox: ['FX_Speaker_L', 'driverL'],
  beehive: ['FX_Bee_Door', 'case'],
  boomerangBakery: ['FX_Cookie_Mouth', 'case'],
  bumperworks: ['FX_Rebound_Bumper', 'sign'],
  whistleworks: ['FX_Whistle_Mouth', 'sign'],
  bubbleCannon: ['FX_Foam_Outflow', 'sign'],
};

// Eager roster and selected deck loads share the decoder budget. Selected deck
// work gets the next slot, not a second unbounded wave of texture/mesh decodes.
const decodeScans=boundedAssetQueue(3);

/** Load every scanned model at one level of detail. Missing / broken ones are simply left out (the code-built model is used). */
export async function loadScans(level: 'high' | 'low', only?:ReadonlySet<string>): Promise<Map<string, Scan>> {
  const manifest = await loadManifest();
  const loader = makeGLTFLoader();
  const out = new Map<string, Scan>();
  const requested=Object.entries(manifest).filter(([key,m])=>only?m.lazy===true&&only.has(key):!m.lazy);
  await Promise.all(requested.map(([kind, m]) => decodeScans(async () => {
    const e = m[level];
    try {
      const g = await loader.loadAsync(`${base()}models/${e.file}`);
      let mesh: THREE.Mesh | null = null;
      g.scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
      if (!mesh) return;
      const mm = mesh as THREE.Mesh;
      const std = mm.material as THREE.MeshStandardMaterial;
      // This optional named marker travels with the licensed Zeppelin in both LODs.
      // Read it in bind space before bakeSkin visits the animation frames.
      let zeppelinSocket: Scan['zeppelinSocket'];
      if (kind === 'zeppelinZapper' && (mm as THREE.SkinnedMesh).isSkinnedMesh) {
        const marker = g.scene.getObjectByName('FX_Discharge_Tip');
        const bones = (mm as THREE.SkinnedMesh).skeleton.bones;
        const bone = marker?.parent ? bones.indexOf(marker.parent as THREE.Bone) : -1;
        if (marker && bone >= 0 && bones[bone].name === 'emitter') {
          g.scene.updateMatrixWorld(true);
          const point = mm.worldToLocal(marker.getWorldPosition(new THREE.Vector3())).toArray() as [number, number, number];
          if (point.every(Number.isFinite)) zeppelinSocket = { bone, point };
        }
      }

      // Optional final Titan model: animate the emitter with the submitted rig.
      let snapSocket: Scan['snapSocket'];
      if (kind === 'titan' && (mm as THREE.SkinnedMesh).isSkinnedMesh) {
        const marker=g.scene.getObjectByName('FX_Snap');
        const bones=(mm as THREE.SkinnedMesh).skeleton.bones;
        const bone=marker?.parent ? bones.indexOf(marker.parent as THREE.Bone) : -1;
        if(marker&&bone>=0){
          g.scene.updateMatrixWorld(true);
          const point=mm.worldToLocal(marker.getWorldPosition(new THREE.Vector3())).toArray() as [number,number,number];
          if(point.every(Number.isFinite))snapSocket={point,bone};
        }
      }
      const launchMarker = kind === 'graffitiKid' ? ['FX_Spray_Nozzle', 'can'] : kind === 'rocketKid' ? ['FX_Rocket_Snout', 'rocket'] : kind === 'fireflyDrones' ? ['FX_Firefly_Emitter', 'visor'] : kind === 'ninjaFrog' ? ['FX_Tongue_Origin', 'jaw'] : BUILDING_LAUNCH_MARKERS[kind];
      let launchSocket: Scan['launchSocket'];
      if (launchMarker && (mm as THREE.SkinnedMesh).isSkinnedMesh) {
        const marker = g.scene.getObjectByName(launchMarker[0]);
        const bones = (mm as THREE.SkinnedMesh).skeleton.bones;
        const bone = marker?.parent ? bones.indexOf(marker.parent as THREE.Bone) : -1;
        if (marker && bone >= 0 && bones[bone].name === launchMarker[1]) {
          g.scene.updateMatrixWorld(true);
          const point = mm.worldToLocal(marker.getWorldPosition(new THREE.Vector3())).toArray() as [number, number, number];
          if (point.every(Number.isFinite)) launchSocket = { point, bone };
        }
      }
      const skin = m.anim && (mm as THREE.SkinnedMesh).isSkinnedMesh ? bakeSkin(g, mm as THREE.SkinnedMesh, m.anim, kind === 'reactorRex' && m.rexTailTurn === true, kind === 'scrapBot', (kind === 'woollyMammoth' || kind === 'cyberYeti' || kind === 'streetBrawler') ? kind : undefined) : undefined;
      const socketPoint = kind === 'reactorRex' && m.rexJawSocket === true && skin ? e.rig.mouth : undefined;
      const jaw = socketPoint?.length === 3 && socketPoint.every(Number.isFinite)
        ? (mm as THREE.SkinnedMesh).skeleton.bones.findIndex((b) => b.name.toLowerCase() === 'jaw') : -1;
      const rexJawSocket = socketPoint && jaw >= 0 ? { point: socketPoint, bone: jaw } : undefined;
      const moonletSocket = kind==='mutinyMoon' && skin ? rigidMoonletSocket(mm as THREE.SkinnedMesh) : undefined;
      const map = std.map;
      if (!map) return;
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const pbr = kind === 'reactorRex' && m.pbr && std.normalMap && std.roughnessMap
        ? { normal: std.normalMap, orm: std.roughnessMap, normalScale: std.normalScale.x } : undefined;
      if (pbr) {
        pbr.normal.colorSpace = pbr.orm.colorSpace = THREE.NoColorSpace;
        pbr.normal.anisotropy = pbr.orm.anisotropy = 2;
      }
      // the cartoon outline shell is drawn from the light version of the model (High only:
      // ~40% of the triangles; it only shows past the silhouette, so the detail isn't missed)
      // (a skinned model only when both levels share one skeleton)
      let outlineGeometry: THREE.BufferGeometry | undefined;
      if (!pbr && !m.noOutline && level === 'high' && (!skin || m.sharedRig)) {
        try {
          const lo = await loader.loadAsync(`${base()}models/${m.low.file}`);
          lo.scene.traverse((o) => { if (!outlineGeometry && (o as THREE.Mesh).isMesh) outlineGeometry = (o as THREE.Mesh).geometry; });
          if (outlineGeometry && !outlineGeometry.getAttribute(skin ? 'skinIndex' : '_skin')) outlineGeometry = undefined;
        } catch { /* the full model is used for the outline */ }
      }
      // Cheap exact shader variant for rigid authored frontier meshes. If the
      // outline has blended weights, retain four weights in both materials.
      const rigidWeights=m.lazy===true&&!!skin&&isRigidSkin(mm.geometry.getAttribute('skinWeight'))
        &&(!outlineGeometry||isRigidSkin(outlineGeometry.getAttribute('skinWeight')));
      const teamMask = m.pipeline === 'astra' || m.pipeline === 'blender' ? std.aoMap ?? undefined : undefined;
      if (teamMask) teamMask.colorSpace = THREE.NoColorSpace;
      out.set(kind, {
        kind, rig: m.rig, geometry: mm.geometry, outlineGeometry, map, bones: e.rig, tris: e.tris, bytes: e.bytes, skin, rexJawSocket, snapSocket, moonletSocket, zeppelinSocket, launchSocket, rigidWeights, rexTailTurn: kind === 'reactorRex' ? m.rexTailTurn : undefined, teamMask, pbr, sourceFile:e.file, heightK: m.heightK,
        // (the artist's models carry no normal / roughness maps; the occlusion slot is the team mask)
        normalMap: skin ? undefined : std.normalMap ?? undefined, rmMap: skin ? undefined : std.roughnessMap ?? std.metalnessMap ?? undefined,
      });
    } catch (err) {
      console.warn(`scanned model ${kind} failed to load; using the built-in model`, err);
    }
  }, !!only)));
  // the artist's selected units must never quietly become the old built-in models
  const missing = requested.filter(([k, m]) => (m.pipeline === 'astra' || m.pipeline === 'blender') && !out.get(k)?.skin).map(([k]) => k);
  if (missing.length) console.error(`selected rigged units fell back to the built-in models: ${missing.join(', ')}`);
  return out;
}

// Do not download any optional scans on the ordinary home/loading path.
const optionalScans=new Map<string,Promise<Scan|null>>();
const decodeFrontier=boundedAssetQueue(2);
const LID_SIBLINGS=['Left','Center','Right'] as const;
export const lidScanKey=(id:number,spent:boolean)=>'lidLarcenists'+LID_SIBLINGS[id%3]+(spent?'Spent':'Shield');
export async function warmFrontierScans(level:'high'|'low',cards:readonly string[],optIn:ReadonlySet<string>) {
  visibleFrontierTier=level;
  if(!scansWanted())return;
  const needs=cards.filter(c=>optIn.has(c)).flatMap(c=>c==='lidLarcenists'?
    LID_SIBLINGS.flatMap((_,i)=>[lidScanKey(i,false),lidScanKey(i,true)]):[c]);
  await Promise.all([...new Set(needs)].map(async key=>{
    const cacheKey=level+':'+key;
    let pending=optionalScans.get(cacheKey);
    if(!pending){
      pending=decodeFrontier(()=>loadScans(level,new Set([key]))).then(m=>m.get(key)??null).catch(()=>null);
      optionalScans.set(cacheKey,pending);
    }
    const scan=await pending;
    if(!scan){optionalScans.delete(cacheKey);return;}
    const available=readyFrontier[level];
    available.set(key,scan);
    if(key===lidScanKey(1,false))available.set('lidLarcenists',scan);
  }));
}

// The authored rock is entirely rigid. Do not detach or suppress a shared body
// triangle if a substituted model changes that contract.
function rigidMoonletSocket(mesh: THREE.SkinnedMesh): Scan['moonletSocket'] {
  const skeleton=mesh.skeleton, bone=skeleton.bones.findIndex(b=>b.name.toLowerCase()==='moonlet3');
  if(bone<0)return;
  const g=mesh.geometry, joints=g.getAttribute('skinIndex'), weights=g.getAttribute('skinWeight');
  const position=g.getAttribute('position'), index=g.getIndex();
  if(!joints||!weights||!position)return;
  const count=index?.count??position.count;
  const lunar=(i:number)=>joints.getX(i)===bone&&weights.getX(i)>.999;
  let triangles=0;
  for(let i=0;i<count;i+=3){
    const members=[0,1,2].reduce((n,j)=>n+Number(lunar(index?index.getX(i+j):i+j)),0);
    if(members===3)triangles++;else if(members!==0)return;
  }
  if(triangles===0)return;
  const bindWorld=new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[bone].clone().invert());
  const local=bindWorld.applyMatrix4(mesh.bindMatrix.clone().invert()).toArray() as [number,number,number];
  return local.every(Number.isFinite)?{point:local,bone}:undefined;
}

/** Sample every keyframed clip (at its own fps) into a float texture of bone matrices:
 *  row = clip frame, 3 texels per bone = the top three rows of (bone * boneInverse * bindMatrix),
 *  i.e. straight from the mesh's rest geometry to the posed model (1 tall, feet at 0, +Z front).
 *  One extra row repeats the last frame (the shader reads the frame after the current one). */
export function bakeSkin(g: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }, mesh: THREE.SkinnedMesh, meta: NonNullable<ManifestEntry['anim']>, tailTurns = false, findScrapBulwark = false, evolutionArmorCard?: ArmorCard): Scan['skin'] {
  const skel = mesh.skeleton;
  const nb = skel.bones.length;
  const clips: Record<string, ClipInfo> = {};
  let rows = 0;
  for (const [name, c] of Object.entries(meta.clips)) {
    if (!g.animations.some((a) => a.name === name)) continue;
    clips[name] = { frames: c.frames, loop: c.loop, row: rows };
    rows += c.frames;
  }
  if (!rows || !clips.idle) return undefined;
  const tails = tailTurns ? ['tail1', 'tail2', 'tail3', 'tail4'].map((name) =>
    skel.bones.find((bone) => bone.name.toLowerCase() === name)) : [];
  const activeTail = tails.length === 4 && tails.every((bone) => bone != null);
  if (activeTail) for (const name of ['idle', 'walk', 'hit', 'attack', 'attack_alt']) {
    const original = clips[name];
    if (original) { clips[`turn:${name}`] = { ...original, row: rows }; rows += original.frames; }
  }
  const bindTail = tails.map((bone) => bone?.quaternion.clone());
  const curlLift = [0.40, 0.76, 0.31, 0.12], curlYaw = [0, 0.05, 0.54, 0.61];
  const worldUp = new THREE.Vector3(0,1,0), worldDir = new THREE.Vector3(), liftAxis = new THREE.Vector3();
  const parentInv = new THREE.Quaternion(), adjust = new THREE.Quaternion();
  // Hit clips can send the distal tail outside the lane. In those samples keep
  // the same torso reaction and use a compact, near-ground tail arc. Segment
  // lengths, bone roots and the exact upload's bind/skinning data never change.
  const hitArc = [
    new THREE.Vector3(0, -0.88, -0.48).normalize(),
    new THREE.Vector3(-0.82, 0.17, -0.52).normalize(),
    new THREE.Vector3(0.10, 0.20, 0.97).normalize(),
    new THREE.Vector3(0.75, 0.14, 0.64).normalize(),
  ];
  const arcBlend = new THREE.Vector3();
  const tightenTail = (rimHit: boolean) => {
    for (let i = 0; i < tails.length; i++) {
      const bone = tails[i]!;
      bone.quaternion.slerp(bindTail[i]!, i === 0 ? 0.38 : 0.58);
      bone.updateWorldMatrix(false, false);
      if (!rimHit) applyCurl(bone, i);
      // Guide the last two joints of the preceding turn pose into the same compact
      // silhouette as the incoming hit. Both sides of the crossfade retain their
      // authored sway and the torso's exact pose matrices.
      if (rimHit || i >= 2) {
        bone.parent!.getWorldQuaternion(parentInv).invert();
        worldDir.set(0, 1, 0).applyQuaternion(bone.quaternion);
        arcBlend.copy(hitArc[i]).applyQuaternion(parentInv);
        arcBlend.lerp(worldDir, rimHit ? 0.08 : i === 2 ? 0.15 : 0.12).normalize();
        adjust.setFromUnitVectors(worldDir, arcBlend);
        bone.quaternion.premultiply(adjust);
      }
      bone.updateWorldMatrix(false, true);
    }
  };
  const applyCurl = (bone: THREE.Bone, i: number) => {
    bone.parent!.getWorldQuaternion(parentInv).invert();
    bone.getWorldQuaternion(adjust);
    worldDir.set(0,1,0).applyQuaternion(adjust);
    liftAxis.crossVectors(worldDir, worldUp).normalize().applyQuaternion(parentInv);
    // Flex along the real five-bone chain; no vertex scaling or root translation.
    bone.quaternion.premultiply(adjust.setFromAxisAngle(liftAxis, curlLift[i]));
    liftAxis.copy(worldUp).applyQuaternion(parentInv);
    bone.quaternion.premultiply(adjust.setFromAxisAngle(liftAxis, curlYaw[i]));
  };
  const data = new Float32Array(nb * 3 * 4 * (rows + 1));
  const mixer = new THREE.AnimationMixer(g.scene);
  const m = new THREE.Matrix4();
  const write = (row: number) => {
    for (let i = 0; i < nb; i++) {
      m.multiplyMatrices(skel.bones[i].matrixWorld, skel.boneInverses[i]).multiply(mesh.bindMatrix);
      const e = m.elements, o = (row * nb * 3 + i * 3) * 4;
      data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12];
      data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13];
      data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14];
    }
  };
  for (const [name, c] of Object.entries(clips)) {
    const turn = name.startsWith('turn:');
    const action = mixer.clipAction(g.animations.find((a) => a.name === (turn ? name.slice(5) : name))!);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset().play();
    for (let f = 0; f < c.frames; f++) {
      mixer.setTime(f / meta.fps);
      g.scene.updateMatrixWorld(true);
      if (turn) {
        const old = tails.map((bone) => bone!.quaternion.clone());
        tightenTail(name === 'turn:hit');
        write(c.row + f);
        // Restore the exact clip sample before advancing or padding the shared texture.
        tails.forEach((bone, i) => bone!.quaternion.copy(old[i]));
        g.scene.updateMatrixWorld(true);
      } else write(c.row + f);
    }
    action.stop();
  }
  write(rows); // the padding row (the last clip's last frame)
  mixer.uncacheRoot(g.scene);
  const tex = new THREE.DataTexture(data, nb * 3, rows + 1, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  // GLTFLoader sanitizes punctuation in bone names (forearm.L becomes forearmL).
  const attachment = findScrapBulwark ? skel.bones.findIndex(b => b.name === 'forearmL' || b.name === 'forearm.L') : -1;
  const evolutionArmor = evolutionArmorCard ? armorBindings(evolutionArmorCard, skel.bones) : undefined;
  return { tex, bones: nb, ...(evolutionArmor && { evolutionArmor }), ...(attachment < 0 ? {} : { scrapBulwarkBone: attachment }), anim: { fps: meta.fps, clips, stride: meta.stride, impact: meta.impact, impactAlt: meta.impactAlt, altUse: meta.altUse } };
}

/** pack a rigged unit's clip rows (see skinClips.ts) into its instance's pose floats
 *  (`plate`: Reactor Rex's dorsal plate glow, see setRexPlateGlow) */
/** Per-instance p1.z is free on skinned rigs. Only the validated Moonlet
 * material reads it; it never affects aim, team paint, or another rig. */
export function setMoonletDetached(out: Float32Array, instance: number) {
  out[instance * POSE_FLOATS + 6] = 1;
}

export function packSkin(out: Float32Array, i: number, row: number, prevRow: number, prevWeight: number, team: number, plate?: PlateGlow) {
  const o = i * POSE_FLOATS;
  out.fill(0, o, o + POSE_FLOATS);
  out[o] = row; out[o + 1] = prevRow; out[o + 2] = prevWeight;
  if (plate) { out[o + PLATE_SLOT] = plate.charge; out[o + PLATE_SLOT + 1] = plate.intensity; }
  out[o + 12] = team;
}

/** Reactor Rex's dorsal plates: `charge` = how far up the back they are lit (0 = none, 1 = tail
 *  base to neck), `intensity` = how bright the lit part glows (1 = full; the faint blue edge glow
 *  at idle is always there) */
export interface PlateGlow { charge: number; intensity: number }
/** pose floats 4 and 5 (p1.xy: free on rigged models) carry the plate glow per instance */
const PLATE_SLOT = 4;
/** live units' plate glow by entity id (read by the unit renderer each frame) */
export const rexPlateGlow = new Map<number, PlateGlow>();

/**
 * Light Reactor Rex's dorsal plates, filling from the tail base up to the neck.
 *
 *   setRexPlateGlow(target, charge: 0..1 fill height, intensity: 0..1+ brightness of the lit part)
 *
 * How it reaches the GPU: every unit type is ONE InstancedMesh, skinned on the GPU from a baked
 * bone texture (no per-unit Object3D, no per-unit material). The glow is therefore two floats of
 * the per-instance pose buffer (`p1.xy`, an instanced attribute next to the clip rows), read by
 * the shared material: a vertex is lit when it is on a plate (`_plate.x`) and its height along the
 * back (`_plate.y`, 0 at the tail base, 1 at the neck) is below `charge`, with a soft front.
 *  - target = a unit's entity id (battle): stored here; the unit renderer writes it into that
 *    unit's instance every frame (charge <= 0 and intensity <= 0 clears it)
 *  - target = an Object3D (a card picture or any spawned Rex made with makeScanInstances): every
 *    Rex instance under it is updated at once and the buffer is flagged for upload
 */
export function setRexPlateGlow(target: THREE.Object3D | number, charge: number, intensity = 1): void {
  const g = { charge: Math.min(1, Math.max(0, charge)), intensity: Math.max(0, intensity) };
  if (typeof target === 'number') {
    if (g.charge <= 0 && g.intensity <= 0) rexPlateGlow.delete(target);
    else rexPlateGlow.set(target, g);
    return;
  }
  target.traverse((o) => {
    const si = o.userData.scanInstances as ScanInstances | undefined;
    if (!si || !si.plates) return;
    for (let i = 0; i < si.max; i++) { si.pose[i * POSE_FLOATS + PLATE_SLOT] = g.charge; si.pose[i * POSE_FLOATS + PLATE_SLOT + 1] = g.intensity; }
    si.buffer.needsUpdate = true;
  });
}

/** A static copy of a rigged model in one frame of a clip (CPU skinned once; the placement
 *  preview uses it). Cached per scan + clip + frame. */
const posedCache = new WeakMap<Scan, Map<string, THREE.BufferGeometry>>();
export function posedGeometry(scan: Scan, clip = 'idle', frame = 0): THREE.BufferGeometry {
  if (!scan.skin) return scan.geometry;
  let per = posedCache.get(scan);
  if (!per) { per = new Map(); posedCache.set(scan, per); }
  const key = `${clip}:${frame}`;
  const hit = per.get(key);
  if (hit) return hit;
  const { tex, bones, anim } = scan.skin;
  const c = anim.clips[clip] ?? anim.clips.idle;
  const row = c.row + Math.min(frame, c.frames - 1);
  const d = tex.image.data as Float32Array;
  const src = scan.geometry;
  const pos = src.getAttribute('position'), nor = src.getAttribute('normal');
  const si = src.getAttribute('skinIndex'), sw = src.getAttribute('skinWeight');
  const n = pos.count;
  const op = new Float32Array(n * 3), on = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const px = pos.getX(v), py = pos.getY(v), pz = pos.getZ(v);
    const nx = nor ? nor.getX(v) : 0, ny = nor ? nor.getY(v) : 1, nz = nor ? nor.getZ(v) : 0;
    let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(v, k);
      if (!w) continue;
      const o = (row * bones * 3 + si.getComponent(v, k) * 3) * 4;
      for (let r = 0; r < 3; r++) {
        const q = o + r * 4;
        const p = d[q] * px + d[q + 1] * py + d[q + 2] * pz + d[q + 3];
        const nn = d[q] * nx + d[q + 1] * ny + d[q + 2] * nz;
        if (r === 0) { ax += p * w; bx += nn * w; } else if (r === 1) { ay += p * w; by += nn * w; } else { az += p * w; bz += nn * w; }
      }
    }
    op[v * 3] = ax; op[v * 3 + 1] = ay; op[v * 3 + 2] = az;
    const l = Math.hypot(bx, by, bz) || 1;
    on[v * 3] = bx / l; on[v * 3 + 1] = by / l; on[v * 3 + 2] = bz / l;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(op, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(on, 3));
  if (src.index) geo.setIndex(src.index);
  per.set(key, geo);
  return geo;
}

// ---------------------------------------------------------------- pose data

/** per-instance pose: 4 x vec4 (see the shader for the layout) */
export const POSE_FLOATS = 16;

/** team paint on the artist's models (linear RGB of #3D8BFF / #FF4D5E, her handoff colours) */
export const ASTRA_TEAM: [[number, number, number], [number, number, number]] = [[0.0467, 0.2582, 1.0], [1.0, 0.0742, 0.1119]];
// One shared uniform preserves load/variant caches and applies to wide mask panels.
const alternateTeam = uniform(0);
onTeamPaletteChange((mode) => { alternateTeam.value = mode === 'blue-amber' ? 1 : 0; });

/** Pack an animation pose (code-model part names) into an instance's 16 floats. */
export function packPose(out: Float32Array, i: number, poses: Record<string, PartPose>, team: number, rotor: number, wiggle: number, wiggleAmt: number) {
  const o = i * POSE_FLOATS;
  const p = (n: string) => poses[n];
  out[o] = p('legL')?.rx ?? p('legsA')?.rx ?? 0;
  out[o + 1] = p('legR')?.rx ?? p('legsB')?.rx ?? 0;
  out[o + 2] = p('armL')?.rx ?? 0;
  out[o + 3] = p('armR')?.rx ?? 0;
  out[o + 4] = p('armL')?.rz ?? 0;
  out[o + 5] = p('armR')?.rz ?? 0;
  out[o + 6] = p('head')?.rx ?? 0;
  out[o + 7] = p('head')?.ry ?? 0;
  out[o + 8] = p('armL')?.pz ?? 0;
  out[o + 9] = p('armR')?.pz ?? p('head')?.pz ?? 0;
  out[o + 10] = p('tail')?.rx ?? 0;
  out[o + 11] = p('tail')?.ry ?? 0;
  out[o + 12] = team;
  out[o + 13] = rotor;
  out[o + 14] = wiggle;
  out[o + 15] = wiggleAmt;
}

// ---------------------------------------------------------------- material

/** The bend reads positionLocal and is assigned back to it: built as its own sub-build (as three.js
 *  does for material.positionNode), so the reads see the attribute and the bend runs once. Without
 *  it the outline shell (a basic material) applied a full skin transform twice and its displaced
 *  copy showed as dark blobs over Astra's units; the small bends of the old rigs hid it. */
const selfRef = (n: N) => new THREE.SubBuildNode(n, 'POSITION', 'vec3') as unknown as N;

/** A standard material whose skeleton bend runs BEFORE the per-instance transform. */
class ScanMaterial extends THREE.MeshStandardNodeMaterial {
  deform: { position: N; normal: N } | null = null;
  setupPosition(builder: THREE.NodeBuilder) {
    // bend first, then three.js applies the per-instance transform
    if (this.deform) {
      positionLocal.assign(selfRef(this.deform.position));
      normalLocal.assign(this.deform.normal);
    }
    return super.setupPosition(builder);
  }
}

/** how far the outline shell sits below the model, as a share of its width (keeps tops clean) */
export const OUTLINE_DROP = 0.9;
/** the outline shell gets no depth offset: on the steep faces at the silhouette a slope-scaled
 *  offset pushed it behind the ground and the outline vanished (Update D live check) */
export const OUTLINE_DEPTH_OFFSET = false;
/** how far (world units, along the view ray) the shell of a rigged unit sits behind the model */
export const OUTLINE_PUSH_BACK = 0.22;

/** The dark cartoon outline around a scanned model: the same bend, pushed out along the normals,
 *  back faces only (an "inverted hull"), flat colour. */
class ScanOutlineMaterial extends THREE.MeshBasicNodeMaterial {
  deform: { position: N; normal: N } | null = null;
  setupPosition(builder: THREE.NodeBuilder) {
    if (this.deform) positionLocal.assign(selfRef(this.deform.position));
    return super.setupPosition(builder);
  }
}

/** Per-vertex normals averaged over every vertex at the same spot (the scans have hard edges /
 *  split vertices): pushing the outline along these keeps the shell closed, without dark
 *  speckles where split normals point different ways. Computed once per model. */
export function smoothNormals(geo: THREE.BufferGeometry): THREE.BufferAttribute {
  const cached = geo.getAttribute('outlineNormal') as THREE.BufferAttribute | undefined;
  if (cached) return cached;
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const n = pos.count;
  const key = new Array<string>(n);
  const sum = new Map<string, [number, number, number]>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    key[i] = k;
    const a = sum.get(k) ?? [0, 0, 0];
    if (nor) { a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); }
    sum.set(k, a);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let a = sum.get(key[i])!;
    let l = Math.hypot(a[0], a[1], a[2]);
    // thin two-sided parts (capes, sheets, blades): the normals at one spot point opposite ways
    // and cancel out; a zero normal would turn into NaN in the shader and the shell into spikes,
    // so such a vertex keeps its own normal
    if (l < 0.25 && nor) { a = [nor.getX(i), nor.getY(i), nor.getZ(i)]; l = Math.hypot(a[0], a[1], a[2]); }
    l ||= 1;
    out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
  }
  const attr = new THREE.BufferAttribute(out, 3);
  geo.setAttribute('outlineNormal', attr);
  return attr;
}

/** rotate v by (rz, then rx, then ry) - the same order as the code models' 'YXZ' Euler */
function rotate(v: N, rx: N, ry: N, rz: N) {
  const x0 = v.x, y0 = v.y, z0 = v.z;
  const cz = cos(rz), sz = sin(rz);
  const x1 = x0.mul(cz).sub(y0.mul(sz)), y1 = x0.mul(sz).add(y0.mul(cz));
  const cx = cos(rx), sx = sin(rx);
  const y2 = y1.mul(cx).sub(z0.mul(sx)), z2 = y1.mul(sx).add(z0.mul(cx));
  const cy = cos(ry), sy = sin(ry);
  const x3 = x1.mul(cy).add(z2.mul(sy)), z3 = x1.mul(sy).negate().add(z2.mul(cy));
  return vec3(x3, y2, z3);
}

export interface ScanInstances {
  mesh: THREE.InstancedMesh;
  /** per-instance pose data (write with packPose, then commitPose) */
  pose: Float32Array;
  buffer: THREE.InstancedInterleavedBuffer;
  max: number;
  /** the outline shell (a child of `mesh`, sharing its instances; keep its count in step) */
  outline: THREE.InstancedMesh | null;
  /** outline width in the model's own units (a scan is 1 tall: world width / drawn height) */
  outlineWidth: { value: number } | null;
  /** the model has Reactor Rex's glowing dorsal plates (`_plate` attribute; see setRexPlateGlow) */
  plates: boolean;
}

/**
 * One InstancedMesh for a scanned model. Pose layout per instance (4 x vec4):
 *  p0 = legL.rx, legR.rx, armL.rx, armR.rx
 *  p1 = armL.rz, armR.rz, head.rx, head.ry
 *  p2 = armL.pz, armR.pz (or head.pz recoil), tail.rx, tail.ry
 *  p3 = team (0 blue / 1 red), rotor angle, wiggle phase, wiggle amount
 */
export function makeScanInstances(scan: Scan, capacity: number, opts: { shadows: boolean; rim?: number; /** rim light in team colour (blue / red) as on the cartoon troops; off = warm white (card pictures) */ teamRim?: boolean; /** glow feeds the battle bloom pass (off for card pictures: no bloom target there) */ bloom?: boolean; /** add the cartoon outline shell */ outline?: boolean; stormwake?: boolean; snapDissolve?: boolean }): ScanInstances {
  const poseArr = new Float32Array(capacity * POSE_FLOATS);
  // four vec4 views of ONE per-instance buffer (built directly: the TSL helper drops the instancing flag for vec4)
  const buffer = new THREE.InstancedInterleavedBuffer(poseArr, POSE_FLOATS, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const view = (offset: number) => new THREE.BufferAttributeNode(buffer, 'vec4', POSE_FLOATS, offset).setUsage(THREE.DynamicDrawUsage).setInstanced(true);
  const p0 = view(0), p1 = view(4), p2 = view(8), p3 = view(12);

  const plates = !!scan.geometry.getAttribute('_plate');
  const mat = new ScanMaterial();
  mat.roughness = 0.62;
  mat.metalness = 0.0;
  // Astra's surfaces are authored double-sided (thin sheets, some faces wound the other way): with
  // back faces culled the dark outline shell behind them would show through as patches
  if (scan.teamMask) mat.side = THREE.DoubleSide;

  // ---- skeleton bend (model space, before the instance transform) ----
  const skin = attribute('_skin', 'vec2');
  const bone = skin.x, w = skin.y;
  const is = (k: number) => step(abs(bone.sub(k)), float(0.5));
  const P = (name: string) => scan.bones[name] ?? [0, 0, 0];
  const pv = (k: number, name: string) => vec3(...P(name)).mul(is(k));
  const pos = positionLocal, nor = normalLocal;
  let position: N = pos, normal: N = nor;
  let bendNormal: ((v: N) => N) | null = null;
  const rig = scan.rig;
  const g = (v: N, c: 'x' | 'y' | 'z' | 'w') => v[c];
  if (scan.skin) {
    // keyframed clips: 4-bone skinning from the baked bone texture, the current clip
    // (interpolated between its frames) crossfaded with the previous one
    //  p0 = current row (fractional frame), previous clip's row, previous clip's weight
    const bt = scan.skin.tex;
    const sIdx = attribute('skinIndex', 'vec4'), sW = attribute('skinWeight', 'vec4');
    const rowA = g(p0, 'x'), rowB = g(p0, 'y'), kB = g(p0, 'z');
    const r0 = floor(rowA), fr = rowA.sub(r0);
    const ir0 = int(r0), ir1 = int(r0.add(1)), irB = int(floor(rowB.add(0.5)));
    const rowsOf = (bi: N) => {
      const out: N[] = [];
      for (let k = 0; k < 3; k++) {
        const x = int(bi).mul(3).add(k);
        const a = mix(textureLoad(bt, ivec2(x, ir0)), textureLoad(bt, ivec2(x, ir1)), fr);
        out.push(mix(a, textureLoad(bt, ivec2(x, irB)), kB));
      }
      return out;
    };
    const p4 = vec4(pos, 1), n4 = vec4(nor, 0);
    let sp: N = vec3(0, 0, 0), sn: N = vec3(0, 0, 0);
    const R: N[][] = [];
    const channels=scan.rigidWeights?(['x'] as const):(['x','y','z','w'] as const);
    for (const c of channels) {
      const r = rowsOf(sIdx[c]);
      R.push(r);
      const w = sW[c];
      sp = sp.add(vec3(dot(r[0], p4), dot(r[1], p4), dot(r[2], p4)).mul(w));
      sn = sn.add(vec3(dot(r[0], n4), dot(r[1], n4), dot(r[2], n4)).mul(w));
    }
    if (scan.moonletSocket) {
      const theMoon = step(abs(sIdx.x.sub(scan.moonletSocket.bone)), float(.5)).mul(step(.999,sW.x));
      sp=sp.mul(float(1).sub(theMoon.mul(g(p1,'z'))));
    }
    position = sp;
    normal = sn.normalize();
    bendNormal = (v: N) => {
      const v4 = vec4(v, 0);
      let o: N = vec3(0, 0, 0);
      channels.forEach((c, j) => { const r = R[j]; o = o.add(vec3(dot(r[0], v4), dot(r[1], v4), dot(r[2], v4)).mul(sW[c])); });
      return o;
    };
  } else if (rig === 'humanoid' || rig === 'raptor' || rig === 'turret' || rig === 'tower' || rig === 'drone' || rig === 'wyrm') {
    const pivot = add(pv(1, 'legL'), pv(2, 'legR'), pv(3, 'armL'), pv(4, 'armR'), pv(5, 'head'),
      rig === 'drone' ? add(pv(6, 'rotor0'), pv(7, 'rotor1'), pv(8, 'rotor2'), pv(9, 'rotor3')) : pv(6, 'tail'));
    const rx = add(is(1).mul(g(p0, 'x')), is(2).mul(g(p0, 'y')), is(3).mul(g(p0, 'z')), is(4).mul(g(p0, 'w')), is(5).mul(g(p1, 'z')),
      rig === 'raptor' || rig === 'wyrm' ? is(6).mul(g(p2, 'z')) : float(0)).mul(w);
    const rz = add(is(3).mul(g(p1, 'x')), is(4).mul(g(p1, 'y'))).mul(w);
    const spin = rig === 'drone' ? add(is(6), is(8)).sub(add(is(7), is(9))).mul(g(p3, 'y')) : float(0); // neighbours spin opposite ways
    const ry = add(is(5).mul(g(p1, 'w')), rig === 'raptor' || rig === 'wyrm' ? is(6).mul(g(p2, 'w')) : float(0), spin).mul(w);
    const pz = add(is(3).mul(g(p2, 'x')), is(4).mul(g(p2, 'y')), rig === 'turret' || rig === 'tower' ? is(5).mul(g(p2, 'y')) : float(0)).mul(w);
    position = rotate(pos.sub(pivot), rx, ry, rz).add(pivot).add(vec3(0, 0, pz));
    normal = rotate(nor, rx, ry, rz);
    bendNormal = (v: N) => rotate(v, rx, ry, rz);
  } else if (rig === 'alien') {
    // scuttling legs: the lower rim flickers up and down, a wave around the body
    const px = pos.x, py = pos.y, pzz = pos.z;
    const legs = smoothstep(0.42, 0.12, py).mul(smoothstep(0.12, 0.3, px.mul(px).add(pzz.mul(pzz)).sqrt()));
    const wave = sin(g(p3, 'z').add(atan(px, pzz).mul(3)));
    position = pos.add(vec3(0, wave.mul(legs).mul(g(p3, 'w')).mul(0.06), 0));
  } else if (rig === 'goo') {
    // jelly wobble: rippling sideways bulge, stronger towards the top
    const py = pos.y;
    const wob = sin(g(p3, 'z').mul(1).add(py.mul(7))).mul(g(p3, 'w')).mul(py).mul(0.09);
    position = vec3(pos.x.mul(wob.add(1)), py, pos.z.mul(wob.add(1)));
  }
  mat.deform = { position, normal };

  // ---- team colours: tint light-grey armour + glowing cyan parts ----
  const tex = texture(scan.map, uv());
  const c = tex.rgb;
  const r = c.r, gg = c.g, b = c.b;
  const mx = max(r, max(gg, b)), mn = min(r, min(gg, b));
  const sat = mx.sub(mn);
  const lum = dot(c, vec3(0.3, 0.59, 0.11));
  const grey = smoothstep(0.2, 0.07, sat).mul(smoothstep(0.4, 0.62, lum));
  const cyan = smoothstep(0.08, 0.22, b.sub(r)).mul(smoothstep(0.04, 0.16, gg.sub(r))).mul(smoothstep(0.42, 0.68, mx));
  const redGlow = smoothstep(0.85, 0.97, r).mul(smoothstep(0.42, 0.25, max(gg, b)));
  const team = g(p3, 'x');
  const wyrm = rig === 'wyrm';
  // the Storm Wyrm's veins glow storm-cyan on your side, red on the enemy's
  const amber = vec3(1.0, 0.55, 0.035);
  const foe = mix(wyrm ? vec3(1.0, 0.22, 0.25) : vec3(1.0, 0.16, 0.16), amber, alternateTeam);
  const teamCol = mix(wyrm ? vec3(0.3, 0.9, 1.0) : vec3(0.2, 0.5, 1.0), foe, team);
  // the Storm Wyrm's scales are blue all over: only its bright, saturated cyan veins glow
  const veins = smoothstep(0.82, 0.9, lum).mul(smoothstep(0.25, 0.4, b.sub(r)))
    // the light-teal wing membranes are nearly as bright: on the wing bones only a little glow
    .mul(float(1).sub(is(3).add(is(4)).mul(step(0.5, w)).mul(0.75)));
  let glowMask = wyrm ? veins : max(cyan, redGlow);
  let col: N, glowCol: N;
  if (scan.teamMask) {
    // the artist's models: neutral paint, team colour only where her mask (or a `team_tint`
    // material) says so, keeping the panel's painted light; fixed glow from her emissive
    // materials (never team-tinted); the atlas alpha is baked soft shade (not opacity)
    const flags = attribute('_mat', 'vec2');
    const glow = flags.x.mul(2);
    const paint = max(texture(scan.teamMask, uv()).r, flags.y).mul(float(1).sub(step(0.02, glow)));
    const lumA = dot(c, vec3(0.2126, 0.7152, 0.0722));
    const astraTeam = mix(vec3(...ASTRA_TEAM[0]), mix(vec3(...ASTRA_TEAM[1]), amber, alternateTeam), team);
    col = mix(c, astraTeam.mul(lumA.mul(1.1).add(0.08)), paint);
    // (floor 0.4: the darkest authored shade is ~0.42; a texture whose alpha arrives empty
    //  on some device must never paint the whole model black)
    if (!scan.pbr) col = col.mul(mix(float(1), max(tex.a, float(0.4)).mul(1.14), float(0.9)));
    glowMask = glow.min(1);
    glowCol = c.mul(glow).mul(0.9);
    if (plates) {
      // Reactor Rex's dorsal plates: the painted blue edges always glow faintly; the charge fills
      // them (edges blazing, the dark crystal lit from inside) from the tail base up to `charge`
      const pl = attribute('_plate', 'vec2');
      const onPlate = step(0.5, pl.x);
      const edge = smoothstep(0.06, 0.3, b.sub(r)).mul(onPlate);
      const charge = g(p1, 'x'), power = g(p1, 'y');
      const lit = smoothstep(charge.add(0.001), charge.sub(0.06), pl.y).mul(step(0.001, charge)).mul(onPlate).mul(power);
      const blue = vec3(0.25, 0.72, 1.0);
      const plateGlow = blue.mul(edge.mul(0.14)).add(blue.mul(lit.mul(edge.mul(3.0).add(0.7))));
      glowCol = glowCol.add(plateGlow);
      glowMask = glowMask.max(edge.mul(0.12)).max(lit.mul(edge.add(0.5)).min(1));
      col = mix(col, vec3(0.5, 0.85, 1.0), lit.mul(0.35).min(0.5));
    }
  } else {
    col = mix(c, teamCol.mul(lum.mul(1.1).add(0.08)), grey.mul(wyrm ? 0.25 : 0.62));
    col = mix(col, teamCol.mul(1.15), glowMask.mul(0.85));
    glowCol = teamCol.mul(glowMask.mul(wyrm ? 1.6 : 0.85));
  }
  // Update D look: brighter, more saturated colours (the glowing parts are already pure)
  let finish = scan.pbr ? col : saturation(col, MODEL_SATURATION);
  if (opts.stormwake && wyrm && !scan.skin && !scan.teamMask) {
    // The procedural Wyrm does not use the drone's rotor slot, so this bit
    // needs no new instance buffer, geometry, or shader variant per troop.
    const raw = TSL.positionGeometry, x = abs(raw.x);
    const wing = is(3).add(is(4)).mul(smoothstep(.18,.30,x))
      .mul(float(1).sub(smoothstep(.74,.815,x))).mul(smoothstep(.40,.51,raw.y));
    const red = mix(vec3(.83,.045,.065),vec3(.92,.29,.025),alternateTeam);
    const enamel = mix(vec3(.075,.41,.82),red,team);
    const enamelLight = dot(finish,vec3(.2126,.7152,.0722)).mul(.67).add(.36);
    finish = mix(finish,enamel.mul(enamelLight),wing.mul(g(p3,'y')).mul(.97));
  }
  mat.colorNode = vec4(finish, 1);
  // Ultra look (as on the cartoon troops): a rim light in team colour (cool blue / warm red) with a
  // crisp cartoon edge, so each side's troops pop off the arena; glowing parts glow in team colour
  const facing = normalView.dot(positionViewDirection).clamp(0, 1);
  const edge = float(1).sub(facing);
  const rimAmt = opts.rim ?? RIM * 1.05;
  const rim = edge.pow(2.6).mul(rimAmt).add(smoothstep(0.62, 0.8, edge).mul(rimAmt * 0.4));
  const rimCol = opts.teamRim === false ? vec3(1, 0.96, 0.88) : mix(vec3(...TEAM_RIM[0]), mix(vec3(...TEAM_RIM[1]), vec3(1.2, .91, .42), alternateTeam), team);
  // and the same crisp, painted-on highlight (warm sun from the upper left)
  const L = normalize(vec3(-0.35, 0.85, 0.45));
  const H = normalize(L.add(positionViewDirection));
  const spec = smoothstep(0.6, 0.78, pow(max(dot(normalView, H), 0), 40)).mul(0.22);
  if (scan.pbr) {
    const orm = texture(scan.pbr.orm, uv());
    mat.normalNode = normalMap(texture(scan.pbr.normal, uv()), vec2(scan.pbr.normalScale));
    mat.roughnessNode = orm.g.clamp(0.1, 1);
    mat.metalnessNode = orm.b.clamp(0, 1);
    mat.aoNode = mix(float(1), orm.r, float(0.65)).clamp(0.35, 1);
    mat.envNode = pilotEnvironment();
    mat.envMapIntensity = 0.68;
    mat.emissiveNode = glowCol.add(vec3(0.71, 0.80, 1.0).mul(edge.pow(3).mul(0.115)));
    mat.outputNode = toneMapping(THREE.NeutralToneMapping, float(1), output);
  } else {
    mat.emissiveNode = glowCol.add(rimCol.mul(rim).mul(rimScale).mul(lum.mul(0.6).add(0.5))).add(vec3(1.0, 0.98, 0.9).mul(spec));
    mat.outputNode = unitOutput();
    if (scan.normalMap) mat.normalNode = normalMap(texture(scan.normalMap, uv()));
    if (scan.rmMap) { const rm = texture(scan.rmMap, uv()); mat.roughnessNode = rm.g.mul(0.9).add(0.08); mat.metalnessNode = rm.b.mul(0.6); }
  }
  // glowing veins bloom on High
  if (wyrm && bloomState.active && opts.bloom !== false) mat.mrtNode = mrt({ bloomIntensity: glowMask.mul(1.4) });
  // the artist's fixed glows: "a little bloom is optional on high quality"
  else if (scan.teamMask && bloomState.active && opts.bloom !== false) mat.mrtNode = mrt({ bloomIntensity: glowMask.mul(0.5) });

  if(opts.snapDissolve)snapDissolveMaterial(mat);
  const fade=opts.snapDissolve?snapDissolveGeometry(scan.geometry,capacity):undefined;
  const mesh = new THREE.InstancedMesh(fade?.geometry ?? scan.geometry, mat, capacity);
  if(fade)bindSnapDissolve(mesh,fade.attr);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = opts.shadows;
  mesh.receiveShadow = !!scan.pbr;
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  let outline: THREE.InstancedMesh | null = null;
  let outlineWidth: { value: number } | null = null;
  if (opts.outline && !scan.pbr) {
    const width = uniform(0.02);
    outlineWidth = width;
    const om = new ScanOutlineMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
    om.polygonOffset = OUTLINE_DEPTH_OFFSET;
    // (no depth offset: on the steep faces at the silhouette it would push the shell behind the
    // ground and the outline would vanish; the smoothed normals keep the shell clean instead)
    const og = scan.outlineGeometry ?? scan.geometry;
    smoothNormals(og);
    // the smoothed normal goes through the same bend as the real one
    const sn = attribute('outlineNormal', 'vec3');
    const bent = bendNormal ? bendNormal(sn) : sn;
    // the shell also sits a touch lower: the camera looks down, so on tops (heads, shoulders) the
    // lighter shell stays under the detailed surface instead of poking through as dark specks,
    // while the edges round the silhouette keep their full width
    om.deform = { position: position.add(bent.normalize().mul(width)).sub(vec3(0, width.mul(OUTLINE_DROP), 0)), normal };
    // Astra's units are built from separate stacked parts (a hood over a torso, a rider on a ball)
    // with gaps narrower than the shell: an overhang's shell then sits in front of the part below
    // and showed as dark patches. Pushed back along the view ray (same spot on screen, only its
    // depth changes) the inner shell stays hidden behind the surfaces while the rim around the
    // silhouette is untouched.
    if (scan.skin) {
      const pv = TSL.positionView;
      om.vertexNode = TSL.cameraProjectionMatrix.mul(vec4(pv.mul(float(1).add(float(OUTLINE_PUSH_BACK).div(pv.length()))), 1));
    }
    if(fade)snapDissolveMaterial(om);
    const outlineFade=fade?snapDissolveGeometry(og,capacity,fade.attr):undefined;
    outline = new THREE.InstancedMesh(outlineFade?.geometry ?? og, om, capacity);
    outline.instanceMatrix = mesh.instanceMatrix; // the same instances (and transforms) as the model
    outline.count = 0;
    outline.frustumCulled = false;
    outline.castShadow = outline.receiveShadow = false;
    mesh.add(outline);
  }
  const si: ScanInstances = { mesh, pose: poseArr, buffer, max: capacity, outline, outlineWidth, plates };
  mesh.userData.scanInstances = si;
  return si;
}

/** flag the instance data for upload after writing `count` instances */
export function commitPose(si: ScanInstances) {
  si.buffer.needsUpdate = true;
}
