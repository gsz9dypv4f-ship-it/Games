import type { WebGPURenderer } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { renderUiIcons } from './icons3d';

const mock = vi.hoisted(() => ({ reward: vi.fn(), legacy: vi.fn(), evaluated: vi.fn() }));
vi.mock('./rewardPictures', () => ({ loadRewardPictures: mock.reward }));
vi.mock('./legacyIcons3d', () => {
  mock.evaluated();
  return { renderLegacyUiIcons: mock.legacy };
});

it('does not evaluate the original icon renderer unless authored pictures are unavailable', async () => {
  const renderer = {} as WebGPURenderer;
  const approved = { coin: 'approved picture', chest: {}, crown: {} };
  const fallback = { coin: 'original renderer picture', chest: {}, crown: {} };
  mock.reward.mockResolvedValueOnce(approved).mockResolvedValueOnce(null);
  mock.legacy.mockResolvedValue(fallback);
  expect(await renderUiIcons(renderer)).toBe(approved);
  expect(mock.evaluated).not.toHaveBeenCalled();
  expect(await renderUiIcons(renderer)).toBe(fallback);
  expect(mock.evaluated).toHaveBeenCalledTimes(1);
  expect(mock.legacy).toHaveBeenCalledExactlyOnceWith(renderer);
});
