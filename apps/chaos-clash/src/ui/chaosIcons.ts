// Update E: chaos upgrade pictures. One bold drawing per kind of behaviour (chaos.ts ChaosIcon),
// white with a dark outline so it reads on any tier colour, plus the tier colours and badges.
import type { ChaosIcon, ModDef } from '@games/chaos-core';
import paintedUpgradeIds from './chaosUpgradeAssetIds.json';
import { REACTOR_GLYPHS } from './reactorUpgradeIcons';

const O = 'stroke="#17203a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"';
const W = `fill="#fff" ${O}`;
const svg = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

const ICONS: Record<ChaosIcon, string> = {
  split: svg(`<circle cx="7.5" cy="14" r="5" ${W}/><circle cx="16.5" cy="14" r="5" ${W}/><path d="M12 2v6M9 5l3 3 3-3" fill="none" ${O}/>`),
  clone: svg(`<circle cx="9" cy="10" r="5" fill="#fff" fill-opacity=".45" ${O}/><circle cx="15" cy="14" r="5" ${W}/><path d="M13.5 13.5h.01M16.5 13.5h.01" ${O}/>`),
  zone: svg(`<ellipse cx="12" cy="16" rx="10" ry="5" ${W}/><path d="M7 13c0-3 2-4 2-7M12 12c0-3 2-4 2-8M17 13c0-3-2-4-2-6" fill="none" ${O}/>`),
  blast: svg(`<path d="M12 2l2.3 5.4 5.7-2-2.6 5.3 5 3-5.8 1.2.9 5.8-4.6-3.7L9 22l.5-5.9-5.8.7 3.8-4.4-4.9-3.3 5.8-.8L8 2.7l4 4.2z" ${W}/>`),
  grow: svg(`<path d="M4 20h7V9H4zM13 20h7V3h-7z" ${W}/><path d="M7.5 6V3M5.5 5l2-2 2 2" fill="none" ${O}/>`),
  giant: svg(`<circle cx="12" cy="7" r="4.5" ${W}/><path d="M4 22c0-6 3.5-9 8-9s8 3 8 9z" ${W}/>`),
  reflect: svg(`<path d="M5 3h4v18H5z" ${W}/><path d="M21 7l-9 5 9 5" fill="none" ${O}/><path d="M17 7h4v4" fill="none" ${O}/>`),
  lifesteal: svg(`<path d="M12 21s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 8a4.5 4.5 0 0 1 8 2.5C20 16.2 12 21 12 21z" ${W}/><path d="M12 3v6" fill="none" ${O}/>`),
  aura: svg(`<circle cx="12" cy="12" r="4" ${W}/><circle cx="12" cy="12" r="9" fill="none" ${O} stroke-dasharray="3 3"/>`),
  elixir: svg(`<path d="M12 2s-7 8-7 13a7 7 0 0 0 14 0c0-5-7-13-7-13z" ${W}/><path d="M9 15a3 3 0 0 0 3 3" fill="none" ${O}/>`),
  charm: svg(`<path d="M12 20s-8-4.6-8-10a4.5 4.5 0 0 1 8-2.6A4.5 4.5 0 0 1 20 10c0 5.4-8 10-8 10z" ${W}/><path d="M9 11c1-2 5-2 6 0M10 14c1 1 3 1 4 0" fill="none" ${O}/>`),
  walk: svg(`<path d="M6 3h12v9H6z" ${W}/><path d="M8 12l-2 9M16 12l2 9M5 21h3M16 21h3" fill="none" ${O}/>`),
  echo: svg(`<circle cx="7" cy="12" r="3" ${W}/><path d="M12 7a7 7 0 0 1 0 10M16 4a11 11 0 0 1 0 16" fill="none" ${O}/>`),
  mirror: svg(`<path d="M12 2v20" fill="none" ${O} stroke-dasharray="2 2"/><circle cx="6" cy="12" r="3.5" ${W}/><circle cx="18" cy="12" r="3.5" fill="#fff" fill-opacity=".5" ${O}/>`),
  spawn: svg(`<path d="M4 20c0-5 3.5-8 8-8s8 3 8 8z" ${W}/><path d="M12 12V3M8 6l4-3 4 3" fill="none" ${O}/>`),
  blink: svg(`<path d="M13 2L5 13h6l-2 9 10-12h-6z" ${W}/>`),
  freeze: svg(`<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10" fill="none" ${O} stroke-width="3.6" stroke="#17203a"/><path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`),
  revive: svg(`<path d="M12 21c-5 0-7-4-6-8 1 2 3 3 3 3-1-5 3-8 5-12 1 4 6 6 6 11 0 3-3 6-8 6z" ${W}/>`),
  chain: svg(`<path d="M3 13l5-8 2 6 5-7-2 9 6-3-6 12 1-7-6 4z" ${W}/>`),
  leap: svg(`<path d="M3 20c3-12 15-12 18 0" fill="none" ${O}/><circle cx="12" cy="8" r="3" ${W}/><path d="M18 17l3 3-4 .5" fill="none" ${O}/>`),
  multi: svg(`<circle cx="5" cy="12" r="2.5" ${W}/><path d="M7.5 12L20 5M7.5 12H20M7.5 12L20 19" fill="none" ${O}/><circle cx="20" cy="5" r="1.8" ${W}/><circle cx="20" cy="12" r="1.8" ${W}/><circle cx="20" cy="19" r="1.8" ${W}/>`),
  shield: svg(`<path d="M12 2l8 3v6c0 5.5-3.5 9.5-8 11-4.5-1.5-8-5.5-8-11V5z" ${W}/>`),
  speed: svg(`<path d="M9 4l9 8-9 8" fill="none" ${O} stroke-width="3"/><path d="M3 8h5M2 12h6M3 16h5" fill="none" ${O}/>`),
  summon: svg(`<circle cx="12" cy="12" r="9" fill="none" ${O}/><path d="M12 5l2 4.6 5 .4-3.8 3.3 1.2 4.9L12 15.6 7.6 18.2l1.2-4.9L5 10l5-.4z" ${W}/>`),
  knock: svg(`<path d="M4 9h8V5l8 7-8 7v-4H4z" ${W}/>`),
  stun: svg(`<circle cx="12" cy="15" r="5" ${W}/><path d="M6 5l1.5 1.5M12 3v2M18 5l-1.5 1.5" fill="none" ${O}/><path d="M3 9.5l1 .5M21 9.5l-1 .5" fill="none" ${O}/>`),
  devour: svg(`<path d="M2 12C4 5 12 3 20 6l-7 6 7 6c-8 3-16 1-18-6z" ${W}/><circle cx="8" cy="9" r="1" fill="#17203a"/>`),
  nuke: svg(`<path d="M7 22v-4h10v4zM9 18v-5h6v5z" ${W}/><path d="M12 13c-6 0-8-3-8-6s3-5 5-4c1-2 5-2 6 0 2-1 5 1 5 4s-2 6-8 6z" ${W}/>`),
  combo: svg(`<path d="M3 8h7v8H3zM14 8h7v8h-7z" ${W}/><path d="M10 12h4" fill="none" ${O} stroke-width="3"/>`),
  trail: svg(`<circle cx="18" cy="7" r="3.5" ${W}/><path d="M15 9l-4 3M11 13l-4 3M7 17l-4 3" fill="none" ${O} stroke-width="2.6"/>`),
  portal: svg(`<ellipse cx="12" cy="12" rx="6" ry="10" ${W}/><ellipse cx="12" cy="12" rx="2.5" ry="5.5" fill="none" ${O}/>`),
  pull: svg(`<path d="M12 12m-9 0a9 9 0 1 0 18 0 9 9 0 1 0-18 0" fill="none" ${O}/><path d="M12 6a6 6 0 0 1 6 6M12 18a6 6 0 0 1-6-6" fill="none" ${O}/><circle cx="12" cy="12" r="2.5" ${W}/>`),
  stealth: svg(`<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" ${W}/><path d="M4 20L20 4" fill="none" ${O} stroke-width="2.6"/>`),
};

