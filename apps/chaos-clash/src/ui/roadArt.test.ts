import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ARENAS, TROPHY_ROAD } from '@games/chaos-core';
import { arenaRoadArt, rewardRoadArt } from './roadArt';

const existsInPublic = (path: string | null) => !!path && existsSync(new URL(`../../public${path.replace(/^.*?(\/trophy-road\/)/, '$1')}`, import.meta.url));

test('every earned milestone maps to a packaged road image', () => {
  for (const milestone of TROPHY_ROAD) {
    // Server-verified cosmetic milestones (added with earned cosmetics) have no painted road tile yet:
    // they must fall back to the code-drawn reward icon, never point at a missing file.
    if (milestone.verified && milestone.reward.type === 'cosmetic') expect(rewardRoadArt(milestone.reward), `at ${milestone.trophies}`).toBeNull();
    else expect(existsInPublic(rewardRoadArt(milestone.reward)), `at ${milestone.trophies}`).toBe(true);
  }
});

test('each arena has the unlock and road dimensions asset, but unknown ids fall back', () => {
  for (let i = 0; i < ARENAS.length; i++) {
    expect(existsInPublic(arenaRoadArt(i, 'road-banner'))).toBe(true);
    expect(existsInPublic(arenaRoadArt(i, 'unlock'))).toBe(true);
  }
  expect(arenaRoadArt(500, 'unlock')).toBeNull();
  expect(rewardRoadArt({ type:'chest', chest:'wooden' })).toBeNull();
});
