// The optimised 3D models in public/models: the scans (scripts/build-models.mjs), the artist's
// rigged units (scripts/pack-astra-units.mjs) and the procedural Blender models of the GOD cards
// (tools/blender + scripts/pack-blender-models.mjs). Both levels of detail, inside their triangle
// budgets (docs/art-specs.md), small, and rigged.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = new URL('../../public/models/', import.meta.url);
type Level = { file: string; tris: number; bytes: number; rig: Record<string, number[]>; bones?: number };
type Entry = {
  lazy?: boolean;
  rig: string; sourceBytes: number; high: Level; low: Level; pipeline?: string; heightK?: number; sharedRig?: boolean;
  anim?: { fps: number; stride: number; impact: number; impactAlt?: number; altUse?: string; clips: Record<string, { frames: number; loop: boolean }> };
};
const manifest = JSON.parse(readFileSync(new URL('manifest.json', DIR), 'utf8')) as Record<string, Entry>;

// ---- scans (Tripo, auto-rigged) ----
const BUDGET: Record<string, [number, number]> = {
  hacker: [10500, 4400], raptorRider: [12600, 5500],
  alienSwarm: [3150, 1300], gooMonster: [8400, 3300], sideTower: [16800, 6600], mainTower: [18900, 7700],
  stormWyrm: [18900, 7350],
};
const scans = Object.entries(manifest).filter(([, m]) => m.pipeline === undefined);

describe('scanned models', () => {
  it('the stock scans, two levels of detail each, inside their budgets', () => {
    expect(scans.map(([k]) => k).sort()).toEqual(Object.keys(BUDGET).sort());
    for (const [kind, m] of scans) {
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(m[lv].file, DIR);
        expect(existsSync(f), `${kind} ${lv}`).toBe(true);
        expect(statSync(f).size).toBe(m[lv].bytes);
      }
      expect(m.high.tris).toBeLessThanOrEqual(BUDGET[kind][0]);
      expect(m.low.tris).toBeLessThanOrEqual(BUDGET[kind][1]);
      expect(m.low.tris).toBeLessThan(m.high.tris);
      // much smaller than the 3-4 MB sources
      expect(m.high.bytes).toBeLessThan(m.sourceBytes / 6);
      expect(m.low.bytes).toBeLessThan(m.high.bytes);
    }
  });
  it('humanoids have legs, arms and a head; the raptor a tail; towers an aiming head', () => {
    expect(Object.keys(manifest.hacker.high.rig).sort()).toEqual(['armL', 'armR', 'head', 'legL', 'legR']);
    expect(Object.keys(manifest.raptorRider.high.rig).sort()).toEqual(['head', 'legL', 'legR', 'tail']);
    for (const k of ['sideTower', 'mainTower']) expect(Object.keys(manifest[k].high.rig)).toEqual(['head']);
    // pivots are inside the normalised model (height 1, facing +Z)
    for (const [, m] of scans) for (const p of Object.values(m.high.rig)) { expect(p[1]).toBeGreaterThanOrEqual(0); expect(p[1]).toBeLessThanOrEqual(1); }
  });
});

// ---- Astra's rigged units ----
/** docs/art-specs.md triangle budgets (high / low) */
const CLASS = { troop: [10000, 4000], swarm: [3000, 1200], medium: [12000, 5000], giant: [16000, 6000] } as const;
const ASTRA_CLASS: Record<string, keyof typeof CLASS> = {
  riftjawLeviathan: 'giant', pinballPunk: 'troop', grudgeGorilla: 'troop', wreckingDuchess: 'medium', mimicMuncher: 'troop', boomerangBakery: 'medium',
  mechTitan: 'giant', scrapBot: 'troop', laserDrone: 'troop', streetBrawler: 'troop', turret: 'medium', teslaCoil: 'medium', cyberYeti: 'giant',
  junkGolem: 'giant', voidColossus: 'giant', ravenQueen: 'medium', mechaShark: 'troop', ninjaFrog: 'troop', boomBox: 'medium',
  woollyMammoth: 'giant', thunderRhino: 'medium', mushroomMob: 'swarm', mirrorKnight: 'troop', snowballRoller: 'troop', lanternGhost: 'troop',
};
/** known overages, reported to the artist: the Thunder Rhino's high model is 12,580 triangles
 *  (4.8% over the 12,000 mount budget; art-specs allows ~5% for a Mythic / heavy unit) */
