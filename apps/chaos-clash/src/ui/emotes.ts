// Toy-enamel battle reactions. Stable IDs keep old loadouts and online emotes compatible.
const O = 'stroke="#182d63" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
const eye = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="3.2" fill="#182d63"/><circle cx="${x-.6}" cy="${y-.75}" r="1" fill="#fff"/>`;
const glint = (d: string) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>`;
const ink = (d: string, fill = 'none') => `<path d="${d}" fill="${fill}" ${O}/>`;
const svg = (s: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${s}</svg>`;
const helmet = (accent: string, enamel: string, expression: string) => svg(
  ink('M6 33 4 22l4-4 2-8 8-5h12l8 5 2 8 4 4-2 11-7 6-11 4-11-4Z',accent)
  + ink('M9 18 14 13h20l5 5v13l-6 6H15l-6-6Z',enamel)
  + glint('M16 9h13 M12 19l4-3h5') + expression
);
const bubble = (shell: string, highlight: string, expression: string) => svg(
  ink('M4 23C4 12 12 5 24 5s20 7 20 18-8 19-20 19S4 35 4 23Z',shell)
  + `<path d="M8 29q8 8 16 8t16-8q-4 11-16 11T8 29" fill="${highlight}" opacity=".75"/>`
  + glint('M10 19q2-6 9-9') + expression
);
const botChest = ink('M11 24h10l4-10h4l3 4-2 6h7l3 4-3 11-4 3H12Z','#ffd551');
export interface Emote { id: string; text: string; anim: 'bounce' | 'shake' | 'spin' | 'pulse' | 'wobble'; svg: string }

export const EMOTES: Emote[] = [
  { id:'laugh', text:'Haha!', anim:'bounce', svg:helmet('#f28a32','#ffe464',ink('M13 23q3-4 7 0m8 0q4-4 7 0') + ink('M14 28h20q-1 8-10 8t-10-8Z','#912850') + glint('M18 30h12')) },
  { id:'wow', text:'Wow!', anim:'pulse', svg:bubble('#ad84ff','#7f63d9',eye(17,21)+eye(31,21)+ink('M21 30q3-5 6 0 2 5-3 6-5-1-3-6Z','#682d8c')+ink('M27 6l5-4 2 4-3 4Z','#ffe163')) },
  { id:'angry', text:'Grr!', anim:'shake', svg:helmet('#ed6f73','#ffa878',ink('M13 20l8 4m14-4-8 4')+eye(17,24)+eye(31,24)+ink('M17 34q7-7 14 0','#a93055')) },
  { id:'gg', text:'GG!', anim:'wobble', svg:svg(ink('M9 32 4 25l9-9 10 5 11-9 10 10-9 13-15 8Z','#7aeed2')+botChest+ink('M7 25h8v16H7Z','#49aaff')+glint('M12 27h1m15-2h8')+ink('M35 9l2-6 4 4-2 4Z','#fff0a3')) },
  { id:'cry', text:'Waah!', anim:'shake', svg:bubble('#89d3ff','#5289e8',ink('M12 20q4-4 8 0m8 0q4-4 8 0')+ink('M17 35q7-8 14 0','#365fa9')+ink('M15 23 11 31q3 5 7 0Z M34 23l-3 8q4 5 7 0Z','#57f7ee')) },
  { id:'cool', text:'Cool.', anim:'spin', svg:helmet('#66c8b7','#b2f66d',ink('M10 17h28l-3 9-6 2-4-6h-2l-4 6-6-2Z','#1d3572')+glint('M14 20l4 4m11-4 4 4')+ink('M21 32q5 3 10-2')) },
  { id:'think', text:'Hmm...', anim:'wobble', svg:bubble('#ffdd74','#f1a845',eye(16,21)+eye(29,20)+ink('M13 14l6 1m7-4 7-2M17 31h9')+ink('M41 28l3 3v7l-7 3-9-3v-5l4-3h4l1-5Z','#ffa34d')+glint('M31 35h5')) },
  { id:'chaos', text:'CHAOS!', anim:'pulse', svg:svg(ink('M24 3 32 9l9 1 1 10 4 7-6 6-3 9-9-1-8 4-6-7-9-3 2-8-4-9 8-5 5-7Z','#e887ff')+ink('M27 8 13 27h10l-3 13 16-21h-10Z','#ffe85c')+glint('M9 21l3-3m20-7 4 4')) },
  { id:'yeticheer', text:'Yeti Cheer!', anim:'bounce', svg:svg(
    ink('M6 29l3-8-2-9 8 2 3-8 6 5 6-5 3 8 8-2-2 9 3 8-5 7-6 1-7 6-7-6-6-1Z','#d5f5ff')
    +ink('M12 22q12-10 24 0v8q0 7-12 7t-12-7Z','#79d5ff')
    +ink('M15 23q3-4 6 0m6 0q3-4 6 0')
    +ink('M16 29h16q-2 6-8 6t-8-6Z','#28578b')
    +glint('M8 28l4 4M36 16l2 3')+ink('M42 8l2-4 2 5-4 3Z','#ffdb5f')) },
  { id:'neonarcadesalute', text:'Arcade Salute!', anim:'wobble', svg:svg(
    ink('M14 9 20 5h10l7 4 5 10v13l-6 7-12 4-12-4-6-7V19Z','#ad5cf3')
    +ink('M11 19 16 14h17l5 5v11l-5 5H17l-6-5Z','#59e8ff')
    +ink('M13 23h24l-2 7h-7l-3-4-3 4h-7Z','#16326f')
    +glint('M15 17l3-2h7m-9 10h4m9 0h3')
    +ink('M19 3v6m10-4 1 5 M21 37h8')
    +ink('M42 5l2 4 5 1-4 3v5l-3-3h-4l2-4-2-3Z','#ffdc71')) },
  { id:'junkyardbonk', text:'Scrap Bonk!', anim:'shake', svg:svg(
    ink('M7 21l10-9h18l8 7-3 17-7 6H15l-7-7Z','#f39d51')+ink('M5 23h8v10H5Z M34 11h7v7h-7Z','#ffdf72')
    +ink('M19 23h13v5H19Z','#314068')+eye(24,24)+ink('M19 34l8 2 7-3')+glint('M13 20l5-4h11')
    +ink('M31 4l8-3-3 7Z','#fff38d')) },
  { id:'alienblinks', text:'Alien Blinks!', anim:'pulse', svg:svg(
    ink('M5 24q0-7 8-12l4-7 7 5 7-5 5 7q8 5 8 12 0 12-10 16H14Q5 35 5 24Z','#bcf26b')
    +ink('M12 24q4-8 12-8t13 8q-4 8-13 8t-12-8Z','#955eff')+eye(24,24)+glint('M10 21l4-5m12-3h4')
    +ink('M19 36q5 3 10 0')) },
  { id:'labboil', text:'Lab Boil!', anim:'bounce', svg:svg(
    ink('M18 6h12v8l11 15q4 10-9 13H16Q3 39 7 29l11-15Z','#74ecd1')+ink('M11 29q8-3 13 0t14 0l2 5-7 6H15l-7-6Z','#517ee6')
    +ink('M17 4h14v5H17Z','#f4cf66')+eye(19,29)+eye(29,27)+ink('M21 34q3 4 7 0')
    +glint('M15 26l7-10')+ink('M37 7l3-3 4 5-3 4-5-3Z','#92f4ff')) },
  { id:'overload', text:'Overload!', anim:'pulse', svg:svg(
    ink('M8 15l7-6 2-6 7 4 7-4 2 6 7 6 4 13-6 10-7 3-7 4-7-4-7-3-6-10Z','#ef6da9')
    +ink('M12 18l5-5h14l5 5v10l-4 6H16l-4-6Z','#ffb44e')
    +ink('M20 16l-5 9h7l-3 7 12-14-7 2 2-6Z','#fff386')
    +ink('M33 25l5 2-2 4h-8l2-3Z','#8954e4')+glint('M12 17l5-4m15-3 4 3')) },
];
export const DEFAULT_EMOTES = ['laugh', 'wow', 'angry', 'gg'];
export const emoteById = (id: string) => EMOTES.find((e) => e.id === id) ?? EMOTES[0];
