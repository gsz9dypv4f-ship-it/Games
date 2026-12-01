// Battle emotes: 8 animated faces in the game's outlined style. The player
// equips 4 (Settings); the bot uses them now and then.
const O = 'stroke="#17203a" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"';
const face = (fill: string, inner: string) => `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="25" r="19" fill="${fill}" ${O}/>${inner}</svg>`;

export interface Emote { id: string; text: string; anim: 'bounce' | 'shake' | 'spin' | 'pulse' | 'wobble'; svg: string }

export const EMOTES: Emote[] = [
  { id: 'laugh', text: 'Haha!', anim: 'bounce', svg: face('#ffd23d', `<path d="M14 20q3-4 6 0M28 20q3-4 6 0" fill="none" ${O}/><path d="M13 27h22q-2 10-11 10t-11-10z" fill="#7a1f2a" ${O}/><path d="M17 33q7 4 14 0" fill="#ff7a8a"/><path d="M8 18l-3-3M40 18l3-3" stroke="#3db1ff" stroke-width="3" stroke-linecap="round"/>`) },
  { id: 'wow', text: 'Wow!', anim: 'pulse', svg: face('#ffd23d', `<circle cx="18" cy="21" r="4" fill="#fff" ${O}/><circle cx="30" cy="21" r="4" fill="#fff" ${O}/><circle cx="18" cy="21" r="1.6" fill="#17203a"/><circle cx="30" cy="21" r="1.6" fill="#17203a"/><ellipse cx="24" cy="33" rx="4" ry="5" fill="#7a1f2a" ${O}/>`) },
  { id: 'angry', text: 'Grr!', anim: 'shake', svg: face('#ff6a4a', `<path d="M13 17l8 4M35 17l-8 4" ${O}/><circle cx="18" cy="23" r="2" fill="#17203a"/><circle cx="30" cy="23" r="2" fill="#17203a"/><path d="M16 35q8-6 16 0" fill="none" ${O}/>`) },
  { id: 'gg', text: 'GG!', anim: 'wobble', svg: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 22h5l6-12q4 0 3 6l-1 6h9q4 1 3 5l-3 12q-1 3-4 3H14z" fill="#ffd23d" ${O}/><rect x="6" y="21" width="8" height="22" rx="2" fill="#3db1ff" ${O}/></svg>` },
  { id: 'cry', text: 'Waah!', anim: 'shake', svg: face('#9fd0ff', `<path d="M14 21q4-3 8 0M26 21q4-3 8 0" fill="none" ${O}/><path d="M17 23v10M31 23v10" stroke="#2f86f0" stroke-width="3.5" stroke-linecap="round"/><path d="M17 36q7-5 14 0" fill="none" ${O}/>`) },
  { id: 'cool', text: 'Cool.', anim: 'spin', svg: face('#ffd23d', `<path d="M9 19h30l-2 7q-4 3-8 0l-1-3h-4l-1 3q-4 3-8 0z" fill="#17203a"/><path d="M17 33q7 4 14 0" fill="none" ${O}/>`) },
  { id: 'think', text: 'Hmm...', anim: 'wobble', svg: face('#ffd23d', `<circle cx="18" cy="21" r="2" fill="#17203a"/><circle cx="30" cy="20" r="2" fill="#17203a"/><path d="M15 16l6-1M27 14l6 2" ${O}/><path d="M18 33h10" ${O}/><path d="M30 38q6-2 6-6" fill="#ffb23d" ${O}/>`) },
  { id: 'chaos', text: 'CHAOS!', anim: 'pulse', svg: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="#6d2c9e" ${O}/><path d="M27 6L14 27h9l-4 15 15-22h-9z" fill="#ffe14d" ${O}/></svg>` },
];
export const DEFAULT_EMOTES = ['laugh', 'wow', 'angry', 'gg'];
export const emoteById = (id: string) => EMOTES.find((e) => e.id === id) ?? EMOTES[0];