const OVER: Record<string, number> = { thunderRhino: 12580 };
const astra = Object.entries(manifest).filter(([, m]) => m.pipeline === 'astra' && !m.lazy);
const roster = JSON.parse(readFileSync(new URL('../../art-astra/review/roster/roster-assets.json', import.meta.url), 'utf8')) as { models: { id: string; selection: string }[] };

describe("Astra's rigged units (art-astra/units)", () => {
  it('exactly the units the roster review approved for new art', () => {
    const approved = roster.models.filter((m) => m.selection === 'art').map((m) => m.id).sort();
    expect(astra.map(([k]) => k).sort()).toEqual(approved);
    expect(Object.keys(ASTRA_CLASS).sort()).toEqual(approved);
  });
  it('both levels of detail, inside the art-spec budgets, small', () => {
    for (const [kind, m] of astra) {
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(m[lv].file, DIR);
        expect(existsSync(f), `${kind} ${lv}`).toBe(true);
        expect(statSync(f).size, `${kind} ${lv}`).toBe(m[lv].bytes);
      }
      const [hi, lo] = CLASS[ASTRA_CLASS[kind]];
      expect(m.high.tris, kind).toBeLessThanOrEqual(OVER[kind] ?? hi);
      expect(m.low.tris, kind).toBeLessThanOrEqual(lo);
      expect(m.low.tris, kind).toBeLessThan(m.high.tris);
      // a skeleton, skin weights and 6-7 clips ride along: a fixed cap rather than a share of the source
      expect(m.high.bytes, kind).toBeLessThan(800_000);
      expect(m.low.bytes, kind).toBeLessThan(400_000);
      expect(m.low.bytes, kind).toBeLessThan(m.high.bytes);
    }
  });
  it('each has a skeleton shared by both levels, every clip, a contact moment and its on-screen height', () => {
    for (const [kind, m] of astra) {
      expect(m.rig, kind).toBe('skinned');
      expect(m.sharedRig, kind).toBe(true);
      expect(m.high.bones, kind).toBeGreaterThan(3);
      const a = m.anim!;
      expect(Object.keys(a.clips), kind).toEqual(expect.arrayContaining(['attack', 'death', 'deploy', 'hit', 'idle', 'walk']));
      expect(a.clips.idle.loop && a.clips.walk.loop && !a.clips.death.loop && !a.clips.attack.loop, kind).toBe(true);
      expect(a.stride, kind).toBeGreaterThanOrEqual(0);
      expect(a.impact, kind).toBeGreaterThan(0.1);
      expect(a.impact, kind).toBeLessThan((a.clips.attack.frames - 1) / a.fps);
      if (a.altUse) { expect(a.clips.attack_alt, kind).toBeDefined(); expect(a.impactAlt!, kind).toBeLessThan((a.clips.attack_alt.frames - 1) / a.fps); }
      expect(m.heightK, kind).toBeGreaterThan(0.5);
      expect(m.heightK, kind).toBeLessThan(2.5);
    }
  });
  it('the README contact frames are used where Astra gave them', () => {
    expect(manifest.mechTitan.anim!.impact).toBeCloseTo(15 / 30);
    expect(manifest.mechTitan.heightK).toBeCloseTo(1.5519643193, 8);
    expect(manifest.cyberYeti.anim!.impact).toBeCloseTo(14 / 30);
    expect(manifest.streetBrawler.anim!.impact).toBeCloseTo(9 / 30);
    expect(manifest.scrapBot.anim!.stride).toBe(0.14);
    expect(manifest.thunderRhino.anim!.altUse).toBe('charge');
  });
});

const FRONTIER_CLASS: Record<string,keyof typeof CLASS> = {
  sabreTooth:'troop', jetpackChimp:'troop', graffitiKid:'troop',
  skateGoblins:'swarm', fireflyDrones:'swarm', pogoBot:'troop', rocketKid:'troop',
  sneakquake:'troop', beehive:'medium', bubbleCannon:'medium', bumperworks:'medium', whistleworks:'medium',
  bellhopBehemoth:'medium', mutinyMoon:'medium', jetRinkCourier:'troop',
  theGrandBrass:'giant', zeppelinZapper:'medium', phoenix:'giant', titan:'giant',
};
for (const side of ['Left','Center','Right']) for (const state of ['Shield','Spent'])
  FRONTIER_CLASS['lidLarcenists'+side+state]='swarm';
