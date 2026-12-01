import { CARD_IDS, CARDS, type CardId, type Difficulty } from '@games/chaos-core';

export interface Settings {
  deck: CardId[];
  sound: boolean;
  music: boolean;
  /** 0..1 */
  volume: number;
  musicVolume: number;
  quality: 'auto' | 'low' | 'high';
  /** unit models: the detailed scanned 3D models, or the classic built-in ones */
  models: 'scans' | 'classic';
  difficulty: Difficulty;
  /** (v1 only: progression now lives in the profile, see profile.ts; kept so old saves migrate) */
  trophies: number;
  name: string;
  coins: number;
  gems: number;
}

export const DEFAULT_DECK: CardId[] = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'];
const KEY = 'chaos-clash.settings.v1';

export function loadSettings(): Settings {
  const base: Settings = { deck: DEFAULT_DECK.slice(), sound: true, music: true, volume: 0.8, musicVolume: 0.5, quality: 'auto', models: 'scans', difficulty: 'normal', trophies: 0, name: 'You', coins: 500, gems: 25 };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const v = JSON.parse(raw) as Partial<Settings>;
    if (Array.isArray(v.deck) && v.deck.length === 8 && new Set(v.deck).size === 8 && v.deck.every((c) => c in CARDS)) base.deck = v.deck as CardId[];
    if (typeof v.sound === 'boolean') base.sound = v.sound;
    if (typeof v.music === 'boolean') base.music = v.music;
    const unit = (x: unknown) => typeof x === 'number' && x >= 0 && x <= 1;
    if (unit(v.volume)) base.volume = v.volume!;
    if (unit(v.musicVolume)) base.musicVolume = v.musicVolume!;
    if (v.quality === 'auto' || v.quality === 'low' || v.quality === 'high') base.quality = v.quality;
    if (v.models === 'scans' || v.models === 'classic') base.models = v.models;
    if (v.difficulty === 'easy' || v.difficulty === 'normal' || v.difficulty === 'hard') base.difficulty = v.difficulty;
    if (typeof v.coins === 'number' && v.coins >= 0 && v.coins < 1e9) base.coins = Math.floor(v.coins);
    if (typeof v.gems === 'number' && v.gems >= 0 && v.gems < 1e7) base.gems = Math.floor(v.gems);
    if (typeof v.trophies === 'number' && v.trophies >= 0 && v.trophies < 1e6) base.trophies = Math.floor(v.trophies);
  } catch { /* storage blocked: defaults */ }
  return base;
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/** Player level shown on name plates (cosmetic, from trophies). */
export const levelFor = (trophies: number) => 1 + Math.min(13, Math.floor(trophies / 100));

/** A random 8-card deck for the bot (seeded by the caller's RNG function), from
 *  the cards that drop in the player's arena (all cards when that's fewer than 8). */
export function botDeck(rand: () => number, pool: readonly CardId[] = CARD_IDS): CardId[] {
  const ids = (pool.length >= 8 ? pool : CARD_IDS).filter((c) => !CARDS[c].ability && CARDS[c].rarity !== 'god');
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  // make sure the bot has something that hits air and at least one tank/win condition
  const deck = ids.slice(0, 8);
  const hitsAir = (c: CardId) => CARDS[c].kind === 'spell' || CARDS[c].unit?.targets !== 'ground';
  if (!deck.some((c) => CARDS[c].unit && hitsAir(c))) deck[7] = deck.includes('laserDrone') ? 'hacker' : 'laserDrone';
  if (!deck.some((c) => c === 'mechTitan' || c === 'raptorRider' || c === 'gooMonster')) deck[6] = deck.includes('raptorRider') ? 'gooMonster' : 'raptorRider';
  return Array.from(new Set(deck)).concat(ids.filter((c) => !deck.includes(c))).slice(0, 8);
}
