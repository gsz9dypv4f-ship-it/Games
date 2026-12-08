import { describe, expect, it } from 'vitest';
import { ClassicLocalBattle } from './classicLocalBattle';

function opening() {
  const match = new ClassicLocalBattle();
  let now = 0;
  for (; !match.offer && now < 6_000; now += 50) match.frame(now);
  expect(match.offer?.options).toHaveLength(2);
  return { match, now: now - 50 };
}

describe('local Classic practice driver', () => {
  it('freezes battle time, clears the decision budget and uses the left choice on timeout', () => {
    const { match, now } = opening(), offer = match.offer!;
    const world = match.sim.tick, energy = match.sim.players[0].energy;
    const deadline = match.sim.classicPreviewChoice!.deadline * 50;
    match.frame(deadline - 50);
    expect(match.sim.tick).toBe(world);
    expect(match.sim.players[0].energy).toBe(energy);
    expect(match.play(match.sim.players[0].hand[0], 5, 12)).toBe(false);
    expect(match.leftSeconds).toBe(1);
    expect(deadline).toBeGreaterThan(now);
    const steps: number[] = [];
    match.frame(deadline, () => steps.push(match.sim.tick));
    expect(steps).toEqual([world + 1]);
    expect(match.offer).toBeUndefined();
    expect(match.sim.tick).toBe(world + 1);
    expect(match.sim.players[0].mods[offer.options[0].card]).toEqual([offer.options[0].id]);
    match.frame(deadline + 50);
    expect(match.sim.tick).toBe(world + 2);
  });

  it('resolves a right choice early and proceeds as an actual bot battle', () => {
    const { match, now } = opening(), offer = match.offer!;
    expect(match.choose(2)).toBe(false);
    expect(match.choose(1)).toBe(true);
    expect(match.choose(0)).toBe(false);
    match.frame(now + 50);
    expect(match.offer).toBeUndefined();
    expect(match.sim.players[0].mods[offer.options[1].card]).toEqual([offer.options[1].id]);
    const card = match.sim.players[0].hand.find((x) => match.sim.canPlay(0, x, 5, 12).ok)!;
    expect(match.play(card, 5, 12)).toBe(true);
    for (let ms = now + 100; ms < now + 8_000; ms += 50) match.frame(ms);
    expect(match.sim.log.some((c) => c.type === 'play' && c.team === 0 && c.card === card)).toBe(true);
    expect(match.sim.log.some((c) => c.type === 'play' && c.team === 1)).toBe(true);
  });
});