const frontier = Object.entries(manifest).filter(([,m])=>m.lazy);
type Glb = {
  nodes: {name: string; skin?: number; mesh?: number}[];
  skins: {joints: number[]; inverseBindMatrices?: number}[];
  meshes: {primitives: {mode?: number; indices?: number; attributes: Record<string,number>}[]}[];
  accessors: {count:number; min?:number[]; max?:number[]}[];
  animations: {name:string}[];
};
describe('selected frontier battle models',()=>{
  it('keeps every explicitly budgeted variant within real GLB geometry and byte limits',()=>{
    expect(frontier.map(([id])=>id).sort()).toEqual(Object.keys(FRONTIER_CLASS).sort());
    for(const [kind,m] of frontier){
      const budget=CLASS[FRONTIER_CLASS[kind]];
      const joints: string[][]=[];
      const building=kind==='whistleworks'||kind==='bumperworks';
      for(const [i,tier] of (['high','low'] as const).entries()){
        const mesh=m[tier],b=readFileSync(new URL(mesh.file,DIR));
        expect(b.subarray(0,4).toString(),kind).toBe('glTF');
        expect(b.length,kind).toBe(mesh.bytes);
        expect(b.length,kind).toBeLessThan(i===0?800_000:400_000);
        const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()) as Glb;
        const actor=g.nodes.find(o=>o.skin!==undefined&&o.mesh!==undefined)!;
        const skin=g.skins[actor.skin!]!;
        const actual=g.meshes[actor.mesh!].primitives.reduce((n,p)=>{
          expect(p.mode ?? 4,kind).toBe(4);
          expect(p.attributes.JOINTS_0,kind).toBeTypeOf('number');
          expect(p.attributes.WEIGHTS_0,kind).toBeTypeOf('number');
          return n+g.accessors[p.indices??p.attributes.POSITION].count/3;
        },0);
        expect(actual,kind).toBe(mesh.tris);
        expect(actual,kind).toBeLessThanOrEqual(budget[i]);
        expect(skin.inverseBindMatrices,kind).toBeTypeOf('number');
        const jointNames=skin.joints.map(j=>g.nodes[j].name);
        expect(new Set(jointNames).size,kind).toBe(mesh.bones);
        expect(jointNames.length,kind).toBeGreaterThanOrEqual(building?2:4);
        joints.push(jointNames);
        const clips=['attack','death','deploy','hit','idle',...(building?['attack_alt']:['walk'])];
        expect(g.animations.map(a=>a.name),kind).toEqual(expect.arrayContaining(clips));
        const pos=g.accessors[g.meshes[actor.mesh!].primitives[0].attributes.POSITION];
        expect(pos.max![1],kind).toBeGreaterThan(0.9);
        expect(pos.max![1],kind).toBeLessThanOrEqual(1.05);
      }
      expect(joints[0],kind).toEqual(joints[1]);
      expect(m.low.tris,kind).toBeLessThan(m.high.tris);
      expect(m.low.bytes,kind).toBeLessThan(m.high.bytes);
      expect(m.rig,kind).toBe('skinned');
      expect(m.sharedRig,kind).toBe(true);
      expect(m.anim!.impact,kind).toBeGreaterThan(0.1);
      expect(m.anim!.impact,kind).toBeLessThan((m.anim!.clips.attack.frames-1)/m.anim!.fps);
      if(m.heightK!==undefined){
        expect(m.heightK,kind).toBeGreaterThan(0.5);
        expect(m.heightK,kind).toBeLessThan(2.5);
      }
    }
  });
});

// ---- the GOD cards' procedural Blender models ----
/** per card: [high, low] triangle budget */
const BLENDER_BUDGET: Record<string, [number, number]> = { reactorRex: [16000, 6000] };
const blender = Object.entries(manifest).filter(([, m]) => m.pipeline === 'blender');

