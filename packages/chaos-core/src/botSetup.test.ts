import { NEXT_CARD_IDS, NEXT_ARENA_CARDS } from './expansionNextCatalogue';
import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS, deckProblem, registerCard, type CardDef, type CardId } from './balance';
import { BOT_TIERS, TOP_TROPHIES, TUTORIAL_SKILL, type BotSkill } from './botTiers';
import {
  botCardPool, botLevelMean, botPlayerLevel, botSkillFor, buildBotDeck, hitsAir, isBuilding, isCheap, isSpell, isWinCon, makeBotOpponent, rollBotLevels,
} from './botSetup';
import { ARENAS } from './economy';
import { Rng } from './rng';

const ARENA_TROPHIES = BOT_TIERS.map((_, i) => [ARENAS[i].trophies, (i+1<BOT_TIERS.length?ARENAS[i+1].trophies:TOP_TROPHIES)-1]);

describe('bot decks', () => {
  it('are always legal and sensible, built only from cards unlocked at the arena', () => {
    for (let arena = 0; arena < ARENAS.length; arena++) {
      const pool = botCardPool(arena);
      let buildings = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const { deck } = buildBotDeck(arena, new Rng(seed * 2654435761));
        expect(deckProblem(deck), deck.join()).toBeNull();
        for (const c of deck) expect(pool, `${c} at ${ARENAS[arena].name}`).toContain(c);
        expect(deck.some(isWinCon), `win condition: ${deck}`).toBe(true);
        expect(deck.some(hitsAir), `anti-air: ${deck}`).toBe(true);
        expect(deck.some(isSpell), `spell: ${deck}`).toBe(true);
        expect(deck.filter(isCheap).length, `cheap cards: ${deck}`).toBeGreaterThanOrEqual(2);
        expect(deck.filter((c) => CARDS[c].rarity === 'mythic').length).toBeLessThanOrEqual(1);
        expect(deck.filter((c) => CARDS[c].rarity === 'god').length).toBeLessThanOrEqual(1);
        if (deck.some(isBuilding)) buildings++;
      }
      // "usually a building"
      expect(buildings / 300, ARENAS[arena].name).toBeGreaterThan(0.6);
    }
  });

  it('never use a Mythic below the arena where it unlocks', () => {
    for (let arena = 0; arena < ARENAS.length; arena++) {
      const unlocked = ARENAS.slice(0, arena + 1).flatMap((a) => a.cards);
      for (let seed = 1; seed <= 200; seed++) {
        for (const c of buildBotDeck(arena, new Rng(seed)).deck) if (CARDS[c].rarity === 'mythic') expect(unlocked).toContain(c);
      }
    }
    // Sunny Park and Neon Rooftop have no Mythic at all
    expect(botCardPool(0).some((c) => CARDS[c].rarity === 'mythic')).toBe(false);
    expect(botCardPool(1).some((c) => CARDS[c].rarity === 'mythic')).toBe(false);
  });

  it('a GOD card (not tied to an arena) only shows up at the final calibrated bot tier, at most one', () => {
    const god: CardDef = {
      id: 'testGodBot' as CardId, name: 'Test God', cost: 9, kind: 'unit', rarity: 'god', unique: true, icon: '', description: '',
      unit: { hp: 6000, damage: 400, hitSpeed: 1.6, speed: 0.75, range: 1.1, sight: 7, radius: 0.95, targets: 'ground' }, modifiers: [],
    } as unknown as CardDef;
    registerCard(god);
    try {
      for (let a = 0; a < BOT_TIERS.length - 1; a++) expect(botCardPool(a)).not.toContain(god.id);
      for(let a=BOT_TIERS.length-1;a<ARENAS.length;a++)expect(botCardPool(a)).toContain(god.id);
      let seen = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const deck = buildBotDeck(BOT_TIERS.length - 1, new Rng(seed)).deck;
        expect(deckProblem(deck)).toBeNull();
        if (deck.includes(god.id)) seen++;
      }
      expect(seen).toBeGreaterThan(10);
    } finally {
      delete (CARDS as Record<string, unknown>)[god.id];
      CARD_IDS.splice(CARD_IDS.indexOf(god.id), 1);
    }
  });

  it('are random every match, and sometimes themed', () => {
    const seen = new Set<string>(), themes = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const b = buildBotDeck(3, new Rng(seed));
      seen.add([...b.deck].sort().join());
      themes.add(b.archetype);
    }
    expect(seen.size).toBeGreaterThan(30);
    expect([...themes].sort()).toEqual(['bait', 'balanced', 'control', 'heavy', 'swarm']);
  });
});

