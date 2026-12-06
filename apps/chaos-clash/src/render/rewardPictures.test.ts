import { describe, expect, it } from 'vitest';
import pack from './assets/reward-pictures.json';
import { parseRewardPictures } from './rewardPictures';

describe('pre-rendered chest and reward pictures', () => {
  it('contains all chests with distinct ordered WebP frames and faction icons', () => {
    const parsed = parseRewardPictures(pack);
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.chest)).toEqual(['wooden', 'silver', 'gold', 'legendary', 'chaos']);
    const pictures = [parsed!.coin, parsed!.gem, parsed!.trophy, parsed!.elixir, ...Object.values(parsed!.crown)];
    expect(new Set(pictures).size).toBe(7);
    for (const chest of Object.values(parsed!.chest)) {
      expect(chest.open).toHaveLength(8);
      expect(new Set([chest.closed, ...chest.open]).size).toBe(9);
      pictures.push(chest.closed, ...chest.open);
    }
    expect(pictures).toHaveLength(52);
    for (const img of pictures) {
      const bytes = Buffer.from(img!.split(',')[1]!, 'base64');
      expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
      expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
    }
    expect(JSON.stringify(pack).length).toBeLessThan(425_000);
  });

  it('rejects a partial pack and refuses arbitrary URL or markup', () => {
    expect(parseRewardPictures({ ...pack, schema: 0 })).toBeNull();
    expect(parseRewardPictures({ ...pack, chest: { ...pack.chest, silver: { ...pack.chest.silver, open: [] } } })).toBeNull();
    expect(parseRewardPictures({ ...pack, gem: 'javascript:alert(1)' })).toBeNull();
    expect(parseRewardPictures({ ...pack, coin: 'data:image/webp;base64,ABC" onerror="1' })).toBeNull();
  });
});