describe('procedural Blender models (GOD cards)', () => {
  it('exactly the GOD cards, both levels inside their budgets, small', () => {
    expect(blender.map(([k]) => k).sort()).toEqual(Object.keys(BLENDER_BUDGET).sort());
    for (const [kind, m] of blender) {
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(m[lv].file, DIR);
        expect(existsSync(f), `${kind} ${lv}`).toBe(true);
        expect(statSync(f).size, `${kind} ${lv}`).toBe(m[lv].bytes);
      }
      expect(m.high.tris, kind).toBeLessThanOrEqual(BLENDER_BUDGET[kind][0]);
      expect(m.low.tris, kind).toBeLessThanOrEqual(BLENDER_BUDGET[kind][1]);
      expect(m.low.tris, kind).toBeLessThan(m.high.tris);
      expect(m.high.bytes, kind).toBeLessThan(1_000_000);
      expect(m.low.bytes, kind).toBeLessThan(m.high.bytes);
    }
  });
  it('a shared skeleton, every clip (the stomp both ways), a contact moment and its on-screen height', () => {
    for (const [kind, m] of blender) {
      expect(m.rig, kind).toBe('skinned');
      expect(m.sharedRig, kind).toBe(true);
      expect(m.high.bones, kind).toBeGreaterThan(3);
      const a = m.anim!;
      expect(Object.keys(a.clips), kind).toEqual(expect.arrayContaining(['attack', 'attack_alt', 'death', 'deploy', 'hit', 'idle', 'walk']));
      expect(a.clips.idle.loop && a.clips.walk.loop && !a.clips.death.loop && !a.clips.attack.loop, kind).toBe(true);
      expect(a.stride, kind).toBeGreaterThan(0);
      expect(a.impact, kind).toBeGreaterThan(0.1);
      expect(a.impact, kind).toBeLessThan((a.clips.attack.frames - 1) / a.fps);
      expect(a.altUse, kind).toBe('alternate');
      expect(a.impactAlt!, kind).toBeLessThan((a.clips.attack_alt.frames - 1) / a.fps);
      expect(m.heightK, kind).toBeGreaterThan(0.5);
      expect(m.heightK, kind).toBeLessThan(2.5);
    }
  });
  it('Reactor Rex is drawn about as big as the Void Colossus', () => {
    // footprint radius 1.3 vs 1.25 (chaos-core): the same drawn height within 5%
    const rex = 1.3 * manifest.reactorRex.heightK!, vc = 1.25 * manifest.voidColossus.heightK!;
    expect(Math.abs(rex / vc - 1)).toBeLessThan(0.05);
  });
});

// Third-party models must keep the same compact renderer contract as the rest of the roster.
const refreshed: Record<string, keyof typeof CLASS> = {
  teslaCoil:'medium', boomBox:'medium', beehive:'medium', boomerangBakery:'medium', bumperworks:'medium', whistleworks:'medium', bubbleCannon:'medium',
  skateGoblins:'swarm', fireflyDrones:'swarm', pogoBot:'troop', rocketKid:'troop', ninjaFrog:'troop', jetRinkCourier:'troop',
  sabreTooth:'troop', jetpackChimp:'troop', sneakquake:'troop', snowballRoller:'troop', graffitiKid:'troop', mechaShark:'troop',
  phoenix:'giant', riftjawLeviathan:'giant',
  theGrandBrass:'giant', mechTitan:'giant', thunderRhino:'medium', mirrorKnight:'troop',
  wreckingDuchess:'medium', mutinyMoon:'medium', woollyMammoth:'giant', grudgeGorilla:'troop',
  zeppelinZapper:'medium', bellhopBehemoth:'medium',
};
describe('licensed model refresh', () => {
  it('loads one skinned primitive per LOD, with the same named joints and combat clips', () => {
    const ids = new Set((JSON.parse(readFileSync(new URL('../models/model-credits.json', import.meta.url),'utf8')) as
      {cardId:string;kind:string}[]).filter(row => row.kind === 'model').map(row => row.cardId));
    for (const [card, size] of Object.entries(refreshed)) {
      expect(ids.has(card), card).toBe(true);
      const entry = manifest[card];
      expect(entry.sharedRig, card).toBe(true);
      const joints: string[][] = [];
      for (const [i, level] of (['high','low'] as const).entries()) {
        const file = entry[level], b = readFileSync(new URL(file.file, DIR));
        expect(b.length, card).toBe(file.bytes);
        expect(b.length, card).toBeLessThan(i === 0 ? 800_000 : 400_000);
        const g = JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()) as Glb;
        const node = g.nodes.find(n => n.mesh !== undefined && n.skin !== undefined)!;
        expect(g.skins, card).toHaveLength(1);
        const boneNames = g.skins[node.skin!].joints.map(id => g.nodes[id].name);
        joints.push(boneNames);
        expect(boneNames.length, card).toBeLessThanOrEqual(24);
        const { primitives } = g.meshes[node.mesh!];
        expect(primitives, card).toHaveLength(1);
        const p = primitives[0];
        for (const key of ['POSITION','NORMAL','JOINTS_0','WEIGHTS_0','TEXCOORD_0','_MAT']) expect(p.attributes[key],card).toBeTypeOf('number');
        expect(g.accessors[p.indices!].count / 3, card).toBe(file.tris);
        expect(file.tris, card).toBeLessThanOrEqual(CLASS[size][i]);
        expect(g.animations.map(a => a.name), card).toEqual(expect.arrayContaining(['idle','walk','attack','hit','death','deploy']));
      }
      expect(joints[0],card).toEqual(joints[1]);
    }
  });
});

