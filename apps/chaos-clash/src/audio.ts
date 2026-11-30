// All sounds are synthesised with WebAudio (no audio files): small blips,
// zaps and booms plus a simple synth music loop. Browsers only allow audio
// after a tap/click, so `unlock()` is called from the first user gesture.
type Sfx = 'deploy' | 'hit' | 'shot' | 'zap' | 'boom' | 'bigBoom' | 'freeze' | 'portal' | 'click' | 'pick' | 'offer' | 'win' | 'lose' | 'draw' | 'deny' | 'stomp' | 'hack';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private musicTimer = 0;
  private nextNote = 0;
  private step = 0;
  private lastPlayed = new Map<Sfx, number>();
  sound = true;
  music = true;

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.22;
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

  private apply() {
    if (!this.ctx) return;
    this.sfxBus.gain.value = this.sound ? 1 : 0;
    this.musicBus.gain.value = this.music && this.sound ? 0.22 : 0;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, when = 0) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, from: number, to: number, when = 0) {
    const c = this.ctx!;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  play(name: Sfx) {
    if (!this.ctx || !this.sound) return;
    // rate-limit noisy sounds so big fights don't become a wall of noise
    const now = this.ctx.currentTime;
    const gap = name === 'hit' ? 0.05 : name === 'shot' || name === 'zap' ? 0.07 : 0.02;
    if (now - (this.lastPlayed.get(name) ?? -1) < gap) return;
    this.lastPlayed.set(name, now);
    switch (name) {
      case 'deploy': this.tone(220, 0.18, 'triangle', 0.25, 660); this.hiss(0.15, 0.08, 4000, 800); break;
      case 'hit': this.tone(140 + Math.random() * 60, 0.07, 'square', 0.06, 70); break;
      case 'shot': this.tone(900, 0.08, 'sawtooth', 0.05, 300); break;
      case 'zap': this.tone(1600, 0.1, 'sawtooth', 0.06, 500); break;
      case 'boom': this.hiss(0.5, 0.5, 1800, 80); this.tone(90, 0.4, 'sine', 0.5, 40); break;
      case 'bigBoom': this.hiss(1.2, 0.7, 2500, 50); this.tone(70, 0.9, 'sine', 0.7, 28); break;
      case 'freeze': for (let i = 0; i < 4; i++) this.tone(1800 + i * 420, 0.35, 'sine', 0.06, undefined, i * 0.04); break;
      case 'portal': this.tone(300, 0.4, 'sine', 0.2, 1400); this.tone(450, 0.4, 'triangle', 0.1, 1800, 0.05); break;
      case 'click': this.tone(880, 0.05, 'square', 0.07); break;
      case 'pick': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.16, undefined, i * 0.06)); break;
      case 'offer': this.tone(660, 0.15, 'triangle', 0.15); this.tone(990, 0.2, 'triangle', 0.15, undefined, 0.12); break;
      case 'deny': this.tone(180, 0.15, 'square', 0.12, 120); break;
      case 'stomp': this.tone(60, 0.35, 'sine', 0.6, 30); this.hiss(0.3, 0.25, 600, 60); break;
      case 'hack': this.tone(1200, 0.06, 'square', 0.08); this.tone(600, 0.06, 'square', 0.08, undefined, 0.07); this.tone(1500, 0.1, 'square', 0.08, undefined, 0.14); break;
      case 'win': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.2, undefined, i * 0.12)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.18, undefined, i * 0.16)); break;
      case 'draw': [440, 440, 330].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.16, undefined, i * 0.18)); break;
    }
  }

  /** Synthwave-ish loop: bass + arpeggio + hats, scheduled ahead of time. */
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const c = this.ctx;
    const bpm = 104, sixteenth = 60 / bpm / 4;
    const chords = [[45, 57, 60, 64], [41, 53, 57, 60], [36, 48, 52, 55], [43, 55, 59, 62]]; // Am F C G
    const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    this.nextNote = c.currentTime + 0.1;
    const voice = (freq: number, t: number, dur: number, type: OscillatorType, vol: number, cutoff: number) => {
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = type; o.frequency.value = freq;
      f.type = 'lowpass'; f.frequency.value = cutoff;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g).connect(this.musicBus);
      o.start(t); o.stop(t + dur + 0.05);
    };
    const tick = () => {
      while (this.nextNote < c.currentTime + 0.25) {
        const bar = Math.floor(this.step / 16) % 4, s = this.step % 16;
        const ch = chords[bar];
        if (s % 4 === 0) voice(midi(ch[0] - 12), this.nextNote, sixteenth * 3.5, 'sawtooth', 0.5, 400);
        if (s % 2 === 0) voice(midi(ch[1 + ((s / 2) % 3)] + 12), this.nextNote, sixteenth * 1.6, 'square', 0.09, 2200);
        if (s % 4 === 2) {
          const src = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain();
          src.buffer = this.noise; hp.type = 'highpass'; hp.frequency.value = 7000;
          g.gain.setValueAtTime(0.12, this.nextNote); g.gain.exponentialRampToValueAtTime(0.0001, this.nextNote + 0.05);
          src.connect(hp).connect(g).connect(this.musicBus); src.start(this.nextNote); src.stop(this.nextNote + 0.06);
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
