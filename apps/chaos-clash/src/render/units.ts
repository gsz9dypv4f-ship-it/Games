import { bindSnapDissolve, snapDissolveAt, snapDissolveGeometry, snapDissolveMaterial } from './snapDissolve';
import { TITAN_CHARGE_SECONDS, TITAN_GAUNTLET_PIVOT, TITAN_SNAP_POINT, titanGauntletPose, titanSnapDigits } from '../models/titan';
import { masteryStar, type MasteryRank, type MasteryStarLoadout } from '@games/chaos-core';
// Units, buildings and towers with the Phase 2 models + procedural animation.
// Each (unit type, part, team) is ONE InstancedMesh, so 30+ units cost a few
// dozen draw calls. Materials are shared by everything.
import * as THREE from 'three/webgpu';
import { ARENA, MOD_BY_ID, type Entity, type SimEvent, type Simulation } from '@games/chaos-core';
import { C, ease, type AnimState, type BuiltPart, type Detail, type PartPose } from '../models/kit';
import { makeMaterials, OUTLINE_WIDTH } from './materials';
import { builtTower, builtUnit, modelKind, unitDef, DECK_ONLY_MODEL_IDS, FRONTIER_MODEL_IDS, UNIT_MODELS, type UnitModelKind } from '../models';
import { hoverOf, primeFootprint, RING_SCALE, scanHeight, unitScale } from './unitSize';
import { TOWER_SCALE, TOWER_VISUAL } from '../models/towers';
import { colorOf, TEAM_COLORS, toWorld, toWorldInto, viewer } from './coords';
import { lidScanKey, commitPose, makeScanInstances, packPose, packSkin, setMoonletDetached, rexPlateGlow, type PlateGlow, type Scan, type ScanInstances } from './scans';
import { MASTERY_MAX_PIPS, masteryPipGeometry, masteryUnitRank } from './masteryPips';
import { sampleRexJaw } from './rexJaw';
import { sampleSkinAttachment, wearsScrapBulwark } from './skinAttachment';
import { BrassBellPose,type BrassBindSocket } from './brassBellPose';
import type { BrassBell } from './grandBrassFinale';
import brassBindings from './grandBrassBellBindings.json';
import { isAlternatePalette } from '../accessibility';
import type { StormwakeCrest } from './stormwakeCrest';
import type { BoundEvolutionArmor } from './boundEvolutionArmor';
import { EVOLUTION_ARMOR, type ArmorCard } from './evolutionArmorSpecs';
import type { ScrapBulwarkInstances } from './scrapBulwark';
import { chooseClip, clipSeconds, stepBlend, type ClipBlend } from './skinClips';
import { CARDS, inRiver, onBridge, TICK_RATE } from '@games/chaos-core';

/** Tempest Dive time in the air, in ticks (the renderer draws the climb and the swoop) */
const DIVE_TICKS = (() => { const e = CARDS.stormWyrm.ability?.effect; return e && e.kind === 'dive' ? Math.round(e.airSeconds * TICK_RATE) : 22; })();
import { ThemedTowerPack, ThemedTowerSlot, towerArtStage, type TowerArtStage, type TowerArtTier } from './themedTowers';
import { TOWER_HEIGHT } from '../models/towers';

const RARITY_COLOR = { rare: new THREE.Color('#3db1ff'), epic: new THREE.Color('#b45cff'), legendary: new THREE.Color('#ffc93d'), unstoppable: new THREE.Color('#ff2d78') };
const RANK = { rare: 1, epic: 2, legendary: 3, unstoppable: 4 } as const;
/** clones / holograms / decoys look ghostly blue */
const GHOST = new THREE.Color(0.55, 0.85, 1.6);
const SMALL_UNITS = new Set<UnitModelKind>(['alienSwarm', 'miniBot', 'laserDrone', 'ratPack','lidLarcenists']);
/** Ultra: Mythics wear a glowing aura and rising sparks in their own colour */
const MYTHIC_AURA: Partial<Record<UnitModelKind, THREE.Color>> = {
  octoOverlord: new THREE.Color('#d06bff'), junkGolem: new THREE.Color('#ffa034'), stormWyrm: new THREE.Color('#62dcff'),
  voidColossus: new THREE.Color('#a05cff'), phoenix: new THREE.Color('#ffb02a'), reactorRex: new THREE.Color('#3fb8ff'),
};
const SPARKS_PER_MYTHIC = 10;
/** soft radial blob (contact shadows, auras): white centre fading to clear */
function softDisc(inner = 0.0, power = 1.6): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const d = Math.hypot(x - 31.5, y - 31.5) / 32;
    const a = d >= 1 ? 0 : Math.pow(1 - Math.max(0, (d - inner) / (1 - inner)), power);
    const i = (y * 64 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(a * 255); img.data[i + 3] = 255; // alphaMap reads green
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  return t;
}
/** tower heights in model units (where the skin pennant goes) */
const TOWER_TOP = { main: 3.6, side: 2.6 };

interface PartMeshes { part: BuiltPart; lit: (THREE.InstancedMesh | null)[]; glow: (THREE.InstancedMesh | null)[]; outline: (THREE.InstancedMesh | null)[] }
const brassPose=new BrassBellPose(sampleSkinAttachment);
const brassSockets=brassBindings.variants.map(v=>({bytes:v.bytes,file:'grand-brass.'+v.lod+'.glb',
  sockets:v.slots.map(s=>({index:s.index,point:s.point as [number,number,number]} satisfies BrassBindSocket)),
}));
interface Visual {
  snapRelease?: number;
  snapPoint?: THREE.Vector3;
  snapPointValid?: boolean;
  lidKey?:string;
  grandBrass?: {time:number;x:number;y:number};
  brassBells?:[THREE.Vector3,THREE.Vector3,THREE.Vector3];
  brassBellsCurrent?:boolean;
  moonletPoint?: THREE.Vector3;
  moonletCurrent?: boolean;
  moonfallWindup?: number;
  scrapBulwark?: boolean;
  evolutionArmor?: ArmorCard;
  stormwake?: boolean;
  starRank?: MasteryRank;
  born: number; phase: number; move: number; attack: number; yaw: number; lastX: number; lastY: number; seed: number;
  /** smoothed turning speed (rad/s): flyers bank into turns */
  turn?: number;
  /** time of the last hit taken (knockback + squash) */
  hit: number;
  /** Pogo Bot: the bounce in progress (from -> to) */
  hop?: { t: number; fx: number; fy: number; x: number; y: number };
  /** Update D: the unit's own animation clock (stops while frozen / stunned) */
  animT?: number;
  /** Update D: the pose actually drawn, eased towards each frame's target (smooth blending
   *  between idle, walk, attack and hit-react) */
  pose?: Record<string, PartPose>;
  /** Update D: last drawn root transform + what's needed to keep drawing it while it dies */
  root?: THREE.Matrix4; kind?: UnitModelKind; team?: 0 | 1; scanH?: number; flying?: boolean;
  /** rigged units (keyframed clips): the clip being played (and the one fading out) */
  blend?: ClipBlend;
  /** blows landed (alternate attack clips take turns) */
  attacks?: number;
  /** seconds until the next blow lands while standing and fighting (Infinity otherwise) */
  untilAttack?: number;
  /** charging last frame / when the last blow landed (the Thunder Rhino's charge clip) */
  wasCharging?: boolean; chargedBlow?: boolean;
  riftImpact?: number;
  externalAbility?: number;
  zeppelinAt?: number; zeppelinPoint?: THREE.Vector3; zeppelinCurrent?: boolean;
  launchPoint?: THREE.Vector3; launchCurrent?: boolean;
  /** Mouth on the actual rendered instance, only valid while breathing. */
  rexMouth?: THREE.Vector3;
  rexMouthLive?: boolean;
  rexTailHold?: number; rexTailStart?: number;
}

/** Update D: a unit that just died keeps being drawn for a moment: it flinches, topples and
 *  shrinks into the ground while its debris flies (render/fx.ts) */
interface Dying { v: Visual; t: number; pose: Record<string, PartPose>; dir: number; /** how long it stays (keyframed deaths play out in full) */ dur: number; snap?: true }
export const DEATH_SECONDS = 0.42;
/** keyframed deaths: after the fall, the body sinks into the ground for this long */
export const SKIN_SINK = 0.5;
/** how fast drawn poses follow their target (1/s): fast enough to keep attack snaps crisp */
export const POSE_BLEND = 24;
const UNIT_SCALE_KEYS = new Set(['s', 'sx', 'sy', 'sz']);
/** ease the drawn pose `cur` towards `target` (in place); big jumps (wrapped spins) snap */
export function blendPose(cur: Record<string, PartPose>, target: Record<string, PartPose>, k: number) {
  for (const name in target) {
    const t = target[name] as Record<string, number>;
    let c = cur[name] as Record<string, number> | undefined;
    if (!c) { cur[name] = { ...t } as PartPose; continue; }
    for (const key in t) {
      const want = t[key], have = c[key] ?? (UNIT_SCALE_KEYS.has(key) ? 1 : 0);
      c[key] = Math.abs(want - have) > 1.5 ? want : have + (want - have) * k;
    }
    // channels the target no longer sets ease back to rest
    for (const key in c) if (!(key in t)) { const rest = UNIT_SCALE_KEYS.has(key) ? 1 : 0; c[key] += (rest - c[key]) * k; }
  }
  // parts the target dropped entirely ease back to rest too
  for (const name in cur) if (!(name in target)) {
    const c = cur[name] as Record<string, number>;
    for (const key in c) { const rest = UNIT_SCALE_KEYS.has(key) ? 1 : 0; c[key] += (rest - c[key]) * k; }
  }
}
const X_AXIS = new THREE.Vector3(1, 0, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);
const titanPivot=new THREE.Vector3(...TITAN_GAUNTLET_PIVOT),titanArmM=new THREE.Matrix4();
const flinchQ = new THREE.Quaternion(), deathM = new THREE.Matrix4(), deathR = new THREE.Matrix4();
const colY = new THREE.Vector3();

