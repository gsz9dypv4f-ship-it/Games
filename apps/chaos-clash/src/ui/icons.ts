import { COIN, CROWN, DROP, GEM, TROPHY } from './kit';
// Small inline SVG icons (original, drawn here) used by the menus and HUD.
const svg = (body: string, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true">${body}</svg>`;

export const ICON = {
  crown: (fill = '#ffcf33') => svg(`<path d="M2 8l5 4 5-7 5 7 5-4-2 11H4z" fill="${fill}" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="15" r="1.6" fill="#fff"/>`),
  trophy: svg('<path d="M7 3h10v5a5 5 0 0 1-10 0z" fill="#ffcf33" stroke="#17203a" stroke-width="1.8"/><path d="M7 5H3v1a4 4 0 0 0 4 4M17 5h4v1a4 4 0 0 1-4 4" fill="none" stroke="#17203a" stroke-width="1.8"/><path d="M10 13h4v3h3v4H7v-4h3z" fill="#e09b00" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/>'),
  chest: svg('<path d="M3 10h18v10H3z" fill="#c98a3a" stroke="#17203a" stroke-width="1.8"/><path d="M3 10a9 5 0 0 1 18 0" fill="#e0a04a" stroke="#17203a" stroke-width="1.8"/><rect x="10" y="11" width="4" height="5" rx="1" fill="#ffcf33" stroke="#17203a" stroke-width="1.5"/>'),
  swords: svg('<path d="M4 3l9 9-2 2-9-9V3zM20 3l-9 9 2 2 9-9V3z" fill="#fff" stroke="#17203a" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 16l2 2-3 3-2-2zM18 16l-2 2 3 3 2-2z" fill="#17203a"/>'),
  cards: svg('<rect x="3" y="5" width="11" height="15" rx="2" transform="rotate(-10 8 12)" fill="#4aa8ff" stroke="currentColor" stroke-width="1.8"/><rect x="10" y="4" width="11" height="15" rx="2" transform="rotate(8 15 11)" fill="#ffcf33" stroke="currentColor" stroke-width="1.8"/>'),
  shop: svg('<path d="M4 9h16l-1 11H5z" fill="#5cc94a" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 9V7a4 4 0 0 1 8 0v2" fill="none" stroke="currentColor" stroke-width="1.8"/>'),
  events: svg('<path d="M12 2l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17l-5.9 3.2 1.3-6.6L2.5 9l6.6-.8z" fill="#ff8a3d" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  friends: svg('<circle cx="9" cy="8" r="3.5" fill="#e03df0" stroke="currentColor" stroke-width="1.8"/><circle cx="17" cy="9" r="2.8" fill="#4aa8ff" stroke="currentColor" stroke-width="1.8"/><path d="M2 20a7 6 0 0 1 14 0zM14 20a5 5 0 0 1 9-1v1z" fill="#e03df0" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  gear: svg('<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="#fff" stroke="currentColor" stroke-width="1.8"/><path d="M19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.6.9L15.2 20h-4l-.3-1.7a7 7 0 0 1-1.6-.9l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-1.9L5.4 10.4l2-3.4 1.9.7a7 7 0 0 1 1.6-.9L11.2 5h4l.3 1.8a7 7 0 0 1 1.6.9l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 1.9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  soundOn: svg('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  soundOff: svg('<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  flag: svg('<path d="M5 21V3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M5 4h12l-3 4 3 4H5" fill="#ff4a5a" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  coin: svg('<circle cx="12" cy="12" r="9.5" fill="#ffcf33" stroke="#17203a" stroke-width="1.8"/><circle cx="12" cy="12" r="6" fill="none" stroke="#e09b00" stroke-width="1.8"/><path d="M12 8.5v7" stroke="#e09b00" stroke-width="2.2" stroke-linecap="round"/>'),
  gem: svg('<path d="M12 2.5l8 6-8 13-8-13z" fill="#3ee07a" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/><path d="M4 8.5h16M12 2.5l-3 6 3 13 3-13z" fill="none" stroke="#17203a" stroke-width="1.2" stroke-linejoin="round" opacity="0.6"/>'),
  star: svg('<path d="M12 2l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17l-5.9 3.2 1.3-6.6L2.5 9l6.6-.8z" fill="#4aa8ff" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/>'),
  drop: svg('<path d="M12 2.5c3.5 5 7 8.5 7 12.5a7 7 0 0 1-14 0c0-4 3.5-7.5 7-12.5z" fill="#d63cf0" stroke="#17203a" stroke-width="1.8"/><ellipse cx="9.5" cy="13" rx="1.6" ry="2.6" fill="#ffd0ff"/>'),
  up: svg('<path d="M12 4l7 8h-4v8H9v-8H5z" fill="#4aa8ff" stroke="#17203a" stroke-width="1.6" stroke-linejoin="round"/>'),
  chevDown: svg('<path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'),
  ticket: svg('<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z" fill="#4aa8ff" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 7v10" stroke="#17203a" stroke-width="1.4" stroke-dasharray="2 2"/>'),
  user: svg('<circle cx="12" cy="8" r="4" fill="#c7d2ec" stroke="#17203a" stroke-width="1.6"/><path d="M4 21a8 7 0 0 1 16 0z" fill="#c7d2ec" stroke="#17203a" stroke-width="1.6" stroke-linejoin="round"/>'),
  chat: svg('<path d="M4 5h16v11H10l-5 4v-4H4z" fill="#ffffff" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/><circle cx="9" cy="10.5" r="1.2" fill="#17203a"/><circle cx="12" cy="10.5" r="1.2" fill="#17203a"/><circle cx="15" cy="10.5" r="1.2" fill="#17203a"/>'),
  shield: svg('<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="#4aa8ff" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 11l3 3 5-6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  bag: svg('<path d="M6 9h12l1 11H5z" fill="#c98a3a" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 9a3 3 0 0 1 6 0" fill="none" stroke="#17203a" stroke-width="1.8"/><circle cx="12" cy="15" r="2.3" fill="#ffcf33" stroke="#17203a" stroke-width="1.2"/>'),
  lock: svg('<rect x="5" y="10" width="14" height="10" rx="2" fill="#ffcf33" stroke="#17203a" stroke-width="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="#17203a" stroke-width="1.8"/>'),
};

// ---- card glyphs: one consistent hand-drawn style (flat fills, thick dark outline) ----
const O = 'stroke="#17203a" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const GLYPH: Record<string, string> = {
  scrapBot: `<circle cx="12" cy="10" r="7" fill="#d8742a" ${O}/><circle cx="12" cy="10" r="3.4" fill="#5fe8ff" ${O}/><path d="M8 17h8v4H8z" fill="#9aa0aa" ${O}/><path d="M15 3.5l1.5-2" ${O}/>`,
  laserDrone: `<ellipse cx="12" cy="12" rx="5.5" ry="3.5" fill="#dfe2e8" ${O}/><circle cx="12" cy="13.5" r="1.6" fill="#ff3a3a" ${O}/><circle cx="4" cy="7" r="2.6" fill="#5fe8ff" ${O}/><circle cx="20" cy="7" r="2.6" fill="#5fe8ff" ${O}/><path d="M6 8.5l2.5 2M18 8.5l-2.5 2" ${O}/>`,
  streetBrawler: `<path d="M5 11a3 3 0 0 1 3-3h7a4 4 0 0 1 4 4v3a5 5 0 0 1-5 5H9a4 4 0 0 1-4-4z" fill="#e0a170" ${O}/><path d="M8 8v3M11.5 8v3M15 8.5v3" ${O}/><path d="M5 15h4" ${O}/><rect x="7" y="17.5" width="9" height="2.5" rx="1" fill="#5fe8ff" ${O}/>`,
  alienSwarm: `<ellipse cx="12" cy="11" rx="7" ry="5.5" fill="#7b3bb0" ${O}/><circle cx="9.5" cy="11" r="1.8" fill="#4fe06a" ${O}/><circle cx="14.5" cy="11" r="1.8" fill="#4fe06a" ${O}/><path d="M6 15l-2 4M9 16l-1 4M15 16l1 4M18 15l2 4" ${O}/>`,
  hacker: `<rect x="3" y="14" width="18" height="6" rx="1.5" fill="#5fe8ff" ${O}/><path d="M6 17h2M10 17h2M14 17h2" ${O}/><path d="M8 13a4 4 0 0 1 8 0z" fill="#6a2fa8" ${O}/><path d="M17 12V4" ${O}/><circle cx="17" cy="3.5" r="1.4" fill="#5fe8ff" ${O}/>`,
  mechTitan: `<rect x="6" y="6" width="12" height="9" rx="2" fill="#dfe2e8" ${O}/><rect x="9" y="8" width="6" height="3" rx="1" fill="#5fe8ff" ${O}/><rect x="2" y="9" width="4" height="7" rx="1.5" fill="#55585f" ${O}/><rect x="18" y="9" width="4" height="7" rx="1.5" fill="#55585f" ${O}/><path d="M8 15v5h3v-5M13 15v5h3v-5" fill="#55585f" ${O}/>`,
  raptorRider: `<path d="M3 13l6-5h7l5 3-2 2h-5l-2 3H6z" fill="#dfe2e8" ${O}/><circle cx="17" cy="10.5" r="1" fill="#ff3a3a"/><path d="M14 13l1 2M16 13l1 2" ${O}/><circle cx="9" cy="5" r="2.4" fill="#7fb83a" ${O}/>`,
  gooMonster: `<path d="M4 20c0-8 3-14 8-14s8 6 8 14z" fill="#8fe62c" ${O}/><path d="M8 12l2 1M16 12l-2 1" ${O}/><path d="M9 16l1.5-1 1.5 1 1.5-1 1.5 1" ${O}/><circle cx="15" cy="7.5" r="1" fill="#fff"/>`,
  turret: `<path d="M5 20l2-6h10l2 6z" fill="#55585f" ${O}/><rect x="7" y="8" width="10" height="6" rx="2" fill="#dfe2e8" ${O}/><path d="M17 10h5M17 12.5h5" ${O}/><circle cx="12" cy="7.5" r="2.4" fill="#5fe8ff" ${O}/>`,
  plasmaBomb: `<circle cx="11" cy="14" r="7" fill="#33353d" ${O}/><ellipse cx="11" cy="14" rx="7.5" ry="2.2" fill="none" stroke="#ff9a2e" stroke-width="2.2"/><path d="M15 8l2-3" ${O}/><circle cx="18" cy="4" r="1.8" fill="#ffd23d" ${O}/>`,
  freezePulse: `<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10" stroke="#17203a" stroke-width="4.5" stroke-linecap="round"/><path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10" stroke="#bff3ff" stroke-width="2" stroke-linecap="round"/>`,
  portal: `<circle cx="12" cy="12" r="9" fill="#2a1766" ${O}/><path d="M12 12m-1 0a1 1 0 1 1 2 0 3 3 0 0 1-5 1 5 5 0 0 1 8-5 7 7 0 0 1-3 11" fill="none" stroke="#ff7af8" stroke-width="2.2" stroke-linecap="round"/>`,
};
export function cardGlyph(id: string): string {
  return svg(GLYPH[id] ?? `<circle cx="12" cy="12" r="8" fill="#dfe2e8" ${O}/>`);
}
export const RARITY_GLYPH = {
  common: svg(`<path d="M12 3l8 15H4z" fill="#4ee06a" ${O}/>`),
  rare: svg(`<path d="M12 2l8 10-8 10-8-10z" fill="#3db1ff" ${O}/>`),
  epic: svg(`<path d="M12 2l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17l-5.9 3.2 1.3-6.6L2.5 9l6.6-.8z" fill="#ffc93d" ${O}/>`),
};
export const CHEV = {
  left: svg('<path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  right: svg('<path d="M9 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>'),
};

// ---- Astra's final reward art (props/rewards via ui/kit): the coin, gem, trophy, crown and
// elixir drop everywhere. They sit inside the same <svg viewBox="0 0 24 24"> wrapper, so every
// size rule in the CSS keeps working. (The 3D-lit icons rendered at start-up are no longer used
// for these: her flat-lit pictures match the enamel UI.) ----
const pic = (url: string, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" data-art="1"><image href="${url}" x="-1" y="-1" width="26" height="26"${extra}/></svg>`;
ICON.coin = pic(COIN);
ICON.gem = pic(GEM);
ICON.trophy = pic(TROPHY);
ICON.drop = pic(DROP);
ICON.crown = (fill = '#ffcf33') => fill.toLowerCase() === '#9aa3bd'
  ? pic(CROWN, ' style="filter:grayscale(1) brightness(0.8)" opacity="0.55"') // not earned
  : pic(CROWN);
/** kept for main.ts: the 3D-lit icons arrive after start-up; Astra's art already covers them */
export function useIcons3d(i: { coin?: string; gem?: string; trophy?: string; elixir?: string; crown: Partial<Record<'gold' | 'blue' | 'red', string>> }) {
  // her art wins for coins / gems / trophies / crowns; the approved baked elixir drop (PR #94)
  // goes on the battle HUD's elixir counter (enamel.css reads --elixir-pic, else her kit drop)
  if (i.elixir && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(i.elixir)) document.documentElement.style.setProperty('--elixir-pic', `url("${i.elixir}")`);
}
