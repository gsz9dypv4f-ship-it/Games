// User settings, remembered per browser (best effort: storage can be blocked).

export type QualitySetting = 'auto' | 'low' | 'high';

export interface UserSettings {
  quality: QualitySetting;
  /** 0.2 .. 3, multiplies look speed */
  lookSensitivity: number;
  invertY: boolean;
  effects: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  quality: 'auto',
  lookSensitivity: 1,
  invertY: false,
  effects: true,
};

type Listener = (s: UserSettings) => void;

export class SettingsStore {
  private value: UserSettings;
  private listeners = new Set<Listener>();

  constructor(private readonly key: string) {
    this.value = { ...DEFAULT_SETTINGS, ...this.load() };
  }

  get(): UserSettings {
    return this.value;
  }

  set(patch: Partial<UserSettings>): void {
    this.value = { ...this.value, ...patch };
    try { localStorage.setItem(this.key, JSON.stringify(this.value)); } catch { /* private mode etc. */ }
    for (const l of this.listeners) l(this.value);
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private load(): Partial<UserSettings> {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return {};
      const v = JSON.parse(raw) as Partial<UserSettings>;
      const out: Partial<UserSettings> = {};
      if (v.quality === 'auto' || v.quality === 'low' || v.quality === 'high') out.quality = v.quality;
      if (typeof v.lookSensitivity === 'number' && v.lookSensitivity >= 0.1 && v.lookSensitivity <= 5) out.lookSensitivity = v.lookSensitivity;
      if (typeof v.invertY === 'boolean') out.invertY = v.invertY;
      if (typeof v.effects === 'boolean') out.effects = v.effects;
      return out;
    } catch {
      return {};
    }
  }
}
