// All sounds are synthesised with WebAudio (no audio files). Every unit has
// its own deploy / attack / death sound, spells have their own, plus UI
// blips, tower hits, the chaos pick, win/lose stingers and a music loop.
// Browsers only allow audio after a tap/click, so `unlock()` is called from
// the first user gesture.
import type { CardId } from '@games/chaos-core';

export type Sfx = 'click' | 'tab' | 'deny' | 'offer' | 'pick' | 'win' | 'lose' | 'draw' | 'towerHit' | 'towerShot' | 'towerFall' | 'crown'
  | 'double' | 'overtime' | 'stomp' | 'boomFall' | 'boom' | 'freeze' | 'portal' | 'hack' | 'zap' | 'draw1';
export type UnitSound = 'deploy' | 'attack' | 'death';
/** unit sound sets (miniBot / smallGoo reuse their parent's with a pitch shift) */
export type VoiceId = CardId | 'miniBot' | 'smallGoo';

type Wave = OscillatorType;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private musicTimer = 0;
  private nextNote = 0;
  private step = 0;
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
      comp.threshold.value = -14; comp.ratio.value = 4;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.connect(comp);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.apply();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setSound(on: boolean) { this.sound = on; this.apply(); }
  setMusic(on: boolean) { this.music = on; this.apply(); }
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); this.apply(); }
  setMusicVolume(v: number) { this.musicVolume = Math.max(0, Math.min(1, v)); this.apply(); }

  private apply() {
    if (!this.ctx) return;
    this.master.gain.value = this.sound ? this.volume * 0.9 : 0;
    this.musicBus.gain.value = this.music ? 0.3 * this.musicVolume : 0;
  }

  // ------------------------------------------------------------ primitives

  private tone(freq: number, dur: number, type: Wave, vol: number, slideTo?: number, when = 0, vibrato = 0) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    if (vibrato) {
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = 22; lg.gain.value = freq * vibrato;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.02);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, from: number, to: number, when = 0, type: BiquadFilterType = 'lowpass', q = 0.7) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 0.7 + Math.random() * 0.6;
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
    const gaps: Partial<Record<Sfx, number>> = { towerHit: 0.09, towerShot: 0.08, zap: 0.06, click: 0.03, stomp: 0.12 };
    if (!this.gate(name, gaps[name] ?? 0.02)) return;
    switch (name) {
      case 'click': this.tone(720, 0.05, 'triangle', 0.18, 980); break;
      case 'tab': this.tone(520, 0.06, 'triangle', 0.14, 780); this.tone(1040, 0.05, 'sine', 0.06, undefined, 0.03); break;
      case 'draw1': this.tone(900, 0.06, 'sine', 0.07, 1400); break;
      case 'deny': this.tone(200, 0.14, 'square', 0.1, 140); this.tone(150, 0.16, 'square', 0.08, 100, 0.08); break;
      case 'offer': [660, 880, 1320].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.13, undefined, i * 0.07)); this.hiss(0.4, 0.05, 9000, 3000, 0, 'highpass'); break;
      case 'pick': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.14, undefined, i * 0.05)); this.tone(2093, 0.4, 'sine', 0.06, 2637, 0.25); break;
      case 'towerHit': this.tone(190 + Math.random() * 30, 0.09, 'triangle', 0.13, 110); this.hiss(0.08, 0.06, 2500, 600); break;
      case 'towerShot': this.tone(620, 0.09, 'square', 0.05, 240); this.hiss(0.06, 0.05, 5000, 1500, 0, 'bandpass', 2); break;
      case 'towerFall': this.hiss(1.4, 0.75, 2800, 50); this.tone(80, 1.0, 'sine', 0.75, 26); this.tone(140, 0.5, 'square', 0.12, 50, 0.1); break;
      case 'crown': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.17, undefined, i * 0.08)); break;
      case 'double': [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'square', 0.07, undefined, i * 0.06)); this.tone(1568, 0.6, 'triangle', 0.12, undefined, 0.3); break;
      case 'overtime': [440, 415, 440, 415, 880].forEach((f, i) => this.tone(f, 0.16, 'sawtooth', 0.07, undefined, i * 0.13)); break;
      case 'stomp': this.tone(62, 0.32, 'sine', 0.5, 32); this.hiss(0.25, 0.22, 700, 60); break;
      case 'boomFall': this.tone(1800, 0.55, 'sine', 0.06, 500); break;
      case 'boom': this.hiss(0.7, 0.6, 2400, 60); this.tone(95, 0.55, 'sine', 0.6, 34); this.tone(220, 0.2, 'square', 0.1, 60); break;
      case 'freeze': for (let i = 0; i < 6; i++) this.tone(1900 + i * 360 + Math.random() * 80, 0.45, 'sine', 0.06, undefined, i * 0.035); this.hiss(0.5, 0.08, 9000, 4000, 0, 'highpass'); break;
      case 'portal': this.tone(260, 0.55, 'sine', 0.2, 1500, 0, 0.05); this.tone(390, 0.5, 'triangle', 0.08, 2000, 0.06); break;
      case 'hack': [1200, 600, 1500, 900].forEach((f, i) => this.tone(f, 0.05, 'square', 0.07, undefined, i * 0.055)); break;
      case 'zap': this.tone(1700, 0.09, 'sawtooth', 0.05, 520); break;
      case 'win': this.stinger([[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36], [988, 0.62], [1047, 0.74], [1319, 0.86]], 'triangle', 0.2); this.hiss(1.2, 0.05, 10000, 5000, 0.86, 'highpass'); break;
      case 'lose': this.stinger([[392, 0], [370, 0.22], [349, 0.44], [262, 0.7]], 'triangle', 0.18, 0.5); this.tone(98, 1.2, 'sine', 0.25, 70, 0.7); break;
      case 'draw': this.stinger([[440, 0], [440, 0.18], [392, 0.36], [440, 0.6]], 'triangle', 0.16); break;
    }
  }

  private stinger(notes: Array<[number, number]>, type: Wave, vol: number, dur = 0.32) {
    for (const [f, t] of notes) { this.tone(f, dur, type, vol, undefined, t); this.tone(f / 2, dur, 'sine', vol * 0.6, undefined, t); }
  }

  // ------------------------------------------------------------ units & spells

  /** A unit's own sound. `pitch` > 1 for small variants. */
  unit(id: VoiceId, what: UnitSound) {
    const gap = what === 'attack' ? 0.09 : what === 'death' ? 0.05 : 0.03;
    if (!this.gate(`${id}:${what}`, gap)) return;
    // only a few overlapping unit voices at once
    if (this.voices > 10) return;
    this.voices++;
    setTimeout(() => this.voices--, 200);
    const p = id === 'miniBot' || id === 'smallGoo' ? 1.5 : 1;
    const v = (x: number) => x * (0.85 + Math.random() * 0.3);
    const base = id === 'miniBot' ? 'scrapBot' : id === 'smallGoo' ? 'gooMonster' : id;
    switch (base) {
      case 'scrapBot':
        if (what === 'deploy') { this.tone(330 * p, 0.07, 'square', 0.09); this.tone(495 * p, 0.09, 'square', 0.08, undefined, 0.08); }
        else if (what === 'attack') { this.tone(v(900) * p, 0.06, 'triangle', 0.1, 400); this.hiss(0.05, 0.08, 7000, 2500, 0, 'bandpass', 3); }
        else { [700, 520, 380].forEach((f, i) => this.tone(f * p, 0.08, 'square', 0.07, f * 0.6, i * 0.06)); this.hiss(0.2, 0.08, 5000, 800, 0.05); }
        break;
      case 'laserDrone':
        if (what === 'deploy') { this.tone(300, 0.4, 'sawtooth', 0.05, 900, 0, 0.03); }
        else if (what === 'attack') { this.tone(v(2000), 0.1, 'sawtooth', 0.05, 700); this.tone(v(2600), 0.06, 'sine', 0.04, 900, 0.02); }
        else { this.tone(900, 0.45, 'sawtooth', 0.06, 120, 0, 0.04); this.hiss(0.2, 0.15, 3000, 300, 0.35); }
        break;
      case 'streetBrawler':
        if (what === 'deploy') { this.tone(160, 0.12, 'square', 0.1, 260); this.hiss(0.1, 0.1, 1500, 400); }
        else if (what === 'attack') { this.tone(v(130), 0.1, 'sine', 0.28, 55); this.hiss(0.07, 0.16, 1800, 300); }
        else { this.tone(220, 0.35, 'sawtooth', 0.07, 90); this.hiss(0.15, 0.12, 1200, 200, 0.05); }
        break;
      case 'alienSwarm':
        if (what === 'deploy') { for (let i = 0; i < 5; i++) this.tone(v(1800), 0.035, 'square', 0.04, undefined, i * 0.04); }
        else if (what === 'attack') { this.tone(v(1500), 0.04, 'square', 0.035, 2200); }
        else { this.tone(v(700), 0.09, 'sine', 0.12, 1800); }
        break;
      case 'hacker':
        if (what === 'deploy') { [1400, 1100, 1700, 1250, 1900].forEach((f, i) => this.tone(f, 0.04, 'square', 0.05, undefined, i * 0.045)); }
        else if (what === 'attack') { this.tone(v(1300), 0.04, 'square', 0.05); this.tone(v(800), 0.04, 'square', 0.045, undefined, 0.05); }
        else { for (let i = 0; i < 5; i++) this.tone(1400 - i * 230, 0.05, 'square', 0.05, undefined, i * 0.04); }
        break;
      case 'mechTitan':
        if (what === 'deploy') { this.tone(55, 0.6, 'sawtooth', 0.14, 110); this.hiss(0.6, 0.18, 400, 2400, 0, 'bandpass', 1.5); this.tone(70, 0.3, 'sine', 0.4, 35, 0.45); }
        else if (what === 'attack') { this.tone(v(90), 0.3, 'sine', 0.45, 35); this.hiss(0.25, 0.3, 1600, 100); this.tone(260, 0.1, 'square', 0.06, 120); }
        else { this.hiss(1.0, 0.5, 2000, 60); this.tone(70, 0.8, 'sine', 0.5, 25); [500, 380, 300, 220].forEach((f, i) => this.tone(f, 0.12, 'square', 0.06, f * 0.5, 0.1 + i * 0.1)); }
        break;
      case 'raptorRider':
        if (what === 'deploy') { this.tone(1100, 0.35, 'sawtooth', 0.07, 650, 0, 0.06); }
        else if (what === 'attack') { this.tone(v(500), 0.05, 'square', 0.1, 200); this.hiss(0.05, 0.12, 4000, 1200, 0, 'bandpass', 2); }
        else { this.tone(950, 0.4, 'sawtooth', 0.08, 300, 0, 0.08); }
        break;
      case 'gooMonster':
        if (what === 'deploy') { this.tone(180 * p, 0.25, 'sine', 0.3, 520 * p, 0, 0.08); }
        else if (what === 'attack') { this.tone(v(240) * p, 0.16, 'sine', 0.22, 90, 0, 0.12); this.hiss(0.1, 0.12, 900, 200); }
        else { this.tone(420 * p, 0.12, 'sine', 0.25, 80); this.hiss(0.3, 0.22, 1400, 120, 0.04); this.tone(160 * p, 0.2, 'sine', 0.18, 300, 0.12, 0.1); }
        break;
      case 'turret':
        if (what === 'deploy') { [200, 260, 330].forEach((f, i) => this.tone(f, 0.08, 'square', 0.08, undefined, i * 0.09)); this.hiss(0.1, 0.1, 3000, 800, 0.27); }
        else if (what === 'attack') { this.tone(v(800), 0.07, 'square', 0.05, 300); this.hiss(0.05, 0.06, 6000, 2000, 0, 'bandpass', 2); }
        else { this.hiss(0.6, 0.35, 2000, 100); this.tone(160, 0.3, 'square', 0.08, 60); }
        break;
      case 'plasmaBomb': this.play(what === 'deploy' ? 'boomFall' : 'boom'); break;
      case 'freezePulse': this.play('freeze'); break;
      case 'portal': this.play('portal'); break;
    }
  }

  // ------------------------------------------------------------ music

  /** Cheerful loop: bass + plucky arpeggio + soft hats, scheduled ahead. */
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const c = this.ctx;
    const bpm = 112, sixteenth = 60 / bpm / 4;
    const chords = [[48, 60, 64, 67], [45, 57, 60, 64], [41, 53, 57, 60], [43, 55, 59, 62]]; // C Am F G
    const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    this.nextNote = c.currentTime + 0.1;
    const voice = (freq: number, t: number, dur: number, type: Wave, vol: number, cutoff: number) => {
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = type; o.frequency.value = freq;
      f.type = 'lowpass'; f.frequency.value = cutoff;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g).connect(this.musicBus);
      o.start(t); o.stop(t + dur + 0.05);
    };
    const arp = [1, 2, 3, 2, 1, 3, 2, 3];
    const tick = () => {
      while (this.nextNote < c.currentTime + 0.25) {
        const bar = Math.floor(this.step / 16) % 4, s = this.step % 16;
        const ch = chords[bar];
        if (s % 4 === 0 || s === 6 || s === 14) voice(midi(ch[0] - 12), this.nextNote, sixteenth * 2.5, 'triangle', 0.6, 600);
        if (s % 2 === 0) voice(midi(ch[arp[(s / 2) % 8]] + 12), this.nextNote, sixteenth * 1.4, 'square', 0.07, 2600);
        if (s % 4 === 2) {
          const src = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain();
          src.buffer = this.noise; hp.type = 'highpass'; hp.frequency.value = 8000;
          g.gain.setValueAtTime(0.1, this.nextNote); g.gain.exponentialRampToValueAtTime(0.0001, this.nextNote + 0.04);
          src.connect(hp).connect(g).connect(this.musicBus); src.start(this.nextNote); src.stop(this.nextNote + 0.05);
        }
        if (s % 8 === 4) {
          const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
          src.buffer = this.noise; bp.type = 'bandpass'; bp.frequency.value = 1800;
          g.gain.setValueAtTime(0.16, this.nextNote); g.gain.exponentialRampToValueAtTime(0.0001, this.nextNote + 0.1);
          src.connect(bp).connect(g).connect(this.musicBus); src.start(this.nextNote); src.stop(this.nextNote + 0.12);
        }
        this.nextNote += sixteenth;
        this.step++;
      }
    };
    tick();
    this.musicTimer = window.setInterval(tick, 100);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = 0;
  }
}

export const audio = new AudioEngine();