const paintedIds = new Set<string>(paintedUpgradeIds);
const sprite = `${import.meta.env.BASE_URL}chaos-upgrades/glyphs.svg`;
const sparkle = `${import.meta.env.BASE_URL}chaos-upgrades/unstoppable-sparkle.svg`;

// Safari can't use gradients that live inside a separate sprite file (most painted glyphs have
// them), so the sprite is loaded once into a hidden <svg> on the page and icons point at it
// locally. Not display:none, which also hides gradients in some browsers.
let spriteState: 'none' | 'loading' | 'ready' = 'none';
export function loadChaosIconSprite(): Promise<void> {
  if (spriteState !== 'none' || typeof document === 'undefined' || typeof fetch !== 'function') return Promise.resolve();
  spriteState = 'loading';
  return fetch(sprite).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then((text) => {
    const box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    box.innerHTML = text.replace('<svg ', '<svg width="0" height="0" focusable="false" ');
    document.body.appendChild(box);
    spriteState = 'ready';
  }).catch(() => { spriteState = 'none'; });
}
if (typeof window !== 'undefined') setTimeout(() => void loadChaosIconSprite(), 1500);

/** Image-only replacement. Keep scripted/synthetic mods on the existing behaviour glyphs. */
export function chaosIcon(m: Pick<ModDef, 'icon'> & Partial<Pick<ModDef, 'id' | 'rarity'>>): string {
  if (!m.id || !m.rarity || !Object.hasOwn(TIER_COLOR, m.rarity) || (!paintedIds.has(m.id) && !REACTOR_GLYPHS[m.id])) return ICONS[m.icon ?? 'blast'];
  void loadChaosIconSprite();
  const id = m.id.replace('.', '--');
  const tier = m.rarity;
  const animated = tier === 'unstoppable' && typeof matchMedia === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const glow = animated ? `<image href="${sparkle}" width="80" height="80"/>` : '';
  return `<svg viewBox="0 0 80 80" aria-hidden="true" focusable="false" class="cc-painted-upgrade" style="width:36px;height:36px"><use href="#f-${tier}" width="80" height="80"/>${glow}${REACTOR_GLYPHS[m.id] ?? `<use href="#u-${id}" x="3" y="3" width="74" height="74"/>`}</svg>`;
}

