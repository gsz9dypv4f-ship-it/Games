import { CARD_IDS, CARDS, type CardId, type Difficulty } from '@games/chaos-core';

export interface Settings {
  deck: CardId[];
  sound: boolean;
  music: boolean;
  quality: 'auto' | 'low' | 'high';
  difficulty: Difficulty;
}

export const DEFAULT_DECK: CardId[] = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'];
const KEY = 'chaos-clash.settings.v1';

export function loadSettings(): Settings {
  const base: Settings = { deck: DEFAULT_DECK.slice(), sound: true, music: true, quality: 'auto', difficulty: 'normal' };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const v = JSON.parse(raw) as Partial<Settings>;
    if (Array.isArray(v.deck) && v.deck.length === 8 && new Set(v.deck).size === 8 && v.deck.every((c) => c in CARDS)) base.deck = v.deck as CardId[];
    if (typeof v.sound === 'boolean') base.sound = v.sound;
    if (typeof v.music === 'boolean') base.music = v.music;
    if (v.quality === 'auto' || v.quality === 'low' || v.quality === 'high') base.quality = v.quality;
    if (v.difficulty === 'easy' || v.difficulty === 'normal' || v.difficulty === 'hard') base.difficulty = v.difficulty;
  } catch { /* storage blocked: defaults */ }
  return base;
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/** A random 8-card deck for the bot (seeded by the caller's RNG function). */
export function botDeck(rand: () => number): CardId[] {
  const ids = CARD_IDS.slice();
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  // make sure the bot has something that hits air and at least one tank/win condition
  const deck = ids.slice(0, 8);
  const hitsAir = (c: CardId) => CARDS[c].kind === 'spell' || CARDS[c].unit?.targets !== 'ground';
  if (!deck.some((c) => CARDS[c].unit && hitsAir(c))) deck[7] = deck.includes('laserDrone') ? 'hacker' : 'laserDrone';
  if (!deck.some((c) => c === 'mechTitan' || c === 'raptorRider' || c === 'gooMonster')) deck[6] = deck.includes('raptorRider') ? 'gooMonster' : 'raptorRider';
  return Array.from(new Set(deck)).concat(CARD_IDS.filter((c) => !deck.includes(c))).slice(0, 8);
}