it('both Zeppelin LODs carry the actual discharge attachment under their emitter joint', () => {
  const points: unknown[] = [];
  for (const tier of ['high','low'] as const) {
    const info = manifest.zeppelinZapper[tier];
    const b = readFileSync(new URL(info.file,DIR));
    const g = JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()) as Glb & {
      nodes: {name:string;children?:number[];translation?:number[]}[];
    };
    const marker = g.nodes.findIndex(n=>n.name==='FX_Discharge_Tip');
    const emitter = g.nodes.findIndex(n=>n.name==='emitter');
    expect(marker).toBeGreaterThanOrEqual(0);
    expect(emitter).toBeGreaterThanOrEqual(0);
    expect(g.skins[0].joints).toContain(emitter);
    expect(g.nodes[emitter].children).toContain(marker);
    expect(g.nodes[marker].translation?.every(Number.isFinite)).toBe(true);
    points.push(g.nodes[marker].translation);
  }
  expect(points[0]).toEqual(points[1]);
});

it('licensed projectile props expose the same real rig attachment in both LODs', () => {
  for (const [id, marker, bone] of [
    ['graffitiKid', 'FX_Spray_Nozzle', 'can'],
    ['rocketKid', 'FX_Rocket_Snout', 'rocket'],
    ['fireflyDrones', 'FX_Firefly_Emitter', 'visor'],
    ['ninjaFrog', 'FX_Tongue_Origin', 'jaw'],
    ['teslaCoil', 'FX_Electric_Crown', 'crown'],
    ['boomBox', 'FX_Speaker_L', 'driverL'],
    ['boomBox', 'FX_Speaker_R', 'driverR'],
    ['beehive', 'FX_Bee_Door', 'case'],
    ['boomerangBakery', 'FX_Cookie_Mouth', 'case'],
    ['bumperworks', 'FX_Rebound_Bumper', 'sign'],
    ['whistleworks', 'FX_Whistle_Mouth', 'sign'],
    ['bubbleCannon', 'FX_Foam_Outflow', 'sign'],
    ['jetpackChimp', 'FX_Thruster_L', 'pack'],
    ['jetpackChimp', 'FX_Thruster_R', 'pack'],
    ['mechaShark', 'FX_Shark_Bite', 'jaw'],
  ]) {
    const positions: unknown[] = [];
    for (const tier of ['high','low'] as const) {
      const f = manifest[id][tier];
      const b = readFileSync(new URL(f.file, DIR));
      const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as Glb & {
        nodes: {name:string;children?:number[];translation?:number[]}[];
      };
      const child = g.nodes.findIndex(v => v.name === marker);
      const parent = g.nodes.findIndex(v => v.name === bone);
      expect(child, id).toBeGreaterThanOrEqual(0);
      expect(g.skins[0].joints, id).toContain(parent);
      expect(g.nodes[parent].children, id).toContain(child);
      expect(g.nodes[child].translation?.every(Number.isFinite), id).toBe(true);
      positions.push(g.nodes[child].translation);
    }
    expect(positions[0], id).toEqual(positions[1]);
  }
});
