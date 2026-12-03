// Sound: CC0 sample packs (Kenney + OpenGameArt, see README credits) packed
// into one sprite (public/audio/sfx.mp3 + sfx.json), LAYERED with small
// WebAudio synth parts so every hit has a body: thump (low pitch-drop sine)
// + crunch (sample) + sparkle (high chimes / noise). Each clip is levelled by
// its measured loudness, varied slightly in pitch so repeats don't sound
// robotic, rate-limited in big fights, and everything runs through a gentle
// compressor so nothing gets harsh.
// Music: separate calm menu loop and an energetic battle loop that speeds up
// and brightens for Double Elixir and again for Overtime (with a stinger).
import type { CardId } from '@games/chaos-core';

export type Sfx = 'click' | 'tab' | 'deny' | 'offer' | 'unstoppable' | 'pick' | 'win' | 'lose' | 'draw' | 'towerHit' | 'towerShot' | 'towerFall' | 'crown'
  | 'double' | 'overtime' | 'stomp' | 'boomFall' | 'boom' | 'freeze' | 'portal' | 'hack' | 'zap' | 'draw1' | 'place' | 'elixirFull';
export type UnitSound = 'deploy' | 'attack' | 'death';
/** unit sound sets (miniBot / smallGoo reuse their parent's, pitched up) */
export type VoiceId = CardId | 'miniBot' | 'smallGoo';
type Track = 'menu' | 'battle';
interface Clip { o: number; d: number; rms: number }
interface PlayOpts { gain?: number; rate?: number; delay?: number; vary?: number; dur?: number }