describe('bot levels', () => {
  it('stay inside each arena\'s range and rise with trophies', () => {
    BOT_TIERS.forEach((tier, i) => {
      const [from, to] = ARENA_TROPHIES[i];
      for (const trophies of [from, Math.round((from + to) / 2), to]) {
        for (let seed = 1; seed <= 100; seed++) {
          const rng = new Rng(seed);
          const deck = buildBotDeck(i, rng).deck;
          for (const l of Object.values(rollBotLevels(deck, trophies, rng))) {
            expect(l).toBeGreaterThanOrEqual(tier.levels[0]);
            expect(l).toBeLessThanOrEqual(tier.levels[1]);
          }
        }
      }
      expect(botLevelMean(to)).toBeGreaterThan(botLevelMean(from));
    });
    // the ranges asked for: Sunny 1-3, Neon 2-4, Junkyard 3-6, Alien 5-8, Lab 7-10
    expect(BOT_TIERS.map((t) => t.levels)).toEqual([[1, 3], [2, 4], [3, 6], [5, 8], [7, 10]]);
  });

  it('are rolled per card, not copied: the same bot can have different levels on different cards', () => {
    let mixed = 0;
    for (let seed = 1; seed <= 50; seed++) if (new Set(Object.values(makeBotOpponent(2750, seed).levels)).size > 1) mixed++;
    expect(mixed).toBeGreaterThan(40);
  });

  it('player (tower) level comes from trophies', () => {
    expect(botPlayerLevel(0)).toBe(1);
    expect(botPlayerLevel(4999)).toBe(14);
    let last = 0;
    for (let t = 0; t <= 5000; t += 50) { expect(botPlayerLevel(t)).toBeGreaterThanOrEqual(last); last = botPlayerLevel(t); }
  });
});

describe('bot skill', () => {
  it('slides smoothly inside each arena, from its start to its end values', () => {
    BOT_TIERS.forEach((tier, i) => {
      const [from, to] = ARENA_TROPHIES[i];
      expect(botSkillFor(from)).toEqual(tier.start);
      const mid = botSkillFor(Math.round((from + to + 1) / 2));
      for (const k of Object.keys(tier.start) as Array<keyof BotSkill>) {
        const lo = Math.min(tier.start[k], tier.end[k]), hi = Math.max(tier.start[k], tier.end[k]);
        expect(mid[k]).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(mid[k]).toBeLessThanOrEqual(hi + 1e-9);
      }
      // a small step in trophies is a small step in skill (no jumps inside an arena)
      const a = botSkillFor(from + 100), b = botSkillFor(from + 110);
      expect(Math.abs(a.period - b.period)).toBeLessThan(1);
    });
  });

  it('gets sharper arena by arena', () => {
    const at = ARENA_TROPHIES.map(([f, t]) => botSkillFor(Math.round((f + t) / 2)));
    for (let i = 1; i < at.length; i++) {
      expect(at[i].period).toBeLessThan(at[i - 1].period);
      expect(at[i].sloppiness).toBeLessThanOrEqual(at[i - 1].sloppiness);
      expect(at[i].counter).toBeGreaterThanOrEqual(at[i - 1].counter);
    }
    // only the higher arenas punish and use abilities readily
    expect(at[0].punish).toBe(0);
    expect(at[4].punish).toBeGreaterThan(0.5);
    expect(at[3].ability).toBeGreaterThan(0.9);
  });
});

describe('the whole opponent', () => {
  it('is the same for the same seed (deterministic) and different for another', () => {
    expect(makeBotOpponent(1234, 42)).toEqual(makeBotOpponent(1234, 42));
    const others = new Set(Array.from({ length: 20 }, (_, s) => JSON.stringify(makeBotOpponent(1234, s))));
    expect(others.size).toBe(20);
  });

  it('has a fun name and a trophy count near the player\'s', () => {
    for (let s = 0; s < 50; s++) {
      const b = makeBotOpponent(1500, s);
      expect(b.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
      expect(Math.abs(b.trophies - 1500)).toBeLessThanOrEqual(40);
    }
    expect(makeBotOpponent(5, 3).trophies).toBeGreaterThanOrEqual(0);
  });

  it('tutorial bots stay easy: softest skill, level 1 cards and towers', () => {
    const b = makeBotOpponent(0, 7, { tutorial: true });
    expect(b.skill).toEqual(TUTORIAL_SKILL);
    expect(new Set(Object.values(b.levels))).toEqual(new Set([1]));
    expect(b.playerLevel).toBe(1);
    expect(TUTORIAL_SKILL.period).toBeGreaterThan(BOT_TIERS[0].start.period);
  });
});

it('adds new cards to bot decks in frontier arenas, without changing the calibrated five pools',()=>{
  for(let a=0;a<BOT_TIERS.length;a++) {
    expect(botCardPool(a).some(c=>NEXT_CARD_IDS.some(id=>id===c))).toBe(false);
  }
  for(const [card,unlock] of NEXT_ARENA_CARDS) {
    const debut=Math.max(unlock,BOT_TIERS.length);
    expect(botCardPool(debut-1)).not.toContain(card);
    expect(botCardPool(debut)).toContain(card);
  }
});

it('keeps deterministic calibrated skill at all frontier unlocks while using the local card pool',()=>{
  for(const seed of [1,42,0xa0b246,0xffffffff]){
    const calibrated=makeBotOpponent(TOP_TROPHIES,seed);
    for(const arena of ARENAS.slice(BOT_TIERS.length)){
      for(const trophies of [arena.trophies-1,arena.trophies,arena.trophies+1]){
        const high=makeBotOpponent(trophies,seed);
        expect(high).toEqual(makeBotOpponent(trophies,seed));
        expect(high).toMatchObject({name:calibrated.name,skill:calibrated.skill,label:calibrated.label,playerLevel:calibrated.playerLevel});
        expect(high.deck.every(card=>ARENAS.filter(a=>a.trophies<=trophies).some(a=>a.cards.includes(card))
          || CARDS[card].rarity==='god')).toBe(true);
        expect(deckProblem(high.deck)).toBeNull();
      }
    }
  }
});
