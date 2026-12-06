/*
 * Menu backdrop: "Option A - Arena World" (interim, backgrounds only).
 *
 * The home / menu screens float over a full-bleed picture of the player's CURRENT arena
 * (by trophies) instead of flat sky blue. One fixed layer sits behind the phone column
 * (`.cc-backdrop`, first child of `.cc-root`); while it shows, the root gets `.cc-menu-world`
 * and menuBackdrop.css makes the phone column / menu see-through (the 3D canvas is hidden
 * unless it is drawing the Battle tab's diorama card).
 *
 * API
 *   mountMenuBackdrop(root)     once, from main.ts
 *   setMenuArena(id)            'sunny' | 'neon' | 'junkyard' | 'alien' | 'lab' (ARENAS ids)
 *   setMenuArenaForTrophies(t)  the same, through arenaIndex(trophies)
 *   setMenuBackdropVisible(on)  Menus.show(): on for the main menu, off for battle / results
 * Menus calls these on show() and on every refreshAll() (trophies change after a battle).
 * All calls are no-ops before mount (unit tests build Menus without it).
 *
 * Art + extending it
 *   - pictures: public/menu-backdrop/<id>.webp (1080x672), baked by scripts/bake-menu-backdrops.mjs
 *     from Astra's arena unlock art; to replace one, drop in a new <id>.webp (any ~16:10 size,
 *     keep it under ~250 kB) - it is shown with background-size: cover, centred.
 *   - only the current arena's picture is ever requested (the others load if the player gets there);
 *     until it has loaded, the layer shows that arena's palette gradient (--menu-arena-fallback in
 *     menuBackdrop.css), which is also the fallback for an arena without a picture.
 *   - CSS custom properties on .cc-backdrop: --menu-arena-art (set here, url of the picture),
 *     --menu-arena-fallback (per [data-arena] in the CSS), --menu-scrim (the readability shade
 *     over the art). A new arena = add its id to ARENA ids in chaos-core, a picture and a
 *     [data-arena] palette line.
 *   - Arena switches cross-fade (instant with prefers-reduced-motion). No WebGL, no animation loop.
 */
import { ARENAS, arenaIndex } from '@games/chaos-core';
import './menuBackdrop.css';

export type MenuArenaId = (typeof ARENAS)[number]['id'];

const base = () => (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
/** the picture for an arena (public/menu-backdrop/<id>.webp) */
export const menuBackdropUrl = (id: string) => `${base()}menu-backdrop/${id}.webp`;

let root: HTMLElement | null = null;
let layer: HTMLElement | null = null;
let current: string | null = null;

export function mountMenuBackdrop(parent: HTMLElement) {
  if (layer) return layer;
  root = parent;
  layer = document.createElement('div');
  layer.className = 'cc-backdrop';
  layer.setAttribute('aria-hidden', 'true');
  parent.prepend(layer);
  return layer;
}

/** show the art for this arena (loads only this one picture; cross-fades from the last one) */
export function setMenuArena(id: string) {
  if (!layer || id === current) return;
  current = id;
  const host = layer;
  host.dataset.arena = id;
  const art = document.createElement('div');
  art.className = 'cc-backdrop-art';
  const url = menuBackdropUrl(id);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (current !== id || !art.isConnected) return;
    art.style.setProperty('--menu-arena-art', `url("${url}")`);
    art.classList.add('in');
    // once the new picture is in, drop the older ones under it
    const done = () => { for (const old of [...host.querySelectorAll('.cc-backdrop-art')]) if (old !== art) old.remove(); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done, 600);
  };
  img.src = url;
  host.append(art);
}

export function setMenuArenaForTrophies(trophies: number) {
  setMenuArena(ARENAS[arenaIndex(trophies)].id);
}

export function setMenuBackdropVisible(on: boolean) {
  root?.classList.toggle('cc-menu-world', on);
}