export interface TowerView {
  group: THREE.Group; parts: Map<string, THREE.Object3D>; rubble: THREE.Object3D; destroyed: boolean; entityId: number;
  type: 'main' | 'side'; aim: number; recoil: number; lastShot: number;
  /** when it fell (-1 = standing): drives the collapse */
  fellAt: number;
  /** the scanned tower model (null = code-built parts) */
  scan: ScanInstances | null; team: 0 | 1;
  stock: THREE.Group; themed: ThemedTowerSlot | null; themedLiveStage: TowerArtStage;
}

const tmpM = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();
const rootM = new THREE.Matrix4(), rootScanM = new THREE.Matrix4(), scaleM = new THREE.Matrix4();
const tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
// per-frame scratch (the update loop allocates nothing)
const WHITE = new THREE.Color(1, 1, 1), tint = new THREE.Color(), baseV = new THREE.Vector3(), groundV = new THREE.Vector3();
const headPose: PartPose = {};

function setInst(im: THREE.InstancedMesh | null, i: number, m: THREE.Matrix4, erosion = 0) {
  if (!im || i >= im.instanceMatrix.count) return;
  im.setMatrixAt(i, m);
  im.setColorAt(i, tint);
  snapDissolveAt(im, i, erosion);
}
/** set an instanced mesh's draw count; only flags uploads when something is drawn */
function setCount(im: THREE.InstancedMesh | null, n: number, always = false) {
  if (!im) return;
  const c = Math.min(n, im.instanceMatrix.count);
  const was = im.count;
  im.count = c;
  if (!always) im.visible = c > 0;
  if (c > 0 || was > 0) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
}

