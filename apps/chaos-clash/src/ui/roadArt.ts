import type { RoadReward } from '@games/chaos-core';
import { el } from './dom';
import './roadArt.css';
import './roadLayout.css';

const arenas = ['sunny', 'neon', 'junkyard', 'alien', 'lab'] as const;
const cosmetics = new Set(['back.bolt', 'back.circuit', 'back.lab', 'skin.gold', 'skin.neon', 'skin.alien']);
const art = (path: string) => (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/') + 'trophy-road/' + path;

export function arenaRoadArt(index: number, kind: 'road-banner' | 'unlock') {
  const key = arenas[index];
  return key === undefined ? null : art(`arenas/${key}/${kind}.webp`);
}

export function rewardRoadArt(reward: RoadReward) {
  let key: string;
  switch (reward.type) {
    case 'coins': case 'gems': key = reward.type; break;
    case 'arena': {
      const arena = arenas[reward.arena];
      if (!arena) return null;
      key = `arena.${arena}`; break;
    }
    case 'chest':
      if (reward.chest === 'wooden') return null;
      key = `chest.${reward.chest}`; break;
    case 'cosmetic':
      if (!cosmetics.has(reward.id)) return null;
      key = reward.id; break;
  }
  return art(`tiles/${key.replace('.', '-')}.svg`);
}

export function roadPicture(src: string, kind: 'banner' | 'reward') {
  const img = document.createElement('img');
  img.className = `cc-road-${kind}`;
  img.alt = '';
  img.width = kind === 'banner' ? 600 : 128;
  img.height = kind === 'banner' ? 224 : 128;
  img.loading = kind === 'banner' ? 'lazy' : 'eager';
  img.decoding = 'async';
  if (kind === 'banner') img.src = src;
  return img;
}

export function openArenaUnlockArt(parent: HTMLElement, index: number, title: string, focusBack: HTMLElement | null) {
  const src = arenaRoadArt(index, 'unlock');
  if (!src || index === 0 || parent.querySelector('.cc-road-unlock')) return;
  const modal = document.createElement('dialog');
  modal.className = 'cc-road-unlock cc-road-unlock-summary';
  modal.setAttribute('aria-label', `Arena unlocked: ${title}`);
  const image = document.createElement('img');
  image.alt = '';
  image.src = src;
  image.width = image.height = 720;
  image.decoding = 'async';
  const tag = el('p', 'cc-road-unlock-label', 'Arena unlocked');
  const heading = el('h2');
  heading.textContent = title;
  const done = el('button', 'cc-btn green', 'Continue');
  done.type = 'button';
  done.addEventListener('click', () => modal.close());
  modal.addEventListener('close', () => { modal.remove(); if (focusBack?.isConnected) focusBack.focus(); }, { once: true });
  modal.append(tag, heading, image, done);
  parent.append(modal);
  modal.showModal();
  done.focus();
}
