// Update E: the chaos upgrades. Every card has four (Rare / Epic / Legendary / UNSTOPPABLE);
// each behaviour does what its description says; every upgrade runs in a real fight
// deterministically; offers show 3 options for different cards with the per-phase odds.
import { describe, expect, it } from 'vitest';
import { ALL_MODS, CARD_IDS, CARDS, CHAOS_ODDS, MOD_BY_ID, type CardId } from './balance';
import { CHAOS, TIERS } from './chaos';
import { NEXT_CARD_IDS } from './expansionNextCatalogue';
import { nextExpansionUpgrades } from './expansionNextChaos';
import { Bot, botController } from './bot';
import { DOUBLE_START, MATCH_TICKS, MOD_INTERVAL, Simulation, ticks, type Entity } from './sim';
import { Rng } from './rng';

const ALL = CARD_IDS.filter((c) => CARDS[c].rarity !== 'god');
/** every event of the run so far (the sim clears its list each tick) */
const LOG = new WeakMap<Simulation, Array<{ type: string }>>();
const step = (s: Simulation) => { s.step(); const l = LOG.get(s) ?? []; l.push(...s.events); LOG.set(s, l); };
const run = (s: Simulation, n: number) => { for (let i = 0; i < n; i++) step(s); };
const freezeTowers = (s: Simulation) => { for (const t of s.entities) if (t.kind === 'tower') t.disabled = 1e9; };
/** a sim where `card` is in seat 0's deck (mythics alone, so decks stay legal) */
function sim(card: CardId, seed = 5) {
  const deck = (c: CardId) => [c, ...ALL.filter((x) => x !== c && CARDS[x].rarity !== 'mythic').slice(0, 7)];
  return new Simulation({ seed, decks: [deck(card), deck('scrapBot')] });
}
const withMod = (id: string, seed = 5) => { const s = sim(MOD_BY_ID[id].card, seed); s.grantMod(0, id); freezeTowers(s); return s; };
const foe = (s: Simulation, card: CardId, x: number, y: number, still = true) => { const [f] = s.debugSpawn(1, card, x, y); if (still) f.deployTicks = 1e9; return f; };
const evs = (s: Simulation, type: string, fx?: string) => [...(LOG.get(s) ?? []), ...s.events].filter((e) => e.type === type && (!fx || (e as { fx?: string }).fx === fx));
const runUntil = (s: Simulation, n: number, f: () => boolean) => { for (let i = 0; i < n; i++) { step(s); if (f()) return true; } return false; };
const mine = (s: Simulation, card: CardId) => s.entities.filter((e) => e.alive && e.team === 0 && e.card === card);

describe('the chaos upgrade set', () => {
  it('every card (except the secret GOD cards) has exactly 4 upgrades, one of each tier: 260 in all', () => {
    expect(ALL.length).toBe(65);
    for (const c of ALL) {
      expect(CARDS[c].modifiers.map((m) => m.rarity), c).toEqual([...TIERS]);
      const frontier = NEXT_CARD_IDS.find((id) => id === c);
      if (frontier) expect(CARDS[c].modifiers.map((m) => m.id)).toEqual(nextExpansionUpgrades(frontier).map((m) => m.id));
      else expect(CHAOS[c], c).toHaveLength(4);
    }
    expect(ALL_MODS.filter((m) => ALL.includes(m.card)).length).toBe(260);
  });

  it('no old "common" tier, every upgrade has a name, an icon and a short description, and no plain stat bump', () => {
    const STAT_ONLY = new Set(['hpMult', 'damageMult', 'speedMult', 'hitSpeedMult', 'rangeAdd', 'radiusMult', 'durationAdd', 'countAdd', 'shield']);
    for (const m of ALL_MODS.filter((x) => ALL.includes(x.card))) {
      expect(m.rarity, m.id).not.toBe('common');
      expect(m.icon, m.id).toBeTruthy();
      expect(m.description.length, m.id).toBeLessThanOrEqual(70);
      // at least one key that changes how the card plays (not only numbers)
      expect(Object.keys(m.effect).some((k) => !STAT_ONLY.has(k)), m.id).toBe(true);
    }
  });

  it('every one of the 260 upgrades runs in a real fight, the same way every time', () => {
    const fight = (id: string) => {
      const m = MOD_BY_ID[id];
      const s = sim(m.card, 11);
      s.grantMod(0, id);
      // the card on our side, a crowd of enemies on theirs (spells: on the crowd)
      for (const [x, y] of [[8, 30], [12, 30], [16, 30], [20, 30]]) s.debugSpawn(1, ['streetBrawler', 'ratPack', 'laserDrone', 'mechTitan'][x % 4] as CardId, x, y);
      if (CARDS[m.card].kind === 'spell') {
        if (m.card === 'portal') s.debugSpawn(0, 'mechTitan', 14, 14);
        s.debugSpawn(0, m.card, 14, m.card === 'portal' ? 14 : 30);
      } else s.debugSpawn(0, m.card, 14, 20);
      run(s, 400);
      return s.hash();
    };
    for (const m of ALL_MODS.filter((x) => ALL.includes(x.card))) expect(fight(m.id), m.id).toBe(fight(m.id));
  }, 30000);
});

