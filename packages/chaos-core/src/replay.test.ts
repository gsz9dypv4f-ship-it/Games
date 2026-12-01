// M5: a full match is reproducible from seed + command list, through a text round trip.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CardId } from './balance';
import { Bot, botController } from './bot';
import { decodeReplay, encodeReplay, playReplay, ReplayRecorder } from './replay';
import { MATCH_TICKS, OVERTIME_TICKS, type SimOptions } from './sim';

const OPTIONS: SimOptions = {
  seed: 20261201,
  decks: [
    ['octoOverlord', 'mechTitan', 'rocketKid', 'meteorStrike', 'ratPack', 'teslaCoil', 'freezePulse', 'hacker'] as CardId[],
    ['junkGolem', 'cyberYeti', 'gravityWell', 'gooMonster', 'turret', 'alienSwarm', 'plasmaBomb', 'raptorRider'] as CardId[],
  ],
  levels: [{ octoOverlord: 3, mechTitan: 5, rocketKid: 7 }, { junkGolem: 2, cyberYeti: 4, gooMonster: 6 }],
  towerLevels: [6, 5],
};

function record(opts: SimOptions) {
  const rec = new ReplayRecorder(opts);
  const ctrl = botController([new Bot(0, 'strong', 11), new Bot(1, 'strong', 12)]);
  while (!rec.sim.result && rec.sim.tick < MATCH_TICKS + OVERTIME_TICKS + 5) { ctrl(rec.sim); rec.step(); }
  return rec.finish();
}

describe('replays', () => {
  it('records a full match (cards, modifiers, Mythic abilities) and replays it exactly from text', () => {
    // first seed whose match uses every kind of command (fixed list of seeds, so this is deterministic)
    let r = record(OPTIONS);
    for (let s = 1; s < 40 && !r.commands.some((c) => c.type === 'ability'); s++) r = record({ ...OPTIONS, seed: OPTIONS.seed + s });
    expect(r.result).not.toBeNull();
    const kinds = new Set(r.commands.map((c) => c.type));
    expect(kinds).toEqual(new Set(['play', 'pickMod', 'ability']));
    expect(r.commands.length).toBeGreaterThan(30);
    const text = encodeReplay(r);
    expect(text.length).toBeLessThan(20_000); // small enough to send or store
    const back = decodeReplay(text);
    expect(back).toEqual(r);
    let ticks = 0;
    const check = playReplay(back, () => ticks++);
    expect(check.ok).toBe(true);
    expect(ticks).toBe(r.ticks);
    expect(check.sim.result).toEqual(r.result);
  });

  it('spots the exact checkpoint where a changed replay stops matching', () => {
    const r = record(OPTIONS);
    const plays = r.commands.filter((c) => c.type === 'play');
    const victim = plays[Math.floor(plays.length / 2)] as Extract<typeof plays[number], { type: 'play' }>;
    const bad = decodeReplay(encodeReplay(r));
    const i = r.commands.indexOf(victim);
    (bad.commands[i] as typeof victim).x = victim.x + (victim.x < 9 ? 1.5 : -1.5);
    const check = playReplay(bad);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.divergedAt).toBeGreaterThan(victim.tick);
      expect(check.divergedAt).toBeLessThanOrEqual(victim.tick + 100 + 1);
    }
  });

  it('different card levels give a different match from the same commands', () => {
    const r = record(OPTIONS);
    const other = { ...r, options: { ...r.options, levels: [{}, {}] as SimOptions['levels'] } };
    expect(playReplay(other).ok).toBe(false);
  });

  it('the game rules are portable: no browser APIs, clocks or Math.random in the battle code', () => {
    for (const f of ['sim.ts', 'bot.ts', 'balance.ts', 'arena.ts', 'rng.ts', 'replay.ts']) {
      const src = readFileSync(new URL(`./${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const bad of ['Math.random', 'Date.now', 'new Date', 'performance.', 'window.', 'document.', 'Math.hypot', 'Math.sin', 'Math.cos', 'Math.atan2', 'Math.exp', 'Math.pow']) expect(src.includes(bad), `${f} uses ${bad}`).toBe(false);
    }
  });
});

import { formatRoomCode, inviteLink, makeRoomCode, normalizeRoomCode, ROOM_ALPHABET } from './rooms';
describe('room codes', () => {
  it('are 6 easy-to-read characters, stable per seed, and survive sloppy typing', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = makeRoomCode(i * 7919 + 1);
      expect(c).toMatch(new RegExp(`^[${ROOM_ALPHABET}]{6}$`));
      expect(normalizeRoomCode(c)).toBe(c);
      expect(normalizeRoomCode(` ${formatRoomCode(c).toLowerCase()} `)).toBe(c);
      codes.add(c);
    }
    expect(codes.size).toBeGreaterThan(495);
    expect(makeRoomCode(5)).toBe(makeRoomCode(5));
    expect(normalizeRoomCode('ABC')).toBeNull();
    expect(normalizeRoomCode('AB!DEF')).toBeNull();
    expect(inviteLink('https://x.io/Games/chaos-clash/?perf#a', 'KX7P2Q')).toBe('https://x.io/Games/chaos-clash/?room=KX7P2Q');
  });
});