/** tier colours: base, light, dark (frames, badges, auras) */
export const TIER_COLOR: Record<ModDef['rarity'], { c: string; light: string; dark: string; label: string }> = {
  rare: { c: '#3db1ff', light: '#bfe6ff', dark: '#1468b8', label: 'Rare' },
  epic: { c: '#b45cff', light: '#e6c8ff', dark: '#6c23b8', label: 'Epic' },
  legendary: { c: '#ffc93d', light: '#fff0b8', dark: '#b07a00', label: 'Legendary' },
  unstoppable: { c: '#ff2d78', light: '#ffc2d8', dark: '#a3003e', label: 'UNSTOPPABLE' },
};

export const TIER_RANK: Record<ModDef['rarity'], number> = { rare: 1, epic: 2, legendary: 3, unstoppable: 4 };

/** the small badge on a card in your hand (best tier on it) */
export const TIER_GLYPH: Record<ModDef['rarity'], string> = {
  rare: svg(`<path d="M12 2l8 10-8 10-8-10z" fill="#3db1ff" ${O}/>`),
  epic: svg(`<path d="M12 2l9 7-3.5 12h-11L3 9z" fill="#b45cff" ${O}/>`),
  legendary: svg(`<path d="M12 2l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17l-5.9 3.2 1.3-6.6L2.5 9l6.6-.8z" fill="#ffc93d" ${O}/>`),
  unstoppable: svg(`<path d="M13 1L4 13h6l-2 10 11-13h-6z" fill="#ff2d78" ${O}/>`),
};