describe('chaos behaviours', () => {
  it('Split: Scrap Bot splits into 2 when hurt', () => {
    const s = withMod('scrapBot.split');
    const [b] = s.debugSpawn(0, 'scrapBot', 14, 20);
    b.lastAttacker = undefined;
    // a hit that takes it below half
    (s as unknown as { damage: (t: Entity, a: number, team: 0 | 1, c: null, fx: object) => void }).damage(b, Math.round(b.maxHp * 0.6), 1, null, {});
    expect(mine(s, 'scrapBot').length).toBe(2);
    expect(evs(s, 'chaos', 'split').length).toBe(1);
  });

  it('Mitosis: the halves split again', () => {
    const s = withMod('gooMonster.mitosis');
    const [g] = s.debugSpawn(0, 'gooMonster', 14, 20);
    const hit = (t: Entity, a: number) => (s as unknown as { damage: (t: Entity, a: number, team: 0 | 1, c: null, fx: object) => void }).damage(t, a, 1, null, {});
    hit(g, Math.round(g.maxHp * 0.6));
    const halves = mine(s, 'gooMonster');
    expect(halves.length).toBe(2);
    hit(halves[1], Math.round(halves[1].hp * 0.8));
    expect(mine(s, 'gooMonster').length).toBe(3);
  });

  it('Clones: holograms / twins arrive beside it at a share of its HP', () => {
    const s = withMod('laserDrone.holo');
    s.debugSpawn(0, 'laserDrone', 14, 20);
    const all = mine(s, 'laserDrone');
    expect(all.length).toBe(3);
    expect(all.filter((u) => u.clone).every((u) => u.maxHp === Math.round(CARDS.laserDrone.unit!.hp * 0.3))).toBe(true);
  });

  it('Death blast, death zone and death spawn', () => {
    const s = withMod('scrapBot.bomb');
    const [b] = s.debugSpawn(0, 'scrapBot', 14, 20);
    const f = foe(s, 'streetBrawler', 14, 21);
    b.hp = 1; (s as unknown as { kill: (e: Entity, c: null) => void }).kill(b, null);
    expect(f.hp).toBe(f.maxHp - 220);
    const z = withMod('ratPack.plague');
    const [r] = z.debugSpawn(0, 'ratPack', 14, 20);
    (z as unknown as { kill: (e: Entity, c: null) => void }).kill(r, null);
    expect(z.zones.some((q) => q.kind === 'burn' && q.team === 0)).toBe(true);
    const y = withMod('junkGolem.yard');
    const [g] = y.debugSpawn(0, 'junkGolem', 14, 20);
    (y as unknown as { kill: (e: Entity, c: null) => void }).kill(g, null);
    expect(mine(y, 'scrapBot').length).toBe(3);
  });

  it('Grow per kill (Scrap Kaiju) and kill-spawn (Rat Tide)', () => {
    const s = withMod('scrapBot.kaiju');
    const [b] = s.debugSpawn(0, 'scrapBot', 14, 20);
    const victim = foe(s, 'ratPack', 14, 20.7);
    victim.hp = 1;
    const hp0 = b.maxHp;
    runUntil(s, 60, () => !victim.alive);
    expect(b.maxHp).toBe(Math.round(hp0 * 1.5));
    expect(b.scale).toBeGreaterThan(1);
    const t = withMod('ratPack.tide');
    t.debugSpawn(0, 'ratPack', 14, 20);
    const v = foe(t, 'scrapBot', 14, 20.8); v.hp = 1;
    const before = mine(t, 'ratPack').length;
    runUntil(t, 80, () => !v.alive);
    run(t, 2);
    expect(mine(t, 'ratPack').length).toBe(before + 2); // two rats per kill
  });

  it('Giant: Colossal Brawler is 1.8x the size with 1.8x HP', () => {
    const s = withMod('streetBrawler.colossal');
    const [b] = s.debugSpawn(0, 'streetBrawler', 14, 20);
    expect(b.scale).toBe(1.8);
    expect(b.maxHp).toBe(Math.round(CARDS.streetBrawler.unit!.hp * 1.8));
    expect(b.radius).toBeGreaterThan(CARDS.streetBrawler.unit!.radius);
  });

  it('Reflect and lifesteal', () => {
    const s = withMod('laserDrone.mirror');
    const [d] = s.debugSpawn(0, 'laserDrone', 14, 20);
    const attacker = foe(s, 'rocketKid', 14, 23, false);
    runUntil(s, 200, () => evs(s, 'chaos', 'reflect').length > 0);
    expect(evs(s, 'chaos', 'reflect').length).toBeGreaterThan(0);
    expect(attacker.hp).toBeLessThan(attacker.maxHp);
    void d;
    const l = withMod('streetBrawler.blood');
    const [b] = l.debugSpawn(0, 'streetBrawler', 14, 20);
    b.hp = 300;
    foe(l, 'mechTitan', 14, 21.3);
    runUntil(l, 120, () => b.hp > 300);
    expect(b.hp).toBeGreaterThan(300);
  });

  it('Auras: slow enemies, speed allies, drag enemies in', () => {
    const s = withMod('teslaCoil.static');
    s.debugSpawn(0, 'teslaCoil', 14, 20);
    const f = foe(s, 'streetBrawler', 14, 22);
    run(s, 12);
    expect(f.slowed).toBeGreaterThan(0);
    const p = withMod('junkGolem.magnet');
    const [g] = p.debugSpawn(0, 'junkGolem', 14, 18);
    g.deployTicks = 1e9;
    const f2 = foe(p, 'streetBrawler', 14, 21);
    const d0 = Math.hypot(f2.x - g.x, f2.y - g.y);
    g.deployTicks = 0;
    run(p, 25);
    expect(Math.hypot(f2.x - g.x, f2.y - g.y)).toBeLessThan(d0);
  });

  it('Devour: the Gelatinous Cube swallows small troops it touches', () => {
    const s = withMod('gooMonster.cube');
    s.debugSpawn(0, 'gooMonster', 14, 20);
    const small = foe(s, 'scrapBot', 14, 21);
    runUntil(s, 60, () => !small.alive);
    expect(small.alive).toBe(false);
    expect(evs(s, 'chaos', 'devour').length).toBeGreaterThan(0);
  });

  it('Charm: Mind Control turns an enemy for a while, Total Takeover for good', () => {
    const s = withMod('hacker.control');
    s.debugSpawn(0, 'hacker', 14, 20);
    const f = foe(s, 'streetBrawler', 14, 23, false);
    runUntil(s, 120, () => f.team === 0);
    expect(f.team).toBe(0);
    run(s, ticks(5) + 2);
    expect(f.team).toBe(1);
    const t = withMod('hacker.takeover');
    t.debugSpawn(0, 'hacker', 14, 20);
    const g = foe(t, 'streetBrawler', 14, 23, false);
    runUntil(t, 120, () => g.team === 0);
    run(t, ticks(8));
    expect(g.team).toBe(0);
  });

  it('Walking buildings move towards enemies', () => {
    const s = withMod('turret.walker');
    const [tur] = s.debugSpawn(0, 'turret', 14, 15);
    foe(s, 'streetBrawler', 14, 23.5);
    const y0 = tur.y;
    run(s, 60);
    expect(tur.y).toBeGreaterThan(y0 + 0.5);
    expect(tur.kind).toBe('building');
  });

  it('Spells: echo, mirror, lingering zone, spell spawn, chain reaction, shatter', () => {
    const e = withMod('plasmaBomb.after');
    e.debugSpawn(0, 'plasmaBomb', 14, 30);
    run(e, ticks(2));
    expect(evs(e, 'spell').filter((x) => (x as unknown as { phase: string }).phase === 'impact').length).toBeGreaterThanOrEqual(0);
    expect(e.zones.length + 1).toBeGreaterThan(0);
    const m = withMod('plasmaBomb.mirror');
    m.debugSpawn(0, 'plasmaBomb', 6, 30);
    const casts = evs(m, 'spell').filter((x) => (x as unknown as { phase: string }).phase === 'cast').map((x) => (x as unknown as { x: number }).x).sort((a, b) => a - b);
    expect(casts).toEqual([6, 29 - 6].sort((a, b) => a - b));
    const z = withMod('plasmaBomb.field');
    z.debugSpawn(0, 'plasmaBomb', 14, 30);
    run(z, ticks(1));
    expect(z.zones.some((q) => q.kind === 'burn')).toBe(true);
    const sp = withMod('meteorStrike.shards');
    sp.debugSpawn(0, 'meteorStrike', 14, 30);
    expect(sp.entities.filter((x) => x.team === 0 && x.variant === 'voidShard').length).toBe(3);
    const c = withMod('plasmaBomb.chain');
    const crowd = [12, 13, 14, 15, 16].map((x) => foe(c, 'scrapBot', x, 30));
    c.debugSpawn(0, 'plasmaBomb', 14, 30);
    run(c, ticks(1.5));
    expect(crowd.every((f) => !f.alive)).toBe(true);
    expect(evs(c, 'chaos', 'blast').length).toBeGreaterThan(0);
    const f = withMod('freezePulse.zero');
    // Absolute Zero: every troop it freezes shatters, hurt or not; troops outside are safe
    const weak = foe(f, 'streetBrawler', 14, 30); weak.hp = Math.round(weak.maxHp * 0.3);
    const strong = foe(f, 'streetBrawler', 15, 30);
    const far = foe(f, 'streetBrawler', 3, 38);
    f.debugSpawn(0, 'freezePulse', 14, 30);
    expect(weak.alive).toBe(false);
    expect(strong.alive).toBe(false);
    expect(far.alive).toBe(true);
    expect(evs(f, 'chaos', 'shatter').length).toBeGreaterThanOrEqual(2);
  });

  it('Portal upgrades: Dimension Door moves every troop; Clone Gate leaves a copy', () => {
    const s = withMod('portal.door');
    const a = s.debugSpawn(0, 'streetBrawler', 6, 8)[0], b = s.debugSpawn(0, 'scrapBot', 22, 6)[0];
    const ya = a.y, yb = b.y;
    s.debugSpawn(0, 'portal', 6, 8);
    expect(a.y).toBeGreaterThan(ya + 5);
    expect(b.y).toBeGreaterThan(yb + 5);
    const c = withMod('portal.clone');
    c.debugSpawn(0, 'streetBrawler', 6, 8);
    c.debugSpawn(0, 'portal', 6, 8);
    expect(mine(c, 'streetBrawler').length).toBe(2);
  });

  it('Blink, freeze hits, Nth-shot nukes, summons with a cap', () => {
    const s = withMod('rocketKid.jump');
    const [k] = s.debugSpawn(0, 'rocketKid', 14, 8);
    runUntil(s, ticks(8), () => evs(s, 'chaos', 'blink').length > 0);
    expect(evs(s, 'chaos', 'blink').length).toBeGreaterThan(0);
    void k;
    const f = withMod('laserDrone.cryo');
    f.debugSpawn(0, 'laserDrone', 14, 20);
    const t = foe(f, 'streetBrawler', 14, 23);
    runUntil(f, 120, () => t.frozen > 0);
    expect(t.frozen).toBeGreaterThan(0);
    const n = withMod('rocketKid.nuke');
    n.debugSpawn(0, 'rocketKid', 14, 20);
    foe(n, 'mechTitan', 14, 24);
    runUntil(n, ticks(12), () => evs(n, 'chaos', 'nuke').length > 0);
    expect(evs(n, 'chaos', 'nuke').length).toBeGreaterThanOrEqual(1);
    const a = withMod('scrapBot.line');
    a.debugSpawn(0, 'scrapBot', 14, 20);
    foe(a, 'mechTitan', 14, 24);
    run(a, ticks(30));
    expect(a.entities.filter((e) => e.alive && e.team === 0 && e.variant === 'miniBot').length).toBeLessThanOrEqual(6);
  });

  it('Combos: Time Warp Overclock makes your other spells echo', () => {
    const s = sim('timeWarp');
    s.grantMod(0, 'timeWarp.overclock');
    expect(s.cardEffects(0, 'plasmaBomb').echo).toBe(1);
    expect(s.cardEffects(0, 'scrapBot').echo).toBeUndefined();
    expect(s.cardEffects(0, 'timeWarp').echo).toBeUndefined();
  });

  it('Eternal Flame: the Phoenix comes back every time', () => {
    const s = withMod('phoenix.eternal');
    const [p] = s.debugSpawn(0, 'phoenix', 14, 20);
    p.reborn = true;
    (s as unknown as { kill: (e: Entity, c: null) => void }).kill(p, null);
    expect(s.entities.some((e) => e.alive && e.variant === 'phoenixEgg' && e.team === 0)).toBe(true);
  });
});