function poseMatrix(pivot: THREE.Vector3, p: PartPose | undefined, out: THREE.Matrix4): THREE.Matrix4 {
  if (!p) return out.identity();
  tmpE.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ');
  tmpQ.setFromEuler(tmpE);
  const s = p.s ?? 1;
  tmpS.set((p.sx ?? 1) * s, (p.sy ?? 1) * s, (p.sz ?? 1) * s);
  // T(pivot + offset) * R * S * T(-pivot)
  out.compose(tmpV.set(pivot.x + (p.px ?? 0), pivot.y + (p.py ?? 0), pivot.z + (p.pz ?? 0)), tmpQ, tmpS);
  return out.multiply(tmpM2.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}

function unitPartMatrix(part:BuiltPart,pose:Record<string,PartPose>) {
  const local=poseMatrix(part.pivot,pose[part.name],tmpM);
  return part.name==='snapFinger'||part.name==='snapThumb' ? poseMatrix(titanPivot,pose.armL,titanArmM).multiply(local) : local;
}

// towers are scaled-up plain meshes: divide the outline width by their scale so
// every outline on screen has the same thickness
const towerOutlines = new Map<string, THREE.Material>();
function towerOutline(type: string, scale: number) {
  const k = `${type}:${scale.toFixed(3)}`;
  let m = towerOutlines.get(k);
  if (!m) { m = makeMaterials(OUTLINE_WIDTH / scale).outline; towerOutlines.set(k, m); }
  return m;
}

export class UnitRenderer {
  private readonly snapDissolve: boolean;
  private kinds = new Map<UnitModelKind, PartMeshes[]>();
  private visuals = new Map<number, Visual>();
  private shadows: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private auras: THREE.InstancedMesh;
  /** Ultra: Mythic aura glow + sparks */
  private mythGlow: THREE.InstancedMesh;
  private mythSparks: THREE.InstancedMesh;
  private barBg: THREE.InstancedMesh;
  private barFill: THREE.InstancedMesh;
  readonly towers = new Map<number, TowerView>();
  private poses: Record<string, PartPose> = {};
  private counts = new Map<UnitModelKind, [number, number]>();
  private seen = new Set<number>();
  private dying: Dying[] = [];
  private state: AnimState = { age: 0, phase: 0, move: 0, attack: 99, time: 0, seed: 0, deploy: 1, special: false };
  /** titan footsteps etc. report here; the FX layer turns them into shake */
  onStomp: ((x: number, y: number) => void) | null = null;
  moonletDetached: ((id:number)=>boolean) | null = null;

  /** scanned models in use (one InstancedMesh per unit type; code-built parts are skipped for these) */
  private scanned = new Map<UnitModelKind, { si: ScanInstances; scan: Scan; n: number }>();

  private scrapBulwark: ScrapBulwarkInstances | null = null;
  private readonly evolutionArmor = new Map<ArmorCard,BoundEvolutionArmor>();
  private stormwakeCrest: StormwakeCrest | undefined;
  private disposed = false;
  private readonly scanDrawOrder: Array<{si:ScanInstances;scan:Scan;n:number}>=[];
  private readonly starScans=new Map<MasteryRank,{si:ScanInstances;scan:Scan;n:number}>();
  private readonly masteryPips: THREE.InstancedMesh | null;
  private skinResources: Array<THREE.Material | THREE.BufferGeometry> = [];

  /** skin: the player's cosmetic motif colours; null = classic
   *  scans: the scanned models (from render/scans.ts); kinds missing there use the code-built model */
  private readonly towerArt: ThemedTowerPack | null;
  constructor(private scene: THREE.Scene, sim: Simulation, readonly detail: Detail, private shadowsOn: boolean, skin: [string, string] | null = null, scans: Map<string, Scan> | null = null, towerTier?: TowerArtTier, private readonly masteryStars?: readonly MasteryStarLoadout[]) {
    this.snapDissolve=sim.players.some(p=>p.deck.some(c=>String(c)==='titan'));
    this.masteryPips = masteryStars?.some(map=>Object.values(map).some(r=>masteryStar(r)))
      ? this.instanced(masteryPipGeometry(),new THREE.MeshBasicMaterial({vertexColors:true}),MASTERY_MAX_PIPS,false) : null;
    if(this.masteryPips)this.masteryPips.name='mastery-unit-stars';
    this.towerArt = ThemedTowerPack.forScene(scene, towerTier);
    // A valid equipped slot opts into preparation, not visibility. The simulated deployment gates each draw.
    if (scans?.get('scrapBot')?.skin?.scrapBulwarkBone != null
      && sim.players.some(p => sim.evolutionStatus(p.seat)?.equipped === 'scrapBot')) {
      void import('./scrapBulwark').then(({ ScrapBulwarkInstances }) => {
        if (!this.disposed) this.scrapBulwark = new ScrapBulwarkInstances(scene);
      }).catch(() => { /* asset is optional; retain stock renderer */ });
    }
    for(const card of Object.keys(EVOLUTION_ARMOR) as ArmorCard[]){
      if(!scans?.get(card)?.skin?.evolutionArmor || !sim.players.some(p=>sim.evolutionStatus(p.seat)?.equipped===card))continue;
      const spec=EVOLUTION_ARMOR[card];
      void import('./boundEvolutionArmor').then(async mod=>{
        if(this.disposed)return;
        const asset=await mod.prepareEvolutionArmor(spec);
        if(!asset)return;
        if(this.disposed)mod.disposeEvolutionArmorAsset(asset);
        else this.evolutionArmor.set(card,new mod.BoundEvolutionArmor(scene,asset,spec));
      }).catch(()=>{/* retain the stock renderer on optional-asset failure */});
    }
    const stormwake = sim.players.some(p=>sim.evolutionStatus(p.seat)?.equipped==='stormWyrm');
    const wyrmScan=stormwake?scans?.get('stormWyrm'):undefined;
    if(wyrmScan&&wyrmScan.rig==='wyrm'&&!wyrmScan.skin){
      void import('./stormwakeCrest').then(async mod=>{
        if(this.disposed)return;
        const crest=await mod.prepareStormwakeCrest(scene,wyrmScan,()=>this.disposed);
        if(this.disposed)crest?.dispose();
        else this.stormwakeCrest=crest;
      }).catch(()=>{/* optional crest; painted wings still work */});
    }
    const mats = makeMaterials();
    // Distinct material set: towers and any non-Titan match keep their old shaders.
    const troops = this.snapDissolve ? makeMaterials() : mats;
    if(this.snapDissolve){
      for(const m of [...troops.litTeam,troops.glow,troops.outline]) {
        snapDissolveMaterial(m);
        this.skinResources.push(m);
      }
    }
    const skinTrim = skin ? (() => {
      const motif = parseInt(skin[0].slice(1), 16) % 3; // pennant, kite and shield silhouettes
      const shape = new THREE.Shape();
      shape.moveTo(0, .35);
      for (const [x, y] of (motif === 0 ? [[.78, .18], [.57, -.05], [.76, -.28], [0, -.35]]
        : motif === 1 ? [[.48, .20], [.75, 0], [.48, -.21], [0, -.35]]
        : [[.70, .30], [.74, -.08], [.48, -.35], [0, -.25]])) shape.lineTo(x, y);
      shape.closePath();
      const cloth = new THREE.ShapeGeometry(shape);
      const pin = new THREE.OctahedronGeometry(.23, 0);
      const pole = new THREE.CylinderGeometry(.045, .065, 1.3, 6);
      const paint = new THREE.MeshToonMaterial({ color: skin[0], side: THREE.DoubleSide });
      const trim = new THREE.MeshToonMaterial({ color: skin[1] });
      const lowlight = new THREE.MeshToonMaterial({ color: '#293d71' });
      this.skinResources.push(cloth, pin, pole, paint, trim, lowlight);
      return { cloth, pin, pole, paint, trim, lowlight };
    })() : null;
    for (const kind of Object.keys(UNIT_MODELS) as UnitModelKind[]) {
      // Lazy new art does not remove the stock unit's rendering pool. A roster
      // unit may appear even when it was not in either initial deck.
      if(DECK_ONLY_MODEL_IDS.has(kind)&&!sim.players.some(p=>p.deck.some(card=>card===kind)))continue;
      const max = kind === 'alienSwarm' || kind === 'miniBot' ? 90 : kind === 'smallGoo' ? 30 : 40;
      const list: PartMeshes[] = [];
      // the split-off small goo blobs use the Goo Monster scan too
      const scan = scans?.get(kind === 'smallGoo' ? 'gooMonster' : kind === 'smallWyrm' ? 'stormWyrm' : kind);
      if (scan) {
        // the cartoon outline on every tier (as the cartoon troops have; small units skip it on the low tier)
        const si = makeScanInstances(scan, max, { shadows: detail === 'high' && shadowsOn, outline: detail === 'high' || !SMALL_UNITS.has(kind), stormwake: kind==='stormWyrm'&&stormwake, snapDissolve:this.snapDissolve });
        if(kind==='stormWyrm'&&stormwake)si.mesh.name='evolution-stormwake-body';
        if(FRONTIER_MODEL_IDS.has(kind))si.mesh.name="frontier-unit-"+kind;
        if (si.mesh.castShadow) this.casters.push(si.mesh);
        scene.add(si.mesh);
        const draw={si,scan,n:0};
        this.scanned.set(kind,draw);this.scanDrawOrder.push(draw);
        this.kinds.set(kind, list);
        this.counts.set(kind, [0, 0]);
        continue;
      }
      const parts = builtUnit(kind, detail);
      primeFootprint(kind, parts);
      for (const part of parts) {
        const pm: PartMeshes = { part, lit: [null, null], glow: [null, null], outline: [null, null] };
        for (const team of [0, 1] as const) {
          // low tier: units rely on their soft blob shadow (no shadow-map pass),
          // and small units skip the outline shell (units with no scanned model keep their cartoon look)
          if (part.lit[team]) pm.lit[team] = this.instanced(part.lit[team]!, troops.litTeam[team], max, detail === 'high', this.snapDissolve);
          if (part.glow[team]) pm.glow[team] = this.instanced(part.glow[team]!, troops.glow, max, false, this.snapDissolve);
          if (part.outline && !(detail === 'low' && SMALL_UNITS.has(kind))) pm.outline[team] = this.instanced(part.outline, troops.outline, max, false, this.snapDissolve);
        }
        list.push(pm);
      }
      this.kinds.set(kind, list);
      this.counts.set(kind, [0, 0]);
    }
    // Three authored siblings and their shield-spent meshes share one rig each.
    // Only allocate their instancing pools when someone actually selected this card.
    if(sim.players.some(p=>p.deck.includes('lidLarcenists'))){
      for(let sibling=0;sibling<3;sibling++)for(const spent of [false,true]){
        const key=lidScanKey(sibling,spent),scan=scans?.get(key);
        if(!scan?.skin)continue;
        const si=makeScanInstances(scan,30,{outline:false,shadows:false,snapDissolve:this.snapDissolve});
        si.mesh.name='frontier-unit-'+key;
        scene.add(si.mesh);
        const draw={si,scan,n:0};
        this.lidScans.set(key,draw);this.scanDrawOrder.push(draw);
      }
    }
    const scrap=this.scanned.get('scrapBot')?.scan;
    if(scrap?.skin&&masteryStars?.some(stars=>masteryStar(stars.scrapBot))){
      const ranks=[...new Set(masteryStars.map(stars=>masteryStar(stars.scrapBot)).filter((rank):rank is MasteryRank=>!!rank))];
      void import('./masteryScrapAtlas').then(async art=>{
        const pixels=await art.readMasteryScrapBase(scrap);
        if(!pixels||this.disposed)return;
        for(const rank of ranks.slice(0,art.MAX_MASTERY_SCRAP_RANKS)){
          const map=await art.createMasteryScrapAtlas(scrap,pixels,rank);
          if(!map)continue;
          if(this.disposed){map.dispose();return;}
          const scan={...scrap,map};
          const si=makeScanInstances(scan,40,{shadows:detail==='high'&&shadowsOn,outline:detail==='high'||!SMALL_UNITS.has('scrapBot'),snapDissolve:this.snapDissolve});
          si.mesh.name='mastery-scrap-bot-rank-'+rank;
          if(si.mesh.castShadow)this.casters.push(si.mesh);
          scene.add(si.mesh);
          const draw={si,scan,n:0};
          this.starScans.set(rank,draw);this.scanDrawOrder.push(draw);
        }
      }).catch(()=>{/* optional artwork never holds a battle or replaces the stock fallback */});
    }
    const flat = (r: number) => new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2);
    // Ultra: soft contact shadows (dark in the middle, fading out) instead of hard-edged discs
    this.shadows = this.instanced(flat(1), new THREE.MeshBasicMaterial({ color: '#1a1430', alphaMap: softDisc(0.15, 1.3), transparent: true, opacity: 0.55, depthWrite: false }), 240, false);
    this.mythGlow = this.instanced(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', alphaMap: softDisc(0.05, 1.2), transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }), 16, false);
    this.mythSparks = this.instanced(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }), 16 * SPARKS_PER_MYTHIC, false);
    this.mythGlow.renderOrder = 1; this.mythSparks.renderOrder = 2;
    this.rings = this.instanced(new THREE.RingGeometry(0.74, 1.0, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }), 240, false);
    this.auras = this.instanced(flat(1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }), 240, false);
    for (const im of [this.shadows, this.rings, this.auras]) { im.renderOrder = 1; im.setColorAt(0, new THREE.Color()); }
    const barGeo = new THREE.PlaneGeometry(1, 1);
    this.barBg = this.instanced(barGeo, new THREE.MeshBasicMaterial({ color: '#10152a', transparent: true, opacity: 0.85, depthTest: false }), 240, false);
    this.barFill = this.instanced(barGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false }), 240, false);
    this.barBg.renderOrder = 20; this.barFill.renderOrder = 21;
    this.barFill.setColorAt(0, new THREE.Color());

    // ---- towers (6 of them: plain meshes sharing the tower geometry) ----
    for (const t of sim.entities.filter((e) => e.kind === 'tower')) {
      const type = t.towerType!;
      const towerScale = TOWER_SCALE[type] * TOWER_VISUAL * (t.radius / (type === 'main' ? 1.6 : 1.2));
      const group = new THREE.Group();
      const stock = new THREE.Group();
      group.add(stock);
      const themed = this.towerArt ? new ThemedTowerSlot(this.towerArt, type, colorOf(t.team), shadowsOn) : null;
      if (themed) group.add(themed.root);
      const parts = new Map<string, THREE.Object3D>();
      const towerScan = scans?.get(type === 'main' ? 'mainTower' : 'sideTower');
      let scanSi: ScanInstances | null = null;
      if (towerScan) {
        // the scanned tower, at the same height as the built one (bars / effects line up)
        scanSi = makeScanInstances(towerScan, 1, { shadows: shadowsOn, outline: true });
        scanSi.mesh.count = 1;
        if (scanSi.outline) { scanSi.outline.count = 1; scanSi.outlineWidth!.value = OUTLINE_WIDTH * 1.4 / (TOWER_HEIGHT[type] * towerScale); }
        scanSi.mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(TOWER_HEIGHT[type], TOWER_HEIGHT[type], TOWER_HEIGHT[type]));
        scanSi.mesh.receiveShadow = shadowsOn;
        stock.add(scanSi.mesh);
      }
      for (const bp of towerScan ? [] : builtTower(type, detail)) {
        const holder = new THREE.Group();
        holder.position.copy(bp.pivot);
        const inner = new THREE.Group();
        inner.position.copy(bp.pivot).multiplyScalar(-1);
        holder.add(inner);
        if (bp.lit[colorOf(t.team)]) { const m = new THREE.Mesh(bp.lit[colorOf(t.team)]!, mats.lit); m.castShadow = shadowsOn && !/^(flag|crack)/.test(bp.name); m.receiveShadow = shadowsOn; inner.add(m); } // small flags / damage marks: no shadow pass
        if (bp.glow[colorOf(t.team)]) inner.add(new THREE.Mesh(bp.glow[colorOf(t.team)]!, mats.glow));
        if (bp.outline) inner.add(new THREE.Mesh(bp.outline, towerOutline(type, towerScale)));
        stock.add(holder);
        parts.set(bp.name, holder);
        if (bp.name.startsWith('crack')) holder.visible = false; // damage stages, shown as health drops
      }
      // Ultra: what is left once destroyed: a broken stone stump, scattered blocks and a fallen roof shard
      const rubble = new THREE.Group();
      const stoneCols = ['#c9c2b2', '#b7af9d', '#8f8878', '#33353d'];
      const rmats = stoneCols.map((c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 1 }));
      const big = type === 'main' ? 1.25 : 1.0;
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(big * 0.95, big * 1.2, 0.6, type === 'main' ? 8 : 6), rmats[2]);
      stump.position.y = 0.3; stump.castShadow = shadowsOn; stump.receiveShadow = shadowsOn;
      rubble.add(stump);
      for (let i = 0; i < 14; i++) {
        const a = i * 2.39996, r = big * (0.35 + ((i * 7) % 5) * 0.2);
        const sz = 0.22 + ((i * 3) % 4) * 0.09;
        const m = new THREE.Mesh(new THREE.BoxGeometry(sz * 1.4, sz, sz), rmats[i % 4]);
        m.position.set(Math.sin(a) * r, 0.6 + (i % 3) * 0.12 - (r > big ? 0.45 : 0), Math.cos(a) * r);
        m.rotation.set(a * 0.7, a, a * 0.3);
        m.castShadow = shadowsOn;
        rubble.add(m);
      }
      const shard = new THREE.Mesh(new THREE.ConeGeometry(big * 0.7, 0.5, type === 'main' ? 8 : 6, 1, false, 0, Math.PI * 1.2), new THREE.MeshStandardMaterial({ color: TEAM_COLORS[colorOf(t.team)], flatShading: true, side: THREE.DoubleSide }));
      shard.position.set(big * 0.9, 0.35, -big * 0.3);
      shard.rotation.set(0.9, 0.6, 1.2);
      shard.castShadow = shadowsOn;
      rubble.add(shard);
      rubble.visible = false;
      stock.add(rubble);
      // Personal trim only; never recolor or replace the broad gameplay team panels.
      if (skinTrim && colorOf(t.team) === 0) {
        const flag = new THREE.Group();
        const stem = new THREE.Mesh(skinTrim.pole, skinTrim.lowlight);
        stem.position.y = .65;
        const cloth = new THREE.Mesh(skinTrim.cloth, skinTrim.paint);
        cloth.position.y = 1.25;
        const clasp = new THREE.Mesh(skinTrim.pin, skinTrim.trim);
        clasp.position.set(.14, .78, .04);
        flag.add(stem, cloth, clasp);
        flag.position.set(type === 'main' ? .95 : .73, (type === 'main' ? TOWER_TOP.main : TOWER_TOP.side) - .14, 0);
        group.add(flag);
        parts.set('skinFlag', flag);
      }
      group.position.copy(toWorld(t.x, t.y));
      group.scale.setScalar(towerScale);
      // blue faces the enemy (away from camera), red faces the camera
      group.rotation.y = t.team === 0 ? Math.PI : 0;
      scene.add(group);
      this.towers.set(t.id, { group, parts, rubble, destroyed: false, fellAt: -1, entityId: t.id, type, aim: group.rotation.y, recoil: 0, lastShot: -9, scan: scanSi, team: colorOf(t.team), stock, themed, themedLiveStage: 'intact' });
    }
  }

  /** meshes that cast real shadows; in a crowded fight only the cheap blob shadows are drawn */
  private casters: THREE.Object3D[] = [];
  private readonly lidScans = new Map<string,{si:ScanInstances;scan:Scan;n:number}>();
  private readonly lidPops = new Map<number,number>();
  private crowded = false;
  static readonly SHADOW_UNITS = 16;

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, shadow: boolean, dissolve = false): THREE.InstancedMesh {
    const fade=dissolve?snapDissolveGeometry(geo,max):undefined;
    const im = new THREE.InstancedMesh(fade?.geometry ?? geo, mat, max);
    if(fade){
      bindSnapDissolve(im,fade.attr);
      this.skinResources.push(fade.geometry);
    }
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = shadow && this.shadowsOn;
    if (im.castShadow) this.casters.push(im);
    im.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(im);
    return im;
  }

  /** Feed simulation events (attacks start animations; tower shots recoil). */
  onEvents(events: SimEvent[], time: number) {
    for (const ev of events) {
      if (ev.type === 'hit') {
        const v = this.visuals.get(ev.id);
        if (v && ev.amount > 0) v.hit = time;
      }
      if (ev.type === 'hop' || ev.type === 'pounce') {
        const v = this.visuals.get(ev.id);
        if (v) v.hop = { t: time, fx: ev.fromX, fy: ev.fromY, x: ev.x, y: ev.y };
      }
      if (ev.type === 'snap_release') {
        const v=this.visuals.get(ev.id);
        if(v)v.snapRelease=time;
      }
      if (ev.type === 'snap_vanish') {
        const v=this.visuals.get(ev.id);
        if(v?.root && v.kind && this.dying.length<240){
          // The confirmed sim removes the troop immediately; keep only its
          // previous visible pose, with no target/outline/ring/audio event.
          this.dying.push({v,t:time,pose:v.pose??{},dir:0,dur:1.25+v.seed*.37,snap:true});
        }
      }
      if (ev.type === 'death' && ev.kind !== 'tower') {
        const v = this.visuals.get(ev.id);
        if (v?.root && v.kind && this.dying.length < 40) {
          const pose: Record<string, PartPose> = {};
          for (const n in v.pose ?? {}) pose[n] = { ...v.pose![n] };
          const skin = ((v.lidKey?this.lidScans.get(v.lidKey):undefined)??this.scanned.get(v.kind))?.scan.skin;
          this.dying.push({ v, t: time, pose, dir: v.seed < 0.5 ? 1 : -1, dur: skin?.anim.clips.death ? clipSeconds(skin.anim, 'death') + SKIN_SINK : DEATH_SECONDS });
        }
      }
      if (ev.type === 'expansionFx' && ev.card === 'riftjawLeviathan' && ev.cue === 'impact' && !ev.step && ev.id !== undefined) {
        const v = this.visuals.get(ev.id);
        if (v) v.riftImpact = time;
      }
      if(ev.type==='lid-pop')this.lidPops.set(ev.id,time);
      if(ev.type==='finale'){
        const v=this.visuals.get(ev.id);
        if(v&&ev.phase==='charge')v.grandBrass={time,x:ev.tx,y:ev.ty};
        if(v&&ev.phase==='interrupt')v.grandBrass=undefined;
      }
      if (ev.type === 'zeppelin-charge') {
        const v = this.visuals.get(ev.id);
        if (v) v.zeppelinAt = time;
      }
      if (ev.type === 'ability' && ev.card === 'phoenix') {
        for (const id of ev.ids) {
          const v = this.visuals.get(id);
          if (v) v.externalAbility = time;
        }
      }
      if (ev.type === 'attack') {
        const v = this.visuals.get(ev.id);
        if (v) { v.attack = time; v.attacks = (v.attacks ?? 0) + 1; v.chargedBlow = !!v.wasCharging; }
        const tv = this.towers.get(ev.id);
        if (tv) tv.lastShot = time;
      }
    }
  }

  update(sim: Simulation, alpha: number, time: number, dt: number, _camera: THREE.Camera) {
    this.scrapBulwark?.begin();
    this.stormwakeCrest?.begin();
    for(const part of this.evolutionArmor.values())part.begin();
    const counts = this.counts;
    for (const c of counts.values()) { c[0] = 0; c[1] = 0; }
    for(const [id,since] of this.lidPops)if(time-since>1)this.lidPops.delete(id);
    let shadows = 0, rings = 0, auras = 0, myth = 0, sparks = 0, marks = 0;
    const bars = 0;
    const seen = this.seen;
    seen.clear();

    for (const e of sim.entities) {
      if (e.kind === 'tower') { this.updateTower(e, sim, time, dt); continue; }
      if (!e.alive) continue;
      const kind = modelKind(e);
      if (!kind) continue;
      const def = unitDef(kind);
      seen.add(e.id);
      const x = e.px + (e.x - e.px) * alpha, y = e.py + (e.y - e.py) * alpha;
      let v = this.visuals.get(e.id);
      if (!v) { v = { born: time, phase: 0, move: 0, attack: -99, yaw: Math.atan2(e.dirX, -e.dirY), lastX: x, lastY: y, seed: ((e.id * 2654435761) >>> 0) / 4294967296, hit: -99 }; this.visuals.set(e.id, v); }
      // movement -> walk cycle
      const moved = Math.hypot(x - v.lastX, y - v.lastY);
      v.lastX = x; v.lastY = y;
      const speedNow = dt > 0 ? moved / dt : 0;
      v.move += ((speedNow > 0.15 ? 1 : 0) - v.move) * Math.min(1, dt * 6);
      // walk cycle advances with distance: one step (half cycle, pi) covers one
      // stride = 2 * leg length * sin(swing) in world units -> no foot sliding
      const g = def.gait;
      const scanned = this.scanned.get(kind);
      // leg length in the world: the scan's hip height, or the built model's leg
      const legWorld = scanned ? (scanned.scan.bones.legL?.[1] ?? 0.4) * scanHeight(scanned.scan, e.radius) : (g?.legLen ?? 0.5) * unitScale(kind, e.radius);
      const skinAnim = scanned?.scan.skin?.anim;
      const stride = skinAnim ? Math.max(0.05, skinAnim.stride * scanHeight(scanned!.scan, e.radius)) : g ? Math.max(0.05, 2 * legWorld * Math.sin(g.swing)) : 0.6;
      const prevPhase = v.phase;
      v.phase += (moved * Math.PI) / stride;
      // stomp shake for the titan on each footfall
      if (kind === 'mechTitan' && v.move > 0.5 && Math.floor((v.phase - Math.PI / 2) / Math.PI) !== Math.floor((prevPhase - Math.PI / 2) / Math.PI)) this.onStomp?.(x, y);
      // facing: walking direction, or the target while fighting
      let wantYaw = Math.atan2(e.dirX, -e.dirY);
      const target = e.targetId >= 0 ? sim.entity(e.targetId) : undefined;
      if (target && (v.move < 0.3 || e.kind === 'building')) wantYaw = Math.atan2(target.x - x, -(target.y - y));
      v.brassBellsCurrent=false;
      v.moonletCurrent=false;
      v.zeppelinCurrent=false;
      v.launchCurrent=false;
      v.snapPointValid=false;
      if(v.grandBrass&&time-v.grandBrass.time>2.78)v.grandBrass=undefined;
      if(v.grandBrass)wantYaw=Math.atan2(v.grandBrass.x,-v.grandBrass.y);
      // Face the existing canonical aim only on the exact uploaded scan. Never change sim directions.
      const breath = scanned?.scan.rexJawSocket && e.breathing
        ? sim.zones.find((z) => z.kind === 'breath' && z.owner === e.id) : undefined;
      if (breath?.aimX !== undefined && breath.aimY !== undefined) {
        wantYaw = Math.atan2(breath.aimX - x, -(breath.aimY - y));
      }
      v.rexMouthLive = !!breath;
      let dy = wantYaw - v.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const tightening = scanned?.scan.rexTailTurn && (breath || Math.abs(dy) > 0.82);
      if (tightening) {
        if ((v.rexTailHold ?? -1) <= time) v.rexTailStart = time;
        v.rexTailHold = time + 0.42;
      }
      // Let the pose begin to fold before the root makes its sharpest turn, not afterwards.
      const enteringCurl = tightening && time - (v.rexTailStart ?? -1) < 0.11;
      v.yaw += dy * Math.min(1, dt * (enteringCurl ? 6.5 : breath ? 14 : 10));
      // rigged units wind up before the blow: seconds until the sim's cooldown runs out (in range, standing)
      v.untilAttack = target && (v.move < 0.3 || e.kind === 'building') && !(e.frozen > 0 || e.stunned > 0) ? Math.max(0, e.cooldown - alpha) / TICK_RATE : Infinity;
      v.turn = (v.turn ?? 0) + ((dt > 0 ? (dy * Math.min(1, dt * 10)) / dt : 0) - (v.turn ?? 0)) * Math.min(1, dt * 4);

      // animation pose
      const st = this.state;
      // frozen / stunned troops hold still: their own animation clock stops
      const held = e.frozen > 0 || e.stunned > 0;
      v.animT = (v.animT ?? time) + (held ? 0 : dt);
      st.age = time - v.born; st.phase = v.phase; st.move = held ? 0 : v.move; st.attack = time - v.attack; st.time = v.animT; st.seed = v.seed;
      st.deploy = 1 - Math.min(1, e.deployTicks / 20); st.special = e.charging || !!e.riftMotion;
      // Skate Goblins kickflip over the water; Pogo Bot is mid-bounce
      const skating = !!e.fx.leap && !e.flying && inRiver(y) && !onBridge(x);
      const hopK = v.hop ? (time - v.hop.t) / 0.4 : 2;
      if (skating || hopK < 1) st.special = true;
      st.turn = v.turn ?? 0;
      st.dive = e.diving ? 1 - e.diving / DIVE_TICKS : 0;
      for (const k in this.poses) delete this.poses[k];
      def.anim(st, this.poses);
      const chargingSnap=kind==='titan' && e.snapUntil!==undefined;
      const snapping=kind==='titan' && v.snapRelease!==undefined && time-v.snapRelease<.46;
      const snapAge=chargingSnap?Math.max(0,TITAN_CHARGE_SECONDS-(e.snapUntil!-sim.tick-alpha)/TICK_RATE)
        :snapping?Math.max(0,time-v.snapRelease!):0;
      if(chargingSnap||snapping){
        this.poses.armL=titanGauntletPose(snapAge,snapping);
        Object.assign(this.poses,titanSnapDigits(snapAge,snapping));
      }
      // smooth blending between animations: the drawn pose eases towards this frame's pose
      if (!v.pose) { v.pose = {}; blendPose(v.pose, this.poses, 1); }
      else if (!held) blendPose(v.pose, this.poses, 1 - Math.exp(-dt * POSE_BLEND));
      for (const n in v.pose) this.poses[n] = v.pose[n];
      // turrets aim the whole head instead of the body
      let rootYaw = v.yaw;
      if (kind === 'turret' && !this.scanned.get(kind)?.scan.skin) { Object.assign(headPose, this.poses.head); headPose.ry = v.yaw; this.poses.head = headPose; rootYaw = 0; }

      // root transform: spawn drop (stretch, squash, overshoot), hover, hit knockback, scale
      const dr = ease.drop(st.age);
      const hover = hoverOf(kind);
      // Update E: giants and growing troops are drawn at their size (sized from the original radius)
      const scale = unitScale(kind, e.baseRadius ?? e.radius) * (e.scale ?? 1);
      const since = time - v.hit;
      const kb = since < 0.22 ? Math.sin((since / 0.22) * Math.PI) : 0;
      const kbDist = kb * Math.min(0.22, 0.08 + e.radius * 0.2) * (e.kind === 'building' ? 0 : 1);
      const land = dr.squash * (1 - kb * 0.06);
      tmpQ.setFromAxisAngle(UP, rootYaw);
      // hit-react: a quick flinch backwards (with the knockback)
      if (kb > 0 && e.kind !== 'building') tmpQ.multiply(flinchQ.setFromAxisAngle(X_AXIS, -kb * 0.22));
      // Tempest Dive: climb out of reach, then swoop down onto the target spot
      let bx = x, by = y, lift = 0;
      if (hopK < 1 && v.hop) { bx = v.hop.fx + (v.hop.x - v.hop.fx) * hopK; by = v.hop.fy + (v.hop.y - v.hop.fy) * hopK; lift = Math.sin(hopK * Math.PI) * 1.6; }
      if (skating) lift = 0.35;
      if (st.dive && e.diveX !== undefined && e.diveY !== undefined) {
        const k = st.dive, glide = k < 0.45 ? 0 : (k - 0.45) / 0.55;
        bx = x + (e.diveX - x) * glide * glide; by = y + (e.diveY - y) * glide * glide;
        lift = k < 0.45 ? 7 * Math.sin((k / 0.45) * (Math.PI / 2)) : 7 * (1 - glide * glide);
        rootYaw = Math.atan2(e.diveX - x, -(e.diveY - y));
      }
      // Only pose the authoritative burrow. The simulation already advances x/y along this route.
      if (e.riftMotion) {
        const m = e.riftMotion;
        rootYaw = Math.atan2(m.tx - m.x, -(m.ty - m.y));
        tmpQ.setFromAxisAngle(UP, rootYaw);
        const age = Math.max(0, sim.tick + alpha - m.start) / Math.max(1, m.end - m.start);
        lift -= age < 0.43 ? age * 0.44 : Math.sin(Math.PI * Math.min(1, (age - 0.43) / 0.57)) * 2.1;
      }
      const base = toWorldInto(baseV, bx - Math.sin(rootYaw) * kbDist, by + Math.cos(rootYaw) * kbDist, hover + dr.y + lift);
      const root = rootM.compose(base, tmpQ, tmpS.set(scale / land ** 0.5, scale * land, scale / land ** 0.5));
      (v.root ??= new THREE.Matrix4()).copy(root);
      v.kind = kind; v.team = colorOf(e.team); v.flying = e.flying;
      v.stormwake = kind==='stormWyrm' && e.card===kind && e.evolved===kind && !e.clone
        && sim.evolutionStatus(e.owner)?.equipped===kind;
      v.evolutionArmor = (kind === 'woollyMammoth' || kind === 'cyberYeti' || kind === 'streetBrawler') && e.card === kind
        && e.evolved === kind && !e.clone && sim.evolutionStatus(e.owner)?.equipped === kind ? kind : undefined;
      v.scrapBulwark = kind === 'scrapBot' && e.evolved === 'scrapBot'
        && wearsScrapBulwark(e.card, sim.evolutionStatus(e.owner)?.equipped ?? null, e.evolved, e.clone);

      // colour: hit flash / frozen / stunned / deploying
      tint.copy(WHITE);
      if (e.frozen > 0) tint.setRGB(0.6, 0.9, 1.5);
      else if (e.stunned > 0) tint.setRGB(1.25, 1.25, 1.1);
      if (e.lastHit < 2) tint.setRGB(2.2, 2.2, 2.2);
      if (e.deployTicks > 0) tint.multiplyScalar(0.75 + 0.25 * st.deploy);
      if (e.clone) tint.multiply(GHOST);
      // Ninja Frog in hiding: a dark, flickering shadow
      if (e.hidden && e.hidden > 0) tint.setRGB(0.18, 0.2, 0.32).multiplyScalar(0.8 + Math.sin(time * 9 + v.seed * 5) * 0.15);

      const list = this.kinds.get(kind)!;
      const cnt = counts.get(kind)!;
      const ct = colorOf(e.team);
      const rank = masteryUnitRank(e,this.masteryStars);
      v.starRank = e.card==='scrapBot'?rank:undefined;
      const popAt=kind==='lidLarcenists'?this.lidPops.get(e.id):undefined;
      const popAge=popAt===undefined?Infinity:time-popAt;
      if(popAt!==undefined&&popAge>.52)this.lidPops.delete(e.id);
      v.lidKey=kind==='lidLarcenists'?lidScanKey(e.id,!e.lidReady&&popAge>.52):undefined;
      const lid=v.lidKey?this.lidScans.get(v.lidKey):undefined;
      const sc = lid??this.pickMasteryScan(kind,v.starRank);
      if(kind==='titan'&&!sc){
        const p=v.snapPoint??=new THREE.Vector3();
        p.fromArray(TITAN_SNAP_POINT).applyMatrix4(poseMatrix(titanPivot,this.poses.armL,tmpM)).applyMatrix4(root);
        v.snapPointValid=true;
      }
      if (sc) {
        v.scanH = scanHeight(sc.scan, e.radius) / scale;
        if (sc.scan.skin) {
          // a building "walks" (its tracking loop) while it has a target
          const move = e.kind === 'building' ? (target && !held ? 1 : 0) : st.move;
          const charged = time - v.attack < 1.5 ? !!v.chargedBlow : e.charging;
          const titanClip=chargingSnap?'ability':snapping?'snap_release':null;
          const optionalMotion = titanClip && sc.scan.skin.anim.clips[titanClip] ? {clip:titanClip,t:snapAge} : kind === 'pogoBot' && hopK >= 0 && hopK < 1 && sc.scan.skin.anim.clips.hop_flight
            ? {clip:'hop_flight',t:hopK*clipSeconds(sc.scan.skin.anim,'hop_flight')}
            : kind === 'skateGoblins' && skating && sc.scan.skin.anim.clips.kickflip
              ? {clip:'kickflip',t:Math.max(0,Math.min(1,(e.team ? ARENA.riverMax-y : y-ARENA.riverMin)/(ARENA.riverMax-ARENA.riverMin)))*clipSeconds(sc.scan.skin.anim,'kickflip')}
              : null;
          const riftAnim = e.riftMotion
            ? Math.max(0, sim.tick + alpha - e.riftMotion.start) / TICK_RATE
            : v.riftImpact !== undefined && time - v.riftImpact < .35 ? 1.08 + (time - v.riftImpact) * 1.7 : null;
          this.writeSkin(sc, root, v.scanH, v, time, ct, e.id, optionalMotion ?? (riftAnim !== null && sc.scan.skin.anim.clips.ability ? { clip: 'ability', t: riftAnim } : lid && popAge<=.52 && sc.scan.skin.anim.clips.shield_pop ? {clip:'shield_pop',t:Math.max(0,popAge)} : v.grandBrass&&sc.scan.skin.anim.clips.ability ? {clip:'ability',t:Math.max(0,time-v.grandBrass.time)} : v.moonfallWindup!==undefined && time-v.moonfallWindup<.55 && sc.scan.skin.anim.clips.attack_alt ? {clip:'attack_alt',t:Math.max(0,time-v.moonfallWindup)} : v.externalAbility !== undefined && sc.scan.skin.anim.clips.ability && time - v.externalAbility < clipSeconds(sc.scan.skin.anim, 'ability') ? {clip:'ability',t:Math.max(0,time-v.externalAbility)} : chooseClip(sc.scan.skin.anim, { age: st.age, move, phase: v.phase, animT: v.animT, sinceAttack: time - v.attack, untilAttack: v.untilAttack ?? Infinity, attacks: v.attacks ?? 0, sinceHit: time - v.hit, charged })));
        } else this.writeScan(sc, kind, root, v.scanH, st.move, v, time, ct);
      }
      v.wasCharging = e.charging;
      const i = sc ? 0 : cnt[ct]++;
      for (const pm of sc ? [] : list) {
        const local = unitPartMatrix(pm.part,this.poses);
        const world = tmpM2.multiplyMatrices(root, local);
        setInst(pm.lit[ct], i, world); setInst(pm.glow[ct], i, world); setInst(pm.outline[ct], i, world);
      }
      const ground = toWorldInto(groundV, x, y, 0.02);
      // small units get a wider, bolder team ring so they stand out
      const small = SMALL_UNITS.has(kind);
      const r = e.radius * (small ? 1.5 : 1.15) * RING_SCALE;
      if (shadows < 240) { this.shadows.setMatrixAt(shadows++, tmpM.compose(ground, tmpQ.identity(), tmpS.set(r * (hover ? 0.8 : 1.1), 1, r * (hover ? 0.8 : 1.1)))); }
      if (rings < 240) {
        this.rings.setMatrixAt(rings, tmpM.compose(tmpV.copy(ground).setY(0.03), tmpQ.identity(), tmpS.set(r, 1, r)));
        this.rings.setColorAt(rings++, TEAM_COLORS[ct]);
      }
      if (rank && this.masteryPips && marks+rank<=MASTERY_MAX_PIPS) {
        const size=Math.min(.31,Math.max(.23,r*.28)), forward=viewer.team===0?1:-1;
        for(let i=0;i<rank;i++){
          tmpV.set(ground.x+(i-(rank-1)/2)*size*1.85,.07,ground.z+forward*(r+size*.8));
          this.masteryPips.setMatrixAt(marks++,tmpM.compose(tmpV,tmpQ.identity(),tmpS.set(size,1,size)));
        }
      }
      // Ultra: Mythic aura: a pulsing glow pool on the ground and sparks rising around the body
      const mc = MYTHIC_AURA[kind];
      if (mc && myth < 16) {
        const pr = r * (2.0 + Math.sin(time * 3 + v.seed * 6) * 0.15);
        this.mythGlow.setMatrixAt(myth, tmpM.compose(tmpV.copy(ground).setY(0.05), tmpQ.identity(), tmpS.set(pr, 1, pr)));
        this.mythGlow.setColorAt(myth++, mc);
        const h = (hover || 0) + 0.2;
        for (let k = 0; k < SPARKS_PER_MYTHIC && sparks < 16 * SPARKS_PER_MYTHIC; k++) {
          const ph = (time * 0.45 + k / SPARKS_PER_MYTHIC + v.seed) % 1; // 0..1 rise
          const ang = k * 2.4 + v.seed * 7 + time * 0.6;
          const rad = r * (0.75 + 0.35 * Math.sin(k * 1.7));
          const sz = Math.sin(ph * Math.PI) * (0.8 + 0.5 * ((k * 7) % 3) / 3) * Math.min(1.6, 0.5 + r * 0.6);
          tmpV.set(ground.x + Math.cos(ang) * rad, h + ph * (2.2 + r * 1.2), ground.z + Math.sin(ang) * rad);
          this.mythSparks.setMatrixAt(sparks, tmpM.compose(tmpV, tmpQ.setFromAxisAngle(UP, time * 3 + k), tmpS.set(sz, sz * 1.6, sz)));
          this.mythSparks.setColorAt(sparks++, mc);
        }
      }
      if (e.mods.length && auras < 238) {
        let best: keyof typeof RANK = 'rare';
        for (const id of e.mods) { const r = MOD_BY_ID[id]?.rarity; if (r && RANK[r] > RANK[best]) best = r; }
        // FxRenderer owns the new hollow UNSTOPPABLE halo. Other tiers
        // keep their old glows and all actual blue/red team rings are unchanged.
        if (best !== 'unstoppable') {
          const pulse = 1.35 + Math.sin(time * 4 + v.seed * 6) * 0.12;
          this.auras.setMatrixAt(auras, tmpM.compose(tmpV.copy(ground).setY(0.04), tmpQ.identity(), tmpS.set(r * pulse, 1, r * pulse)));
          this.auras.setColorAt(auras++, RARITY_COLOR[best]);
        }
      }
      // health bars are drawn by the HUD (crisp DOM, only once damaged)
    }
    // dying troops: flinch, topple sideways and sink / shrink away (a flyer drops)
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      const k = (time - d.t) / d.dur;
      if (k >= 1 || k < 0) { this.dying.splice(i, 1); continue; }
      const v = d.v, kind = v.kind!, ct = v.team!;
      const sk = (v.lidKey?this.lidScans.get(v.lidKey):undefined)??this.pickMasteryScan(kind,v.starRank);
      if(d.snap) {
        // Keep the last posed silhouette planted while the ash is carried off.
        // The erosion attribute is shared by the colour and outline hull.
        tint.setRGB(.94-k*.46,.92-k*.43,.89-k*.39);
        deathM.copy(v.root!);
        if(sk?.scan.skin && v.blend) {
          this.writeSkin(sk, deathM, v.scanH??1, v, time, ct, -1, {clip:v.blend.clip,t:0},k);
          continue;
        }
        for(const n in this.poses)delete this.poses[n];
        Object.assign(this.poses,d.pose);
        if(sk){
          this.writeScan(sk,kind,deathM,v.scanH??1,0,v,v.animT??time,ct,k);
          continue;
        }
        const index=counts.get(kind)![ct]++;
        for(const pm of this.kinds.get(kind)!){
          const world=tmpM2.multiplyMatrices(deathM,unitPartMatrix(pm.part,d.pose));
          setInst(pm.lit[ct],index,world,k);setInst(pm.glow[ct],index,world,k);setInst(pm.outline[ct],index,world,k);
        }
        continue;
      }
      if (sk?.scan.skin && d.dur !== DEATH_SECONDS) {
        // keyframed death: the clip plays out where it fell, then the body sinks away
        const since = time - d.t, sink = Math.max(0, since - (d.dur - SKIN_SINK)) / SKIN_SINK;
        // a flyer falls to the ground (no further), then sinks like the rest
        const drop = v.flying ? Math.min(since * since * 2, hoverOf(kind) / colY.setFromMatrixColumn(v.root!, 1).length()) : 0;
        deathM.copy(v.root!).multiply(tmpM2.makeTranslation(0, -drop - sink * sink * 0.9, 0));
        const flash = 1 + 1.2 * Math.max(0, 1 - since * 6);
        tint.setRGB(flash, flash, flash).multiplyScalar(1 - 0.35 * sink);
        this.writeSkin(sk, deathM, v.scanH ?? 1, v, time, ct, -1, { clip: 'death', t: since });
        continue;
      }
      const fall = k * k;
      const shrink = 1 - 0.75 * fall;
      deathR.makeRotationAxis(Z_AXIS, d.dir * fall * 1.2).premultiply(tmpM.makeRotationAxis(X_AXIS, -Math.sin(Math.min(1, k * 3) * Math.PI) * 0.25));
      deathM.copy(v.root!).multiply(tmpM2.makeTranslation(0, v.flying ? -fall * 2.5 : -fall * 0.4, 0)).multiply(deathR).multiply(tmpM.makeScale(shrink, shrink, shrink));
      const flash = 1 + 1.4 * Math.max(0, 1 - k * 4);
      tint.setRGB(flash, flash, flash).multiplyScalar(1 - 0.5 * fall);
      for (const n in this.poses) delete this.poses[n];
      Object.assign(this.poses, d.pose);
      const sc = this.pickMasteryScan(kind,v.starRank);
      if (sc) { this.writeScan(sc, kind, deathM, v.scanH ?? 1, 0, v, time, ct); continue; }
      const cnt = counts.get(kind)!;
      const idx = cnt[ct]++;
      for (const pm of this.kinds.get(kind)!) {
        const world = tmpM2.multiplyMatrices(deathM, unitPartMatrix(pm.part,this.poses));
        setInst(pm.lit[ct], idx, world); setInst(pm.glow[ct], idx, world); setInst(pm.outline[ct], idx, world);
      }
    }
    // write counts
    let scanned = 0;
    for (const sc of this.scanDrawOrder) {
      scanned += sc.n;
      const im = sc.si.mesh;
      const was = im.count;
      im.count = sc.n;
      im.visible = sc.n > 0;
      if (sc.si.outline) sc.si.outline.count = sc.n;
      if (sc.n > 0 || was > 0) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; commitPose(sc.si); }
      sc.n = 0;
    }
    // shadow budget: past SHADOW_UNITS troops the shadow pass would draw every one again
    let total = scanned;
    for (const c of counts.values()) total += c[0] + c[1];
    const crowded = total > UnitRenderer.SHADOW_UNITS;
    if (crowded !== this.crowded) { this.crowded = crowded; for (const m of this.casters) m.castShadow = !crowded; }
    for (const [kind, list] of this.kinds) {
      const cnt = counts.get(kind)!;
      for (let team = 0; team < 2; team++) {
        const n = cnt[team];
        for (const pm of list) { setCount(pm.lit[team], n); setCount(pm.glow[team], n); setCount(pm.outline[team], n); }
      }
    }
    setCount(this.shadows, shadows, true); setCount(this.rings, rings, true); setCount(this.auras, auras, true); setCount(this.mythGlow, myth, true); setCount(this.mythSparks, sparks, true);
    setCount(this.barBg, bars, true); setCount(this.barFill, bars, true);
    this.scrapBulwark?.end();
    this.stormwakeCrest?.end();
    for(const part of this.evolutionArmor.values())part.end(isAlternatePalette());
    setCount(this.masteryPips, marks, true);
    for (const id of this.visuals.keys()) if (!seen.has(id)) this.visuals.delete(id);
  }

  /** one scanned unit: instance transform (root + body bounce/lean/squash) and its bone pose */
  private writeScan(sc: { si: ScanInstances; scan: Scan; n: number }, kind: UnitModelKind, root: THREE.Matrix4, height: number, move: number, v: Visual, time: number, team: 0 | 1, erosion = 0) {
    const i = sc.n;
    if (i >= sc.si.max) return;
    sc.n++;
    // the code models are `height` units tall; scans are 1 tall
    const body = this.poses.body;
    const hip = sc.scan.bones.legL?.[1] ?? 0.4;
    tmpE.set(body?.rx ?? 0, body?.ry ?? 0, body?.rz ?? 0, 'YXZ');
    tmpQ.setFromEuler(tmpE);
    const s = body?.s ?? 1;
    tmpS.set((body?.sx ?? 1) * s, (body?.sy ?? 1) * s, (body?.sz ?? 1) * s);
    // T(pivot + offset) * R * S * T(-pivot), offsets converted to the scan's units
    const local = tmpM.compose(tmpV.set((body?.px ?? 0) / height, hip + (body?.py ?? 0) / height, (body?.pz ?? 0) / height), tmpQ, tmpS).multiply(tmpM2.makeTranslation(0, -hip, 0));
    const world = rootScanM.multiplyMatrices(root, scaleM.makeScale(height, height, height)).multiply(local);
    sc.si.mesh.setMatrixAt(i, world);
    if (i === 0 && sc.si.outlineWidth) sc.si.outlineWidth.value = (OUTLINE_WIDTH * 1.2) / height;
    sc.si.mesh.setColorAt(i, tint);
    snapDissolveAt(sc.si.mesh,i,erosion);
    const rig = sc.scan.rig;
    const stormwake = kind==='stormWyrm' && !!v.stormwake;
    const rotor = rig === 'drone' ? time * 26 : stormwake?1:0;
    const wiggle = rig === 'alien' ? v.phase * 2.2 + time * 9 : rig === 'goo' ? time * 4.5 + v.seed * 10 : 0;
    const amt = rig === 'alien' ? 0.35 + move : rig === 'goo' ? 0.55 + 0.45 * move : 0;
    packPose(sc.si.pose, i, this.poses, team, rotor, wiggle, amt);
    if(stormwake && !erosion)this.stormwakeCrest?.write(world,this.poses,team,tint);
  }

  /** one rigged unit: plain root transform (the clip holds every body motion) + its clip rows */
  /** Reactor Rex's plate glow per unit id (0..1 fill height), e.g. FxRenderer.plateGlow; merged with
   *  anything set through setRexPlateGlow(id, ...) */
  plateGlow: ReadonlyMap<number, number> | null = null;

  snapDustPoint(id:number) {
    const v=this.visuals.get(id);
    if(!v?.root||!v.kind)return undefined;
    return new THREE.Vector3(0,unitDef(v.kind).height*.61,0).applyMatrix4(v.root);
  }

  snapGauntlet(id:number) {
    const v=this.visuals.get(id);
    return v?.snapPointValid?v.snapPoint:undefined;
  }

  atomicBreathMouth(id: number): THREE.Vector3 | undefined {
    const v = this.visuals.get(id);
    return v?.rexMouthLive ? v.rexMouth : undefined;
  }

  private pickMasteryScan(kind:UnitModelKind,rank:MasteryRank|undefined){
    return (kind==='scrapBot'&&rank?this.starScans.get(rank):undefined)??this.scanned.get(kind);
  }

  brassBell(id:number,bell:BrassBell,out:THREE.Vector3){
    const v=this.visuals.get(id);
    if(!v?.brassBellsCurrent||!v.brassBells)return false;
    out.copy(v.brassBells[bell]);return true;
  }

  projectileMuzzle(id: number) {
    const v = this.visuals.get(id);
    return v?.launchCurrent ? v.launchPoint : undefined;
  }

  zeppelinMuzzle(id: number) {
    const v = this.visuals.get(id);
    return v?.zeppelinCurrent ? v.zeppelinPoint : undefined;
  }

  moonletTip(id:number) {
    const v=this.visuals.get(id);
    return v?.moonletCurrent ? v.moonletPoint : undefined;
  }

  noteMoonfallWindup(id:number, time:number) {
    const v=this.visuals.get(id);
    if(v)v.moonfallWindup=time;
  }

  private writeSkin(sc: { si: ScanInstances; scan: Scan; n: number }, root: THREE.Matrix4, height: number, v: Visual, time: number, team: 0 | 1, id: number, pick: { clip: string; t: number }, erosion?:number) {
    const i = sc.n;
    if (i >= sc.si.max) return;
    sc.n++;
    const anim = sc.scan.skin!.anim;
    sc.si.mesh.setMatrixAt(i, rootScanM.multiplyMatrices(root, scaleM.makeScale(height, height, height)));
    if (i === 0 && sc.si.outlineWidth) sc.si.outlineWidth.value = (OUTLINE_WIDTH * 1.2) / height;
    sc.si.mesh.setColorAt(i, tint);
    snapDissolveAt(sc.si.mesh,i,erosion??0);
    const b = (v.blend ??= { clip: pick.clip, row: 0, prevRow: 0, since: -9 });
    const turn = id > 0 && sc.scan.rexTailTurn && (v.rexTailHold ?? -1) > time ? `turn:${pick.clip}` : '';
    if (turn && anim.clips[turn]) pick.clip = turn;
    const kPrev = erosion===undefined?stepBlend(b, anim, pick, time):0;
    const jaw = sc.scan.rexJawSocket, skin = sc.scan.skin!;
    if (id > 0 && v.rexMouthLive && jaw) {
      sampleRexJaw(v.rexMouth ??= new THREE.Vector3(),
        skin.tex.image.data as Float32Array, skin.bones, jaw.bone, jaw.point, b.row, b.prevRow, kPrev)
        .applyMatrix4(rootScanM);
    }
    const snap=sc.scan.snapSocket;
    if(id>0&&snap){
      v.snapPointValid=brassPose.project(v.snapPoint??=new THREE.Vector3(),{index:snap.bone,point:snap.point},{
        rootScanM,data:skin.tex.image.data as Float32Array,bones:skin.bones,row:b.row,previous:b.prevRow,previousWeight:kPrev,
      });
    }
    const moon=sc.scan.moonletSocket;
    if(id>0&&moon){
      sampleRexJaw(v.moonletPoint??=new THREE.Vector3(),skin.tex.image.data as Float32Array,
        skin.bones,moon.bone,moon.point,b.row,b.prevRow,kPrev).applyMatrix4(rootScanM);
      v.moonletCurrent=true;
    }
    // Shared live and death clip path: exact same transform and pose values sent to the stock mesh.
    if (erosion===undefined && v.scrapBulwark && skin.scrapBulwarkBone != null) {
      this.scrapBulwark?.write(rootScanM, team, skin.tex.image.data as Float32Array,
        skin.bones, skin.scrapBulwarkBone, b.row, b.prevRow, kPrev, tint);
    }
    if(erosion===undefined && v.evolutionArmor && skin.evolutionArmor?.card===v.evolutionArmor){
      this.evolutionArmor.get(v.evolutionArmor)?.write(rootScanM,team,skin.tex.image.data as Float32Array,
        skin.bones,skin.evolutionArmor.bones,b.row,b.prevRow,kPrev,tint);
    }
    if(id>0&&v.grandBrass&&sc.scan.kind==='theGrandBrass'){
      const bindings=brassSockets.find(b0=>b0.file===sc.scan.sourceFile&&b0.bytes===sc.scan.bytes);
      if(bindings?.sockets.length===3){
        const positions=v.brassBells??=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
        const pose={rootScanM,data:skin.tex.image.data as Float32Array,bones:skin.bones,row:b.row,previous:b.prevRow,previousWeight:kPrev};
        v.brassBellsCurrent=bindings.sockets.every((socket,j)=>brassPose.project(positions[j]!,socket,pose));
      }
    }
    const launcher = sc.scan.launchSocket;
    if (id > 0 && launcher) {
      v.launchCurrent = brassPose.project(v.launchPoint ??= new THREE.Vector3(), { index: launcher.bone, point: launcher.point }, {
        rootScanM, data: skin.tex.image.data as Float32Array, bones: skin.bones,
        row: b.row, previous: b.prevRow, previousWeight: kPrev,
      });
    }
    const zap = sc.scan.zeppelinSocket;
    if (id > 0 && zap && v.zeppelinAt !== undefined && time - v.zeppelinAt < .24) {
      const out = v.zeppelinPoint ??= new THREE.Vector3();
      v.zeppelinCurrent = brassPose.project(out, {index:zap.bone,point:zap.point}, {
        rootScanM, data:skin.tex.image.data as Float32Array,
        bones:skin.bones,row:b.row,previous:b.prevRow,previousWeight:kPrev,
      });
    }
    let plate: PlateGlow | undefined;
    if (sc.si.plates) {
      const set = rexPlateGlow.get(id), fx = this.plateGlow?.get(id) ?? 0;
      plate = set && set.charge >= fx ? set : fx > 0 ? { charge: fx, intensity: 1 } : undefined;
    }
    packSkin(sc.si.pose, i, b.row, b.prevRow, kPrev, team, plate);
    if(id>0&&moon&&this.moonletDetached?.(id))setMoonletDetached(sc.si.pose,i);
  }

  private updateTower(e: Entity, sim: Simulation, time: number, dt: number) {
    const tv = this.towers.get(e.id);
    if (!tv) return;
    if (!e.alive) {
      if (tv.fellAt < 0) {
        // Ultra: the tower collapses (sinks, leans, the top tips over) before the rubble is left
        tv.fellAt = time;
        tv.rubble.visible = true;
        tv.rubble.scale.setScalar(0.01);
      }
      if (!tv.destroyed) {
        const t = Math.min(1, (time - tv.fellAt) / 1.4);
        const ease = t * t;
        const lean = (e.id % 2 ? 1 : -1);
        if (tv.themed) {
          tv.stock.visible = !tv.themed.show(tv.themedLiveStage);
          tv.themed.fall(ease, lean);
        }
        let i = 0;
        for (const [name, p] of tv.parts) {
          if (name.startsWith('crack')) { p.visible = true; continue; }
          const k = 0.6 + (i++ % 3) * 0.25;
          p.position.y = (p.userData.y0 ??= p.position.y) - ease * (p.userData.y0 * 0.75 + 1.2) * k;
          p.rotation.z = lean * ease * 0.5 * k;
          p.rotation.x = ease * 0.25 * (k - 0.8);
        }
        if (tv.scan) tv.scan.mesh.scale.set(1, 1 - ease * 0.85, 1);
        tv.group.position.x = (tv.group.userData.x0 ??= tv.group.position.x) + Math.sin(time * 60) * 0.04 * (1 - t); // rumble
        tv.rubble.scale.setScalar(Math.max(0.01, Math.min(1, (t - 0.3) / 0.6)));
        if (t >= 1) {
          tv.destroyed = true;
          for (const p of tv.parts.values()) p.visible = false;
          if (tv.scan) tv.scan.mesh.visible = false;
          tv.rubble.scale.setScalar(1);
          tv.group.position.x = tv.group.userData.x0 ?? tv.group.position.x;
        }
      }
      if (tv.destroyed && tv.themed) {
        tv.stock.visible = !tv.themed.show('rubble');
        tv.themed.stand();
      }
      return;
    }
    // damage stages: cracks at 2/3 and 1/3 health
    const hpf = e.hp / e.maxHp;
    const c1 = tv.parts.get('crack1'), c2 = tv.parts.get('crack2');
    if (c1) c1.visible = hpf < 0.67;
    if (c2) c2.visible = hpf < 0.34;
    // team flags flutter
    for (const n of ['flagL', 'flagR']) {
      const f = tv.parts.get(n);
      if (f) { f.rotation.y = Math.sin(time * 3.2 + e.id + n.length) * 0.22; f.rotation.z = Math.sin(time * 2.1 + e.id) * 0.03; }
    }
    const disabled = e.disabled > 0;
    const core = tv.parts.get('core');
    if (core) {
      const pulse = 1 + Math.sin(time * 3 + e.id) * 0.04;
      core.scale.set(pulse, 1, pulse);
      core.visible = !disabled || Math.floor(time * 12) % 2 === 0;
    }
    const ring = tv.parts.get('ring');
    if (ring) { ring.rotation.y = time * 0.9; ring.position.y = 4.45 + Math.sin(time * 2) * 0.05; }
    const dish = tv.parts.get('dish');
    if (dish) dish.rotation.y = Math.sin(time * 0.4 + e.id) * 0.7;
    // aim at the current target, recoil when firing
    const target = e.targetId >= 0 ? sim.entity(e.targetId) : undefined;
    if (tv.themed) {
      tv.themedLiveStage = towerArtStage(e.hp, e.maxHp);
      tv.stock.visible = !tv.themed.show(tv.themedLiveStage);
      tv.themed.stand();
      const yaw = target ? Math.atan2(target.x - e.x, -(target.y - e.y)) - tv.group.rotation.y : null;
      const since = time - tv.lastShot;
      const recoil = since < 0.25 ? Math.sin((since / 0.25) * Math.PI) * 0.12 : 0;
      tv.themed.pose(yaw, dt, recoil, e.frozen > 0, disabled && Math.floor(time * 12) % 2 === 0);
    }
    const head = tv.parts.get('head');
    if (head) {
      let want = tv.aim;
      if (target) want = Math.atan2(target.x - e.x, -(target.y - e.y)) - tv.group.rotation.y;
      let d = want - tv.aim;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      tv.aim += d * Math.min(1, dt * 8);
      head.rotation.y = tv.aim;
      const since = time - tv.lastShot;
      const recoil = since < 0.25 ? Math.sin((since / 0.25) * Math.PI) * 0.22 : 0;
      head.position.set(-Math.sin(tv.aim) * recoil, 2.4, -Math.cos(tv.aim) * recoil);
    }
    if (tv.scan) {
      // scanned tower: the head (split off in the pipeline) aims at the target and recoils
      let want = tv.aim;
      if (target) want = Math.atan2(target.x - e.x, -(target.y - e.y)) - tv.group.rotation.y;
      let d = want - tv.aim;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      tv.aim += d * Math.min(1, dt * 8);
      const since = time - tv.lastShot;
      const recoil = since < 0.25 ? Math.sin((since / 0.25) * Math.PI) * 0.05 : 0;
      for (const k in this.poses) delete this.poses[k];
      this.poses.head = { ry: tv.aim, pz: -recoil };
      packPose(tv.scan.pose, 0, this.poses, tv.team, 0, 0, 0);
      commitPose(tv.scan);
      // damage stages (the cartoon towers show cracks): the scanned tower looks scorched at 2/3 and 1/3 health
      tint.copy(WHITE).multiplyScalar(hpf < 0.34 ? 0.68 : hpf < 0.67 ? 0.84 : 1);
      if (e.frozen > 0) tint.setRGB(0.6, 0.9, 1.5);
      if (disabled && Math.floor(time * 12) % 2 === 0) tint.setRGB(0.55, 0.55, 0.6);
      tv.scan.mesh.setColorAt(0, tint);
      if (tv.scan.mesh.instanceColor) tv.scan.mesh.instanceColor.needsUpdate = true;
    }
    // frozen look
    const frozen = e.frozen > 0;
    tv.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.frozen !== frozen) o.userData.frozen = frozen; });
  }

  /** debris palette + death style for a dead unit (FX layer uses this) */
  static deathInfo(e: { card: Entity['card']; variant: Entity['variant'] }) {
    const kind = modelKind(e);
    if (!kind) return null;
    const d = unitDef(kind);
    return { colors: d.debris.map((c) => (c === 'panel' ? C.panel : c)), style: d.death };
  }

  dispose() {
    this.disposed = true;
    this.scrapBulwark?.dispose();
    this.scrapBulwark = null;
    this.stormwakeCrest?.dispose();
    this.stormwakeCrest=undefined;
    for(const part of this.evolutionArmor.values())part.dispose();
    this.evolutionArmor.clear();
    for (const list of this.kinds.values()) for (const pm of list) for (const im of [...pm.lit, ...pm.glow, ...pm.outline]) if (im) this.scene.remove(im);
    for (const im of [this.shadows, this.rings, this.auras, this.barBg, this.barFill]) this.scene.remove(im);
    for (const t of this.towers.values()) { t.themed?.dispose(); this.scene.remove(t.group); }
    if(this.masteryPips){
      this.scene.remove(this.masteryPips);
      this.masteryPips.geometry.dispose();
      (this.masteryPips.material as THREE.Material).dispose();
      this.masteryPips.dispose();
    }
    this.towerArt?.dispose();
    for (const item of this.skinResources) item.dispose();
    for (const sc of this.scanDrawOrder) this.scene.remove(sc.si.mesh);
    for (const sc of this.starScans.values()) {
      for(const mesh of [sc.si.mesh,sc.si.outline]){
        if(!mesh)continue;
        const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
        for(const m of materials)m.dispose();
        mesh.dispose();
      }
      sc.scan.map.dispose();
    }
    this.starScans.clear();this.scanDrawOrder.length=0;
  }
}
