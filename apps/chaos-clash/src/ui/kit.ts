// Astra's "Bright Toy Enamel" interface pieces (art-astra/ui/**), shipped from src/ui/kit/.
// Line icons draw in currentColor, so they are inlined as SVG text; coloured pieces
// (medallions, chests, coins) are image URLs (Vite inlines the small ones). Labels,
// numbers and states always stay live HTML: none of these pieces carries text.
import type { ChestKind } from '@games/chaos-core';

const raw = import.meta.glob(['./kit/icons/*.svg', './kit/friends/*.svg', './kit/detail/*.svg'], { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const urls = import.meta.glob(['./kit/img/*.webp', './kit/dialog/icon-*.svg', './kit/bd/icon-*.svg', './kit/icons/chest-*.svg', './kit/icons/coin-pile.svg', './kit/battle/icon-*.svg'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const inline = (path: string, cls = '') => {
  const s = raw[path];
  if (!s) return '';
  return s.replace('<svg ', `<svg class="kit-ic${cls ? ` ${cls}` : ''}" aria-hidden="true" focusable="false" `);
};

/** a line icon from the home / friends / card-detail sets (currentColor) */
export const kitIcon = (name: string, cls = '') =>
  inline(`./kit/icons/${name}.svg`, cls) || inline(`./kit/friends/i-${name}.svg`, cls) || inline(`./kit/detail/${name}.svg`, cls);

/** URL of a coloured piece, e.g. kitUrl('img/coin.webp'), kitUrl('dialog/icon-gift.svg') */
export const kitUrl = (rel: string) => urls[`./kit/${rel}`] ?? '';

/** an <img> of a coloured piece (decorative) */
export const kitImg = (rel: string, cls = '') => `<img class="kit-img${cls ? ` ${cls}` : ''}" src="${kitUrl(rel)}" alt="" draggable="false">`;

/** the dialog medallions (36 x 38 coloured badges): id, pen, gift, check, warn, coin, gem, trophy, friends, close, copy, info, spin */
export const medal = (name: string) => kitImg(`dialog/icon-${name}.svg`, 'medal');

/** Astra's final chest art (props/chests), as a small 2D picture */
export const chestUrl = (kind: ChestKind, open = false) => kitUrl(`img/chest-${kind}-${open ? 'open' : 'closed'}.webp`);

/** the final-art coin, gem, trophy, crown and elixir drop (props/rewards) */
export const COIN = kitUrl('img/coin.webp');
export const GEM = kitUrl('img/gem.webp');
export const TROPHY = kitUrl('img/trophy.webp');
export const CROWN = kitUrl('img/crown.webp');
export const DROP = kitUrl('img/elixir-drop.webp');