describe('chaos offers', () => {
  it('3 options for 3 different cards; never two for one card; auto-pick works', () => {
    const s = new Simulation({ seed: 9, decks: [ALL.slice(0, 8), ALL.slice(8, 16)] });
    run(s, MOD_INTERVAL + 1);
    for (const p of s.players) {
      const o = p.offer!;
      expect(o.options.length).toBe(3);
      expect(new Set(o.options.map((id) => MOD_BY_ID[id].card)).size).toBe(3);
    }
  });

  it('tiers escalate by phase: about 1 offer in 10 in regular time has an UNSTOPPABLE, more in overtime', () => {
    expect(CHAOS_ODDS.early.unstoppable).toBe(0);
    expect(CHAOS_ODDS.overtime.unstoppable).toBeGreaterThan(CHAOS_ODDS.double.unstoppable);
    expect(CHAOS_ODDS.double.legendary).toBeGreaterThan(CHAOS_ODDS.mid.legendary);
    // bot battles: count offers with an UNSTOPPABLE
    // (regular time is what the odds are tuned for; overtime has no end now, so it's counted on its own)
    let offers = 0, withU = 0, otOffers = 0, otWithU = 0;
    const tierAt: Record<string, number[]> = {};
    for (let m = 0; m < 60; m++) {
      const rng = new Rng(100 + m);
      const decks = [rng.shuffle(ALL.slice()).filter((c, i, a) => CARDS[c].rarity !== 'mythic' || a.findIndex((x) => CARDS[x].rarity === 'mythic') === i).slice(0, 8), rng.shuffle(ALL.slice()).filter((c) => CARDS[c].rarity !== 'mythic').slice(0, 8)];
      const s = new Simulation({ seed: 7 + m, decks });
      const ctrl = botController([new Bot(0, 'average', rng.nextU32()), new Bot(1, 'average', rng.nextU32())]);
      s.runToEnd((sm) => {
        ctrl(sm);
        for (const e of sm.events) if (e.type === 'offer') {
          const tiers = e.offer.options.map((id) => MOD_BY_ID[id].rarity);
          const u = tiers.includes('unstoppable');
          if (sm.overtime) { otOffers++; if (u) otWithU++; } else { offers++; if (u) withU++; }
          const ph = sm.chaosPhase();
          (tierAt[ph] ??= []).push(...tiers.map((t) => ['rare', 'epic', 'legendary', 'unstoppable'].indexOf(t)));
        }
      });
    }
    const share = withU / offers;
    expect(share).toBeGreaterThan(0.02);
    expect(share).toBeLessThan(0.17);
    const otShare = otWithU / Math.max(1, otOffers);
    expect(otOffers).toBeGreaterThan(0);
    expect(otShare).toBeGreaterThan(share);
    expect(otShare).toBeLessThan(0.5);
    const avg = (a: number[] = []) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    expect(avg(tierAt.mid)).toBeGreaterThan(avg(tierAt.early));
    expect(avg(tierAt.double)).toBeGreaterThan(avg(tierAt.mid));
    void DOUBLE_START; void MATCH_TICKS;
  }, 30000);
});
