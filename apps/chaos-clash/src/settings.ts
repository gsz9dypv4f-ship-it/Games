import { ACCESSIBILITY_DEFAULTS, type MotionPreference, type TeamPalette } from './accessibility';
import { CARDS, type CardId } from '@games/chaos-core';

export interface Settings {
  deck: CardId[];
  sound: boolean;
  music: boolean;
  /** 0..1 */
  volume: number;
  musicVolume: number;
  voiceVolume: number;
  teamPalette: TeamPalette;
  largeText: boolean;
  motion: MotionPreference;
  vibration: boolean;
  quality: 'auto' | 'low' | 'medium' | 'high';
  /** unit models: the scanned 3D models ('scans', the default) or the hand-painted cartoon models
   *  built in code ('classic'); units with no scanned model always use their cartoon model */
  models: 'scans' | 'classic';
  /** which round of the default this choice was saved under: 3 = saved since the scanned models
   *  became the default again (the Ultra update had briefly switched everyone to the cartoon ones) */
  modelsV?: number;
  /** (v1 only: progression now lives in the profile, see profile.ts; kept so old saves migrate) */
  trophies: number;
  name: string;
  coins: number;
  gems: number;
}

export const DEFAULT_DECK: CardId[] = ['scrapBot', 'laserDrone', 'streetBrawler', 'alienSwarm', 'mechTitan', 'turret', 'plasmaBomb', 'freezePulse'];
const KEY = 'chaos-clash.settings.v1';
/** bump to reset everyone's Units choice to the default once */
export const MODELS_V = 3;

export function loadSettings(): Settings {
  const base: Settings = { deck: DEFAULT_DECK.slice(), sound: true, music: true, volume: 0.8, musicVolume: 0.5, voiceVolume: 0.8, ...ACCESSIBILITY_DEFAULTS, quality: 'auto', models: 'scans', modelsV: MODELS_V, trophies: 0, name: 'You', coins: 500, gems: 25 };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const v = JSON.parse(raw) as Partial<Settings>;
    if (Array.isArray(v.deck) && v.deck.length === 8 && new Set(v.deck).size === 8 && v.deck.every((c) => c in CARDS)) base.deck = v.deck as CardId[];
    if (typeof v.sound === 'boolean') base.sound = v.sound;
    if (typeof v.music === 'boolean') base.music = v.music;
    const unit = (x: unknown) => typeof x === 'number' && x >= 0 && x <= 1;
    // Preserve existing listeners' effective mix on migration. Previously volume
    // scaled both voice/SFX and the multiplier on the score.
    if (unit(v.volume)) base.volume = v.volume!;
    base.voiceVolume = unit(v.voiceVolume) ? v.voiceVolume! : base.volume;
    if (unit(v.musicVolume)) base.musicVolume = v.musicVolume!;
    if (!unit(v.voiceVolume)) base.musicVolume *= base.volume / 0.8;
    base.musicVolume = Math.min(1, base.musicVolume);
    if (v.teamPalette === 'blue-amber') base.teamPalette = v.teamPalette;
    if (v.motion === 'reduce') base.motion = v.motion;
    if (typeof v.largeText === 'boolean') base.largeText = v.largeText;
    if (typeof v.vibration === 'boolean') base.vibration = v.vibration;
    if (v.quality === 'auto' || v.quality === 'low' || v.quality === 'medium' || v.quality === 'high') base.quality = v.quality;
    // everyone was reset to the scanned models once (the Ultra update had switched them to the cartoon
    // ones): only a choice saved since then counts
    if ((v.models === 'scans' || v.models === 'classic') && v.modelsV === MODELS_V) base.models = v.models;
    if (typeof v.coins === 'number' && v.coins >= 0 && v.coins < 1e9) base.coins = Math.floor(v.coins);
    if (typeof v.gems === 'number' && v.gems >= 0 && v.gems < 1e7) base.gems = Math.floor(v.gems);
    if (typeof v.trophies === 'number' && v.trophies >= 0 && v.trophies < 1e6) base.trophies = Math.floor(v.trophies);
  } catch { /* storage blocked: defaults */ }
  return base;
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

