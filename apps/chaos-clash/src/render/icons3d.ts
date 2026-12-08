// The supported startup path serves authored pictures. Keep the original renderer
// available on a missing/corrupt pack, but don't put it in the initial entry bundle.
import type * as THREE from 'three/webgpu';
import { loadRewardPictures, type RewardPictures } from './rewardPictures';

export type UiIcons = RewardPictures;

export async function renderUiIcons(renderer: THREE.WebGPURenderer): Promise<UiIcons> {
  const authored = await loadRewardPictures();
  if (authored) return authored;
  const { renderLegacyUiIcons } = await import('./legacyIcons3d');
  return renderLegacyUiIcons(renderer);
}
