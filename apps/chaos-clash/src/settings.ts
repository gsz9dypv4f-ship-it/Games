import { CARDS, type CardId } from '@games/chaos-core';

export interface Settings {
  deck: CardId[];
  sound: boolean;
  music: boolean;
  /** 0..1 */
  volume: number;
  musicVolume: number;
  quality: 'auto' | 'low' | 'medium' | 'high';
  /** unit models: the hand-painted cartoon models built in code ('classic', the default since the
   *  Ultra graphics update), or the scanned 3D models ('scans') */
  models: 'scans' | 'classic';
  /** 2 = settings saved after the Ultra update (older saves stored 'scans' as the old default) */
  modelsV?: number;
  /** (v1 only: progression now lives in the profile, see profile.ts; kept so old saves migrate) */
  trophies: number;
  name: string;
  coins: number;
  gems: number;
}

export const DEFAULT_DECK: CardId[] = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'];
const KEY = 'chaos-clash.settings.v1';

export function loadSettings(): Settings {
  const base: Settings = { deck: DEFAULT_DECK.slice(), sound: true, music: true, volume: 0.8, musicVolume: 0.5, quality: 'auto', models: 'classic', modelsV: 2, trophies: 0, name: 'You', coins: 500, gems: 25 };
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
    if (v.quality === 'auto' || v.quality === 'low' || v.quality === 'medium' || v.quality === 'high') base.quality = v.quality;
    // before the Ultra update 'scans' was everyone's default: only a choice saved since then counts
    if ((v.models === 'scans' || v.models === 'classic') && v.modelsV === 2) base.models = v.models;
    if (typeof v.coins === 'number' && v.coins >= 0 && v.coins < 1e9) base.coins = Math.floor(v.coins);
    if (typeof v.gems === 'number' && v.gems >= 0 && v.gems < 1e7) base.gems = Math.floor(v.gems);
    if (typeof v.trophies === 'number' && v.trophies >= 0 && v.trophies < 1e6) base.trophies = Math.floor(v.trophies);
  } catch { /* storage blocked: defaults */ }
  return base;
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