const BASE = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
const TARGET_RMS = -17; // dB: every clip is levelled to this before its own gain

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private musicTone!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private sprite: AudioBuffer | null = null;
  private clips: Record<string, Clip> = {};
  private tracks: Partial<Record<Track, AudioBuffer>> = {};
  private loading: Partial<Record<Track, Promise<void>>> = {};
  private current: { track: Track; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wanted: Track = 'menu';
  private level = 0;
  private last = new Map<string, number>();
  private voices = 0;
  sound = true;
  music = true;
  volume = 0.8;
  musicVolume = 0.5;

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.18;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.connect(comp);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicTone = this.ctx.createBiquadFilter();
      this.musicTone.type = 'highshelf'; this.musicTone.frequency.value = 3000; this.musicTone.gain.value = 0;
      this.musicBus = this.ctx.createGain();
      this.musicTone.connect(this.musicBus);
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.apply();
      void this.loadSprite();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** true once the sample sprite is decoded (tests / debug) */
  get ready() { return !!this.sprite; }

  /** sound files downloaded during the loading screen (decoded later, once sound is unlocked) */
  private raw = new Map<string, Promise<ArrayBuffer>>();
  private rawJson: Promise<unknown> | null = null;

  /** Download every sound file now (the loading screen), so nothing is fetched mid-battle. */
  async prefetch(): Promise<void> {
    const get = (path: string) => { let p = this.raw.get(path); if (!p) { p = fetch(BASE + path).then((r) => { if (!r.ok) throw new Error(`${path} ${r.status}`); return r.arrayBuffer(); }); this.raw.set(path, p); } return p; };
    this.rawJson ??= fetch(BASE + 'audio/sfx.json').then((r) => r.json());
    await Promise.all([this.rawJson, get('audio/sfx.mp3'), get('audio/menu.mp3'), get('audio/battle.mp3')].map((p) => p.catch(() => null)));
  }

  private async fetchBuffer(path: string): Promise<AudioBuffer> {
    const pre = this.raw.get(path);
    this.raw.delete(path); // decodeAudioData takes the bytes over
    const data = pre ? await pre.catch(() => fetch(BASE + path).then((r) => r.arrayBuffer())) : await (await fetch(BASE + path)).arrayBuffer();
    return await new Promise<AudioBuffer>((ok, bad) => this.ctx!.decodeAudioData(data, ok, bad)); // callback form for older Safari
  }

  private async loadSprite() {
    try {
      const [meta, buf] = await Promise.all([(this.rawJson ?? fetch(BASE + 'audio/sfx.json').then((r) => r.json())) as Promise<Record<string, Clip>>, this.fetchBuffer('audio/sfx.mp3')]);
      this.clips = meta;
      this.sprite = buf;
    } catch (err) { console.warn('sfx sprite failed, using synth only', err); }
  }

  setSound(on: boolean) { this.sound = on; this.apply(); }
  setMusic(on: boolean) { this.music = on; this.apply(); if (on) this.startMusic(); }
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); this.apply(); }
  setMusicVolume(v: number) { this.musicVolume = Math.max(0, Math.min(1, v)); this.apply(); }

  private apply() {
    if (!this.ctx) return;
    this.master.gain.value = this.sound ? this.volume : 0;
    this.musicBus.gain.value = this.music ? 0.55 * this.musicVolume : 0;
  }

  // ------------------------------------------------------------ primitives

  /** play a clip from the sprite */
  private s(key: string, o: PlayOpts = {}) {
    const c = this.clips[key];
    if (!this.ctx || !this.sprite || !c) return;
    const t = this.ctx.currentTime + (o.delay ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.sprite;
    const vary = o.vary ?? 0.06;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * vary);
    const g = this.ctx.createGain();
    g.gain.value = Math.min(3, Math.pow(10, (TARGET_RMS - c.rms) / 20)) * (o.gain ?? 1) * 0.5;
    src.connect(g).connect(this.sfxBus);
    const dur = Math.min(c.d, o.dur ?? c.d);
    src.start(t, c.o, dur);
    if (o.dur && o.dur < c.d) { g.gain.setValueAtTime(g.gain.value, t + dur * 0.7); g.gain.linearRampToValueAtTime(0, t + dur); }
  }

  /** "thump": a short sine that drops in pitch - the body of every hit */
  private thump(freq: number, dur: number, vol: number, when = 0, to = 0.45) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(25, freq * to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t); o.stop(t + dur + 0.02);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, when = 0, vibrato = 0) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    if (vibrato) {
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = 18; lg.gain.value = freq * vibrato;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.02);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t); o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, from: number, to: number, when = 0, type: BiquadFilterType = 'lowpass', q = 0.7) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  /** "sparkle": a few quick high chimes - the satisfying top of a reward sound */
  private sparkle(vol = 0.05, when = 0, n = 4) {
    for (let i = 0; i < n; i++) this.tone(2200 + Math.random() * 1600, 0.18, 'sine', vol, undefined, when + i * 0.035);
  }

  /** rate limiting so big fights don't turn into a wall of noise */
  private gate(key: string, gap: number): boolean {
    if (!this.ctx || !this.sound) return false;
    const now = this.ctx.currentTime;
    if (now - (this.last.get(key) ?? -1) < gap) return false;
    this.last.set(key, now);
    return true;
  }

  // ------------------------------------------------------------ UI / match

  play(name: Sfx) {
    const gaps: Partial<Record<Sfx, number>> = { towerHit: 0.11, towerShot: 0.09, zap: 0.06, click: 0.03, stomp: 0.12, draw1: 0.08 };
    if (!this.gate(name, gaps[name] ?? 0.02)) return;
    switch (name) {
      case 'click': this.s('ui_select', { gain: 0.7, vary: 0.03 }); this.thump(420, 0.05, 0.08, 0, 0.7); break;
      case 'tab': this.s('ui_tab', { gain: 0.7 }); this.thump(300, 0.06, 0.06); break;
      case 'draw1': this.s('ui_click', { gain: 0.35, rate: 1.3 }); break;
      case 'deny': this.s('ui_deny', { gain: 0.8 }); this.thump(140, 0.12, 0.12, 0, 0.8); break;
      case 'place': this.s('ui_drop', { gain: 0.8 }); this.thump(110, 0.16, 0.35); this.s('cloth', { gain: 0.35, rate: 1.3 }); break;
      case 'elixirFull': this.s('ui_glass', { gain: 0.6, rate: 1.2 }); this.sparkle(0.035, 0.02, 3); break;
      case 'offer': this.s('j_offer', { gain: 0.75, vary: 0 }); this.sparkle(0.03, 0.1); break;
      // Update E: an UNSTOPPABLE upgrade - a rising brass stab, a low boom and a shower of sparkles
      case 'unstoppable': this.s('j_overtime', { gain: 0.8, vary: 0, rate: 1.12 }); this.s('boom_low', { gain: 0.55, delay: 0.08 }); this.thump(70, 0.5, 0.45, 0.08); this.brass([294, 370, 440, 587], 0.9, 0.05, 1.1); this.sparkle(0.08, 0.25, 10); break;
      case 'pick': this.s('j_pick', { gain: 0.9, vary: 0 }); this.thump(160, 0.2, 0.3); this.sparkle(0.05, 0.15, 6); break;
      case 'crown': this.s('j_crown', { gain: 0.9, vary: 0 }); this.sparkle(0.06, 0.05, 6); break;
      case 'towerHit': this.s('metal_hit1', { gain: 0.45, rate: 1.1, vary: 0.1 }); this.thump(130, 0.1, 0.12); break;
      case 'towerShot': this.s('shoot', { gain: 0.35, rate: 1.15, vary: 0.08 }); break;
      case 'towerFall':
        this.thump(70, 0.9, 0.9, 0, 0.35);
        this.s('boom_crunch_big', { gain: 1.1, vary: 0.02 });
        this.s('boom_low', { gain: 0.9, rate: 0.8 });
        this.s('rock_break', { gain: 1.2, delay: 0.12 });
        this.s('wood_break', { gain: 1.0, delay: 0.3 });
        break;
      case 'double': this.s('j_double', { gain: 0.9, vary: 0 }); this.hiss(0.8, 0.08, 800, 9000, 0, 'bandpass', 2); this.thump(100, 0.3, 0.3, 0.9); break;
      case 'overtime': this.s('j_overtime', { gain: 0.9, vary: 0 }); this.s('boom_low', { gain: 0.6, delay: 0.05 }); this.thump(60, 0.5, 0.5, 0.05); break;
      case 'stomp': this.s('boom_low', { gain: 0.45, rate: 1.5 }); this.thump(55, 0.3, 0.45); break;
      case 'boomFall': this.tone(1700, 0.6, 'sine', 0.05, 380); this.hiss(0.6, 0.03, 6000, 1500, 0, 'bandpass', 3); break;
      case 'boom':
        this.thump(85, 0.6, 0.8, 0, 0.35);
        this.s('boom_crunch', { gain: 1.0 });
        this.s('blast', { gain: 0.7 });
        this.s('firework', { gain: 0.35, delay: 0.25, rate: 1.2 }); // crackle of embers
        break;
      case 'freeze': this.s('ice', { gain: 0.8 }); this.sparkle(0.05, 0, 6); this.thump(200, 0.15, 0.15); break;
      case 'portal': this.s('portal', { gain: 0.8 }); this.thump(90, 0.4, 0.2, 0.35, 1.5); break;
      case 'hack': this.s('zap', { gain: 0.5, rate: 1.2 }); break;
      case 'zap': this.s('laser_s', { gain: 0.4 }); break;
      case 'win':
        this.s('j_win', { gain: 1, vary: 0 });
        this.s('j_win2', { gain: 0.9, vary: 0, delay: 1.05 });
        this.thump(130, 0.3, 0.4); this.thump(130, 0.3, 0.4, 1.05);
        this.brass([523, 659, 784, 1047], 2.1, 0.06);
        this.hiss(1.4, 0.06, 12000, 6000, 2.05, 'highpass'); // cymbal
        this.sparkle(0.05, 2.1, 8);
        break;
      case 'lose': this.s('j_lose', { gain: 0.9, vary: 0 }); this.thump(90, 0.6, 0.35, 0.9, 0.5); this.brass([196, 233, 294], 1.1, 0.04, 1.2); break;
      case 'draw': this.s('j_draw', { gain: 0.9, vary: 0 }); break;
    }
  }

  /** soft brassy chord (detuned saws through a low-pass) for fanfare endings */
  private brass(notes: number[], when: number, vol: number, dur = 1.4) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(3200, t + 0.15); f.frequency.linearRampToValueAtTime(1400, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.sfxBus);
    for (const n of notes) for (const det of [-6, 6]) {
      const o = c.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = n; o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
  }

  // ------------------------------------------------------------ units & spells

  /** A unit's own sound: every unit has distinct deploy / attack / death layers. */
  unit(id: VoiceId, what: UnitSound) {
    const gap = what === 'attack' ? 0.1 : what === 'death' ? 0.05 : 0.03;
    if (!this.gate(`${id}:${what}`, gap)) return;
    if (this.voices > 12) return;
    this.voices++;
    setTimeout(() => this.voices--, 220);
    const small = id === 'miniBot' || id === 'smallGoo';
    const r = small ? 1.3 : 1;
    const base = id === 'miniBot' ? 'scrapBot' : id === 'smallGoo' ? 'gooMonster' : id;
    const D = what === 'deploy', A = what === 'attack';
    switch (base) {
      case 'scrapBot':
        if (D) { this.s('metal_pot', { gain: 0.6, rate: 1.2 * r, dur: 0.5 }); this.s('metal_click', { gain: 0.8, delay: 0.12 }); this.thump(150 * r, 0.12, 0.25); }
        else if (A) { this.s('metal_hit2', { gain: 0.55, rate: 1.25 * r }); this.s('chop', { gain: 0.5, rate: r }); this.thump(180, 0.08, 0.15); }
        else { this.s('metal_fall', { gain: 1.1, rate: r }); this.s('break1', { gain: 0.5, rate: 1.2 * r }); this.thump(110, 0.2, 0.3); }
        break;
      case 'laserDrone':
        if (D) { this.s('forcefield', { gain: 0.5, rate: 1.4, dur: 0.5 }); }
        else if (A) { this.s('laser_s', { gain: 0.45 }); this.sparkle(0.015, 0.04, 1); }
        else { this.s('boom_small', { gain: 0.7, rate: 1.2 }); this.s('glitch', { gain: 0.6 }); this.thump(120, 0.25, 0.3); }
        break;
      case 'streetBrawler':
        if (D) { this.s('cloth', { gain: 0.6 }); this.s('punch_m1', { gain: 0.7, delay: 0.08 }); this.thump(95, 0.18, 0.4, 0.08); }
        else if (A) { this.s(Math.random() < 0.5 ? 'punch_h1' : 'punch_h2', { gain: 0.85 }); this.thump(90, 0.15, 0.45); }
        else { this.s('punch_h2', { gain: 0.8, rate: 0.85 }); this.s('wind', { gain: 0.45, dur: 0.6 }); this.thump(70, 0.3, 0.35); }
        break;
      case 'alienSwarm':
        if (D) { this.s('slime', { gain: 0.6, rate: 1.7 }); for (let i = 0; i < 4; i++) this.tone(1500 + Math.random() * 900, 0.04, 'square', 0.025, undefined, i * 0.05); }
        else if (A) { this.s('slice', { gain: 0.3, rate: 1.6 }); }
        else { this.tone(500, 0.08, 'sine', 0.18, 1500); this.s('slime', { gain: 0.5, rate: 2.0 }); }
        break;
      case 'hacker':
        if (D) { this.s('computer', { gain: 0.35, dur: 0.6 }); this.s('ui_confirm', { gain: 0.4, rate: 1.3 }); }
        else if (A) { this.s('elec_short', { gain: 0.35, rate: 1.1, dur: 0.35 }); }
        else { this.s('glitch', { gain: 0.8 }); this.s('emp', { gain: 0.5, rate: 1.2 }); }
        break;
      case 'mechTitan':
        if (D) { this.s('thruster', { gain: 0.5, dur: 0.6 }); this.s('boom_low', { gain: 0.8, delay: 0.45 }); this.s('metal_hit1', { gain: 0.6, delay: 0.45, rate: 0.7 }); this.thump(55, 0.5, 0.7, 0.45); }
        else if (A) { this.s('punch_h1', { gain: 0.9, rate: 0.7 }); this.s('boom_crunch', { gain: 0.5, rate: 1.3, dur: 0.5 }); this.thump(60, 0.35, 0.7); }
        else { this.s('boom_crunch_big', { gain: 0.9 }); this.s('metal_fall', { gain: 1.0, delay: 0.2, rate: 0.8 }); this.thump(50, 0.6, 0.7); }
        break;
      case 'raptorRider':
        if (D) { this.tone(1100, 0.32, 'sawtooth', 0.05, 650, 0, 0.06); this.s('footstep', { gain: 0.8, delay: 0.1 }); this.s('footstep', { gain: 0.8, delay: 0.22, rate: 1.1 }); }
        else if (A) { this.s('slice2', { gain: 0.6, rate: 1.1 }); this.s('chop', { gain: 0.5, rate: 0.9 }); this.thump(120, 0.1, 0.25); }
        else { this.tone(950, 0.38, 'sawtooth', 0.05, 300, 0, 0.08); this.s('metal_fall', { gain: 0.8, rate: 1.2 }); }
        break;
      case 'gooMonster':
        if (D) { this.s('slime2', { gain: 0.9, rate: r }); this.thump(90 * r, 0.3, 0.4); }
        else if (A) { this.s('splash', { gain: 0.45, rate: 1.25 * r, dur: 0.5 }); this.s('slime', { gain: 0.6, rate: r }); this.thump(80 * r, 0.2, 0.35); }
        else { this.s('splash', { gain: 0.8, rate: r }); this.s('slime2', { gain: 0.8, rate: 1.2 * r, delay: 0.05 }); this.thump(70, 0.35, 0.45); }
        break;
      case 'turret':
        if (D) { this.s('door_mech', { gain: 0.7 }); this.s('metal_click', { gain: 0.8, delay: 0.25 }); this.thump(120, 0.15, 0.3, 0.25); }
        else if (A) { this.s('heavyshot', { gain: 0.4, rate: 1.1 }); }
        else { this.s('break1', { gain: 0.6 }); this.s('boom_small', { gain: 0.7 }); this.thump(90, 0.3, 0.4); }
        break;
      case 'plasmaBomb': this.play(D ? 'boomFall' : 'boom'); break;
      case 'freezePulse': this.play('freeze'); break;
      case 'portal': this.play('portal'); break;
      // ---- M3 cards ----
      case 'ratPack':
        if (D) { this.s('slime', { gain: 0.4, rate: 2.2 }); for (let i = 0; i < 3; i++) this.tone(2200 + Math.random() * 800, 0.05, 'square', 0.03, 1600, i * 0.06); }
        else if (A) { this.s('slice', { gain: 0.25, rate: 1.9 }); }
        else { this.tone(1800, 0.12, 'square', 0.05, 900); this.s('splash', { gain: 0.3, rate: 1.8, dur: 0.3 }); }
        break;
      case 'rocketKid':
        if (D) { this.s('thruster', { gain: 0.4, rate: 1.4, dur: 0.5 }); this.s('ui_confirm', { gain: 0.3, rate: 1.5 }); }
        else if (A) { this.s('shoot', { gain: 0.35, rate: 1.3 }); this.s('firework', { gain: 0.2, rate: 1.6, delay: 0.05, dur: 0.3 }); }
        else { this.s('boom_small', { gain: 0.6, rate: 1.3 }); this.s('glitch', { gain: 0.3 }); }
        break;
      case 'teslaCoil':
        if (D) { this.s('door_mech', { gain: 0.6 }); this.s('charge', { gain: 0.5, delay: 0.2, dur: 0.6 }); }
        else if (A) { this.s('elec_short', { gain: 0.45, rate: 0.9, dur: 0.3 }); this.s('zap', { gain: 0.3, rate: 0.8 }); }
        else { this.s('emp', { gain: 0.6 }); this.s('break1', { gain: 0.5 }); }
        break;
      case 'meteorStrike': if (D) { this.s('wind', { gain: 0.6, rate: 0.8, dur: 1.2 }); } else { this.play('boom'); this.s('rock_break', { gain: 1.0, delay: 0.05 }); this.thump(45, 0.6, 0.8); } break;
      case 'gravityWell': this.s('portal', { gain: 0.7, rate: 0.6 }); this.s('forcefield', { gain: 0.5, rate: 0.6, dur: 1.2 }); this.thump(55, 0.8, 0.5); break;
      case 'cyberYeti':
        if (D) { this.s('ice', { gain: 0.8 }); this.s('boom_low', { gain: 0.6, rate: 1.2, delay: 0.1 }); this.thump(70, 0.4, 0.6, 0.1); }
        else if (A) { this.s('punch_h1', { gain: 0.8, rate: 0.85 }); this.s('ice2', { gain: 0.5, delay: 0.05 }); this.thump(80, 0.2, 0.5); }
        else { this.s('ice', { gain: 0.9, rate: 0.8 }); this.s('boom_crunch', { gain: 0.6 }); }
        break;
      case 'octoOverlord':
        if (D) { this.s('slime2', { gain: 0.7, rate: 0.8 }); this.s('computer', { gain: 0.3, rate: 0.8, delay: 0.2, dur: 0.5 }); }
        else if (A) { this.s('laser_r', { gain: 0.35, rate: 0.8 }); this.s('slime', { gain: 0.3, rate: 1.4 }); }
        else { this.s('splash', { gain: 0.9, rate: 0.8 }); this.s('slime2', { gain: 0.7 }); this.thump(60, 0.4, 0.5); }
        break;
      case 'stormWyrm':
        if (D) { // entrance: a thunderclap, a deep roar, heavy wing beats
          this.s('boom_crunch_big', { gain: 0.9, rate: 0.7 }); this.s('emp', { gain: 0.5, rate: 0.7, delay: 0.05 });
          this.s('earth', { gain: 0.9, rate: 0.55, delay: 0.35, dur: 1.2 }); this.thump(42, 0.7, 0.9, 0.35);
          for (let i = 0; i < 3; i++) this.s('cloth', { gain: 0.6, rate: 0.55, delay: 0.6 + i * 0.38, dur: 0.3 });
        } else if (A) { this.s('elec_short', { gain: 0.5, rate: 0.75, dur: 0.4 }); this.s('zap', { gain: 0.4, rate: 0.6, delay: 0.04 }); this.s('wind', { gain: 0.25, rate: 1.4, dur: 0.3 }); }
        else { this.s('earth', { gain: 0.8, rate: 0.5, dur: 1.0 }); this.s('emp', { gain: 0.7 }); this.s('boom_crunch_big', { gain: 0.8, delay: 0.4 }); this.thump(40, 0.6, 0.9, 0.4); }
        break;
      // ---- Update A cards ----
      case 'voidColossus':
        if (D) { this.s('portal', { gain: 0.8, rate: 0.45, dur: 1.4 }); this.s('rock_break', { gain: 1.0, rate: 0.6, delay: 0.3 }); this.thump(36, 0.8, 0.9, 0.3); this.s('earth', { gain: 0.8, rate: 0.5, delay: 0.5, dur: 1.0 }); }
        else if (A) { this.s('rock_break', { gain: 0.8, rate: 0.75 }); this.thump(45, 0.35, 0.7); }
        else { this.s('rock_break', { gain: 1.0, rate: 0.55 }); this.s('portal', { gain: 0.6, rate: 0.5, delay: 0.1 }); this.thump(35, 0.7, 0.9); }
        break;
      case 'ravenQueen':
        if (D) { for (let i = 0; i < 3; i++) this.s('cloth', { gain: 0.55, rate: 1.1, delay: i * 0.18, dur: 0.25 }); this.s('portal', { gain: 0.4, rate: 1.3, delay: 0.2, dur: 0.6 }); this.tone(1300, 0.18, 'sawtooth', 0.04, 700, 0.3); }
        else if (A) { this.s('laser_r', { gain: 0.3, rate: 0.7 }); this.tone(1500, 0.08, 'square', 0.025, 900); }
        else { this.s('cloth', { gain: 0.7, rate: 0.8 }); this.tone(900, 0.4, 'sawtooth', 0.05, 300); }
        break;
      case 'mechaShark':
        if (D) { this.s('earth', { gain: 0.7, rate: 1.3, dur: 0.8 }); this.s('door_mech', { gain: 0.5, rate: 0.8, delay: 0.1 }); }
        else if (A) { this.s('metal_hit1', { gain: 0.7, rate: 1.1 }); this.s('slice', { gain: 0.3, rate: 0.8, delay: 0.03 }); }
        else { this.s('break1', { gain: 0.7, rate: 0.8 }); this.s('boom_small', { gain: 0.6 }); }
        break;
      case 'graffitiKid':
        if (D) { this.s('ui_confirm', { gain: 0.35, rate: 1.3 }); this.s('wind', { gain: 0.3, rate: 2.2, dur: 0.25, delay: 0.1 }); }
        else if (A) { this.s('wind', { gain: 0.35, rate: 2.6, dur: 0.2 }); this.tone(5200, 0.12, 'sawtooth', 0.012, 4800); }
        else { this.s('splash', { gain: 0.6, rate: 1.5 }); this.s('glitch', { gain: 0.25 }); }
        break;
      case 'skateGoblins':
        if (D) { this.s('wood_break', { gain: 0.3, rate: 1.8 }); this.tone(900, 0.1, 'square', 0.03, 1400, 0.1); this.tone(1100, 0.08, 'square', 0.03, 1600, 0.2); }
        else if (A) { this.s('punch_h1', { gain: 0.45, rate: 1.5 }); }
        else { this.s('wood_break', { gain: 0.5, rate: 1.4 }); this.tone(700, 0.2, 'square', 0.03, 300); }
        break;
      case 'bubbleCannon':
        if (D) { this.s('door_mech', { gain: 0.5, rate: 1.2 }); this.s('splash', { gain: 0.4, rate: 1.6, delay: 0.25 }); }
        else if (A) { this.s('splash', { gain: 0.35, rate: 2.2, dur: 0.25 }); this.tone(600, 0.15, 'sine', 0.05, 1400); }
        else { this.s('splash', { gain: 0.8, rate: 1.2 }); this.s('break1', { gain: 0.4, rate: 1.3 }); }
        break;
      case 'fireflyDrones':
        if (D) { for (let i = 0; i < 4; i++) this.tone(2400 + i * 200, 0.06, 'sine', 0.02, 2800, i * 0.05); }
        else if (A) { this.s('zap', { gain: 0.15, rate: 1.8 }); }
        else { this.tone(1800, 0.1, 'sine', 0.03, 600); }
        break;
      case 'pogoBot':
        if (D) { this.tone(300, 0.15, 'sine', 0.06, 900); this.s('metal_click', { gain: 0.5, delay: 0.1 }); }
        else if (A) { this.s('metal_hit1', { gain: 0.5, rate: 1.4 }); }
        else { this.tone(800, 0.25, 'sine', 0.05, 200); this.s('break1', { gain: 0.5, rate: 1.3 }); }
        break
      // ---- Update C cards ----
      case 'sabreTooth':
        if (D) { this.tone(220, 0.45, 'sawtooth', 0.06, 120, 0, 0.1); this.s('footstep', { gain: 0.7, delay: 0.12 }); }
        else if (A) { this.s('slice2', { gain: 0.6, rate: 0.9 }); this.tone(260, 0.15, 'sawtooth', 0.04, 140); this.thump(110, 0.1, 0.25); }
        else { this.tone(300, 0.5, 'sawtooth', 0.05, 90); this.s('cloth', { gain: 0.5, rate: 0.8 }); }
        break;
      case 'ninjaFrog':
        if (D) { this.s('wind', { gain: 0.35, rate: 2.4, dur: 0.25 }); this.tone(400, 0.12, 'sine', 0.06, 180, 0.1); this.tone(380, 0.1, 'sine', 0.05, 170, 0.25); }
        else if (A) { this.s('slice', { gain: 0.35, rate: 1.6 }); this.tone(900, 0.07, 'sine', 0.05, 300); }
        else { this.s('splash', { gain: 0.5, rate: 1.8, dur: 0.3 }); this.tone(350, 0.25, 'sine', 0.05, 120); }
        break;
      case 'boomBox':
        if (D) { this.s('door_mech', { gain: 0.5, rate: 1.1 }); for (let i = 0; i < 4; i++) this.thump(60, 0.12, 0.35, 0.15 + i * 0.18); }
        else if (A) { this.thump(48, 0.3, 0.8); this.s('boom_low', { gain: 0.45, rate: 1.4, dur: 0.35 }); this.tone(110, 0.25, 'square', 0.04, 55); }
        else { this.s('break1', { gain: 0.6 }); this.s('glitch', { gain: 0.5 }); this.tone(400, 0.4, 'sawtooth', 0.04, 60); }
        break;
      case 'jetpackChimp':
        if (D) { this.s('thruster', { gain: 0.5, rate: 1.2, dur: 0.6 }); this.tone(900, 0.15, 'square', 0.03, 1500, 0.3); }
        else if (A) { this.s('firework', { gain: 0.25, rate: 1.2, dur: 0.3 }); this.s('boom_small', { gain: 0.35, rate: 1.6, delay: 0.25 }); }
        else { this.s('thruster', { gain: 0.5, rate: 0.7, dur: 0.4 }); this.s('boom_small', { gain: 0.6 }); }
        break;
      case 'woollyMammoth':
        if (D) { this.tone(140, 0.9, 'sawtooth', 0.07, 260, 0.05, 0.2); this.s('earth', { gain: 0.8, rate: 0.7, dur: 0.8 }); this.thump(45, 0.6, 0.8, 0.2); }
        else if (A) { this.s('punch_h1', { gain: 0.8, rate: 0.6 }); this.thump(50, 0.35, 0.7); }
        else { this.tone(180, 0.9, 'sawtooth', 0.06, 70); this.s('earth', { gain: 0.9, rate: 0.6 }); this.thump(40, 0.6, 0.9); }
        break;
      case 'timeWarp': this.s('portal', { gain: 0.6, rate: 0.8, dur: 1.0 }); this.tone(880, 0.8, 'sine', 0.05, 220); this.tone(660, 0.8, 'sine', 0.04, 1320, 0.1); break;
      case 'thunderRhino':
        if (D) { this.s('emp', { gain: 0.5, rate: 0.8 }); this.s('footstep', { gain: 0.9, rate: 0.7, delay: 0.1 }); this.thump(55, 0.4, 0.6, 0.1); }
        else if (A) { this.s('punch_h2', { gain: 0.8, rate: 0.75 }); this.s('zap', { gain: 0.35, rate: 0.7 }); this.thump(60, 0.3, 0.6); }
        else { this.s('elec_short', { gain: 0.6, rate: 0.6 }); this.s('boom_crunch', { gain: 0.7 }); this.thump(45, 0.5, 0.8); }
        break;
      case 'phoenix':
        if (D) { this.s('firework', { gain: 0.5, rate: 0.7, dur: 0.8 }); this.tone(1400, 0.4, 'sawtooth', 0.04, 2200, 0.2, 0.1); for (let i = 0; i < 3; i++) this.s('cloth', { gain: 0.5, rate: 0.9, delay: 0.4 + i * 0.25, dur: 0.25 }); }
        else if (A) { this.s('wind', { gain: 0.4, rate: 1.6, dur: 0.3 }); this.s('firework', { gain: 0.2, rate: 1.8, dur: 0.2 }); }
        else { this.tone(1600, 0.6, 'sawtooth', 0.05, 400); this.s('firework', { gain: 0.5, rate: 0.8 }); }
        break;
      case 'junkGolem':
        if (D) { this.s('metal_fall', { gain: 1.0, rate: 0.8 }); this.s('boom_low', { gain: 0.7, delay: 0.15 }); this.thump(50, 0.5, 0.7, 0.15); }
        else if (A) { this.s('metal_hit1', { gain: 0.8, rate: 0.7 }); this.s('wood_break', { gain: 0.4, rate: 0.9, delay: 0.05 }); this.thump(60, 0.3, 0.6); }
        else { this.s('boom_crunch_big', { gain: 0.8 }); this.s('metal_fall', { gain: 0.9, delay: 0.15 }); this.s('wood_break', { gain: 0.6, delay: 0.3 }); }
        break;
      // ---- Update F cards ----
      case 'mushroomMob':
        if (D) { for (let i = 0; i < 5; i++) this.tone(520 + i * 60, 0.07, 'sine', 0.035, 300, i * 0.06); }
        else if (A) { this.tone(260, 0.08, 'sine', 0.04, 140); this.s('cloth', { gain: 0.25, rate: 1.6, dur: 0.12 }); }
        else { this.s('splash', { gain: 0.25, rate: 2.2, dur: 0.15 }); this.tone(700, 0.12, 'sine', 0.03, 1400); }
        break;
      case 'skyHarpoon':
        if (D) { this.s('door_mech', { gain: 0.5, rate: 0.9 }); this.s('wood_break', { gain: 0.25, rate: 1.4, delay: 0.2 }); }
        else if (A) { this.s('metal_click', { gain: 0.6, rate: 0.7 }); this.s('wind', { gain: 0.35, rate: 2.0, dur: 0.25, delay: 0.03 }); this.thump(90, 0.12, 0.35); }
        else { this.s('wood_break', { gain: 0.7 }); this.s('metal_fall', { gain: 0.5, delay: 0.1 }); }
        break;
      case 'mirrorKnight':
        if (D) { this.s('metal_hit1', { gain: 0.6, rate: 1.3 }); for (let i = 0; i < 3; i++) this.tone(1800 + i * 500, 0.3, 'sine', 0.03, 2600 + i * 500, 0.1 + i * 0.08); }
        else if (A) { this.s('slice2', { gain: 0.6, rate: 0.85 }); this.s('metal_hit1', { gain: 0.45, rate: 1.1, delay: 0.05 }); }
        else { this.s('ice2', { gain: 0.7, rate: 1.2 }); this.s('metal_fall', { gain: 0.6, delay: 0.1 }); }
        break;
      case 'snowballRoller':
        if (D) { this.s('earth', { gain: 0.5, rate: 1.4, dur: 0.5 }); this.tone(500, 0.15, 'square', 0.03, 900, 0.2); }
        else if (A) { this.s('punch_h1', { gain: 0.6, rate: 1.1 }); this.s('wind', { gain: 0.25, rate: 2.4, dur: 0.15 }); }
        else { this.s('splash', { gain: 0.5, rate: 0.7, dur: 0.4 }); this.s('wind', { gain: 0.4, rate: 1.8, dur: 0.4 }); }
        break;
      case 'lanternGhost':
        if (D) { this.tone(440, 0.7, 'sine', 0.05, 330, 0, 0.3); this.tone(660, 0.7, 'sine', 0.03, 495, 0.05, 0.3); }
        else if (A) { this.s('zap', { gain: 0.2, rate: 1.3 }); this.tone(880, 0.12, 'sine', 0.03, 520); }
        else { this.tone(600, 0.6, 'sine', 0.05, 150); this.s('wind', { gain: 0.4, rate: 1.2, dur: 0.5 }); }
        break;
      case 'beehive':
        if (D) { this.s('wood_break', { gain: 0.3, rate: 1.2 }); this.tone(220, 0.8, 'sawtooth', 0.025, 240, 0.1, 0.2); }
        else if (A) { this.tone(240, 0.4, 'sawtooth', 0.025, 260); this.tone(250, 0.4, 'sawtooth', 0.02, 230, 0.05); }
        else { this.s('wood_break', { gain: 0.7 }); this.s('splash', { gain: 0.35, rate: 0.8, dur: 0.3 }); }
        break;
      case 'tarPit': this.s('slime2', { gain: 0.7, rate: 0.7, dur: 0.6 }); this.thump(60, 0.3, 0.5); this.tone(120, 0.5, 'sine', 0.04, 70, 0.1); break;
      case 'healingRain': this.s('splash', { gain: 0.35, rate: 1.6, dur: 1.2 }); for (let i = 0; i < 4; i++) this.tone(660 + i * 220, 0.5, 'sine', 0.03, 880 + i * 220, i * 0.12, 0.2); break;
    }
  }

  // ------------------------------------------------------------ music

  private async loadTrack(t: Track) {
    if (this.tracks[t]) return;
    this.loading[t] ??= this.fetchBuffer(`audio/${t}.mp3`).then((b) => { this.tracks[t] = b; }).catch((e) => console.warn('music failed', e));
    await this.loading[t];
  }

  /** Switch music (crossfade). 'battle' resets the intensity. */
  setTrack(t: Track) {
    this.wanted = t;
    if (t === 'battle') this.level = 0;
    void this.startMusic();
  }

  /** Battle music intensity: 0 normal, 1 Double Elixir, 2 Overtime (faster + brighter). */
  intensity(level: 0 | 1 | 2) {
    this.level = level;
    if (!this.ctx || !this.current || this.current.track !== 'battle') return;
    const t = this.ctx.currentTime;
    const rate = [1, 1.06, 1.12][level];
    this.current.src.playbackRate.cancelScheduledValues(t);
    this.current.src.playbackRate.setValueAtTime(this.current.src.playbackRate.value, t);
    this.current.src.playbackRate.linearRampToValueAtTime(rate, t + 0.6);
    this.musicTone.gain.setTargetAtTime([0, 3, 5][level], t, 0.2);
    this.current.gain.gain.setTargetAtTime([1, 1.15, 1.3][level], t, 0.3);
  }

  async startMusic() {
    if (!this.ctx || !this.music) return;
    const want = this.wanted;
    if (this.current?.track === want) return;
    await this.loadTrack(want);
    const buf = this.tracks[want];
    if (!buf || this.wanted !== want || this.current?.track === want) return;
    const c = this.ctx;
    const t = c.currentTime;
    if (this.current) {
      const old = this.current;
      old.gain.gain.setTargetAtTime(0, t, 0.25);
      old.src.stop(t + 1.5);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // skip encoder padding / silence at the ends so the loop is seamless
    const d = buf.getChannelData(0);
    let a = 0, b = d.length - 1;
    while (a < d.length && Math.abs(d[a]) < 0.003) a++;
    while (b > a && Math.abs(d[b]) < 0.003) b--;
    src.loopStart = a / buf.sampleRate;
    src.loopEnd = (b + 1) / buf.sampleRate;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(1, t + 0.8);
    src.connect(gain).connect(this.musicTone);
    src.start(t, src.loopStart);
    this.current = { track: want, src, gain };
    if (want === 'battle' && this.level) this.intensity(this.level as 0 | 1 | 2);
    else this.musicTone.gain.setTargetAtTime(0, t, 0.2);
  }

  stopMusic() {
    if (!this.ctx || !this.current) return;
    this.current.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    this.current.src.stop(this.ctx.currentTime + 1);
    this.current = null;
  }
}

export const audio = new AudioEngine();
