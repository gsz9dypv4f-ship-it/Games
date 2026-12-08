// The roster review (art-astra/review/roster, PR #89) chose, for each originally released unit card, either
// Astra's new rigged model ('art') or the existing one ('stock'). This pins every choice to the
// runtime source the renderer actually uses, so no selected card silently falls back to an old
// scan or the built-in model, and no stock card is swapped.
//  - the renderer draws a card with the scan whose manifest key is its model kind
//    (UnitRenderer: scans.get(kind)); a kind without one uses the built-in (code) model
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS } from '@games/chaos-core';
import { CARD_MODEL, DECK_ONLY_MODEL_IDS, FRONTIER_MODEL_IDS, modelKind, UNIT_MODELS } from '../models';

const DIR = new URL('../../public/models/', import.meta.url);
type Level = { file: string; tris: number; bytes: number; bones?: number };
type Entry = { lazy?: boolean; pipeline?: string; rig: string; high: Level; low: Level; anim?: { clips: Record<string, unknown> } };
const manifest = JSON.parse(readFileSync(new URL('manifest.json', DIR), 'utf8')) as Record<string, Entry>;
const roster = JSON.parse(readFileSync(new URL('../../art-astra/review/roster/roster-assets.json', import.meta.url), 'utf8')) as {
  models: { id: string; selection: 'art' | 'stock'; path?: string }[];
};

type Source = 'astra' | 'blender' | 'scan' | 'built-in';
/** the runtime source for a card, exactly as the renderer resolves it */
function sourceOf(card: string): Source {
  const kind = modelKind({ card: card as never, variant: undefined } as never);
  if (!kind) throw new Error(`${card} has no unit model`);
  const m = manifest[kind];
  return !m ? 'built-in' : m.pipeline === 'astra' ? 'astra' : m.pipeline === 'blender' ? 'blender' : 'scan';
}

/** All 43 modeled cards: 25 approved rigs and 18 stock choices. */
const EXPECTED: Record<string, Source> = {
  // selected (art)
  mechTitan: 'astra', scrapBot: 'astra', laserDrone: 'astra', streetBrawler: 'astra', turret: 'astra', teslaCoil: 'astra', cyberYeti: 'astra',
  junkGolem: 'astra', voidColossus: 'astra', ravenQueen: 'astra', mechaShark: 'astra', ninjaFrog: 'astra', boomBox: 'astra',
  woollyMammoth: 'astra', thunderRhino: 'astra', mushroomMob: 'astra', mirrorKnight: 'astra', snowballRoller: 'astra', lanternGhost: 'astra',
  phoenix: 'astra', octoOverlord: 'built-in',
  sabreTooth: 'astra', jetpackChimp: 'astra', graffitiKid: 'astra',
  skateGoblins: 'astra', fireflyDrones: 'astra', pogoBot: 'astra', rocketKid: 'astra', beehive: 'astra', bubbleCannon: 'astra',
  // kept (stock): scans
  alienSwarm: 'scan', hacker: 'scan', raptorRider: 'scan', gooMonster: 'scan', stormWyrm: 'scan',
};

// Preview model refreshes intentionally override these historical stock choices.
const REFRESHED_STOCK = new Set(['phoenix', 'sabreTooth', 'jetpackChimp', 'graffitiKid', 'skateGoblins', 'fireflyDrones', 'pogoBot', 'rocketKid', 'beehive', 'bubbleCannon']);

describe('roster choices and its selected expansion models', () => {
  it('cover every unit card the roster lists, 25 authored and 18 kept', () => {
    expect(roster.models).toHaveLength(43);
    expect(roster.models.filter((m) => m.selection === 'art')).toHaveLength(25);
    expect(roster.models.filter((m) => m.selection === 'stock')).toHaveLength(18);
    const ids = new Set(Object.keys(CARDS));
    for (const m of roster.models) {
      expect(ids.has(m.id), m.id).toBe(true);
      expect(CARD_MODEL[m.id as keyof typeof CARD_MODEL], m.id).toBe(m.id);
      expect(m.id in UNIT_MODELS, m.id).toBe(true);
    }
  });

  it('each card resolves to its chosen source', () => {
    const got: Record<string, Source> = {};
    for (const m of roster.models) got[m.id] = sourceOf(m.id);
    const want: Record<string, Source> = {};
    for (const m of roster.models) want[m.id] = EXPECTED[m.id] ?? (m.selection === 'art' ? 'astra' : 'built-in');
    expect(got).toEqual(want);
    // and the table agrees with the review's decisions
    for (const m of roster.models) expect(got[m.id] === 'astra', m.id).toBe(m.selection === 'art' || REFRESHED_STOCK.has(m.id));
  });

  it('defers the replacement GLBs without removing stock fallbacks for undecked roster units', () => {
    for (const id of ['skateGoblins', 'pogoBot', 'rocketKid', 'fireflyDrones', 'beehive', 'bubbleCannon'] as const) {
      expect(FRONTIER_MODEL_IDS.has(id), id).toBe(true);
      expect(DECK_ONLY_MODEL_IDS.has(id), id).toBe(false);
      expect(manifest[id].lazy, id).toBe(true);
      expect(UNIT_MODELS[id], id).toBeDefined();
    }
  });

  it('no selected card can fall back: both levels shipped, skinned, every clip', () => {
    for (const m of roster.models.filter((r) => r.selection === 'art' || REFRESHED_STOCK.has(r.id))) {
      const e = manifest[m.id];
      expect(e.rig, m.id).toBe('skinned');
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(e[lv].file, DIR);
        expect(existsSync(f), `${m.id} ${lv}`).toBe(true);
        expect(statSync(f).size, `${m.id} ${lv}`).toBe(e[lv].bytes);
        expect(e[lv].bones ?? 0, `${m.id} ${lv}`).toBeGreaterThan(3);
      }
      expect(Object.keys(e.anim!.clips), m.id).toEqual(expect.arrayContaining(['idle', 'walk', 'attack', 'hit', 'death', 'deploy']));
    }
  });
});

// GOD cards are not part of the roster review: each has its own model, built procedurally in
// Blender (tools/blender, scripts/pack-blender-models.mjs), plus a code-built fallback
const GOD_EXPECTED: Record<string, Source> = { reactorRex: 'blender' };

describe('GOD card models', () => {
  it('each resolves to its own rigged model, with a code-built fallback', () => {
    for (const [card, src] of Object.entries(GOD_EXPECTED)) {
      expect(card in CARDS, card).toBe(true);
      expect(CARD_MODEL[card as keyof typeof CARD_MODEL], card).toBe(card);
      expect(card in UNIT_MODELS, card).toBe(true);
      expect(sourceOf(card), card).toBe(src);
      const e = manifest[card];
      expect(e.rig, card).toBe('skinned');
      for (const lv of ['high', 'low'] as const) {
        const f = new URL(e[lv].file, DIR);
        expect(existsSync(f), `${card} ${lv}`).toBe(true);
        expect(statSync(f).size, `${card} ${lv}`).toBe(e[lv].bytes);
        expect(e[lv].bones ?? 0, `${card} ${lv}`).toBeGreaterThan(3);
      }
      expect(Object.keys(e.anim!.clips), card).toEqual(expect.arrayContaining(['idle', 'walk', 'attack', 'attack_alt', 'hit', 'death', 'deploy']));
    }
  });
});
