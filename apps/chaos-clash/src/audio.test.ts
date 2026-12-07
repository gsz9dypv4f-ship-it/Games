import { readFileSync, statSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, CARD_IDS } from '@games/chaos-core';
import { AudioEngine } from './audio';

const files = new URL('../public/audio/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('sfx.json', files), 'utf8')) as {
  clips: Record<string, { o: number; d: number; rms: number }>;
  tracks: Record<string, { loopSeconds: number; bpm: number }>;
};
const frontal = JSON.parse(readFileSync(new URL('sfx-frontiers.json',files),'utf8')) as {clips: typeof manifest.clips};
const frontierCards = new Set(Object.keys(frontal.clips).filter(k=>k.startsWith('card:')).map(k=>k.split(':')[1]));
const steps = ['deploy', 'attack', 'hit', 'death', 'ability'];
const upcoming = ['riftjawLeviathan','pinballPunk','grudgeGorilla','wreckingDuchess','mimicMuncher','boomerangBakery','floorIsLava','uTurnSiren'];
const summon = ['miniBot','smallGoo','smallWyrm','raven','voidShard','phoenixEgg','bee'];
const drain = async () => { for (let i = 0; i < 24; i++) await Promise.resolve(); };

describe('original audio source bank', () => {
  it('has five independent cues for each regular, announced, and summon voice', () => {
    const required = new Set([...CARD_IDS.filter((c) => CARDS[c].rarity !== 'god'&&!frontierCards.has(c)), ...upcoming, ...summon]);
    for (const card of required) {
      const offsets = steps.map((act) => {
        const clip = manifest.clips[`card:${card}:${act}`];
        expect(clip, card + ' ' + act).toBeDefined();
        expect(clip.rms).toBeGreaterThan(-30);
        return clip.o;
      });
      expect(new Set(offsets).size).toBe(5);
    }
    expect(Object.keys(manifest.clips).filter((x) => x.startsWith('card:'))).toHaveLength(5 * required.size);
  });

  it('keeps every frontier voice unique and covers the independent Finale beats with a small companion bank',()=>{
    expect(frontierCards.size).toBe(12);
    expect(Object.keys(frontal.clips)).toHaveLength(69);
    for(const card of frontierCards){
      const def=CARD_IDS.find(id=>id===card);
      expect(def).toBeTruthy();
      const plays=CARDS[def!].kind==='spell'?['deploy','attack']:steps;
      const windows=plays.map(action=>frontal.clips['card:'+card+':'+action]);
      expect(windows.every(clip=>clip&&clip.d>0&&Number.isFinite(clip.rms))).toBe(true);
      expect(new Set(windows.map(c=>c.o)).size).toBe(plays.length);
    }
    const names=['beat0','beat1','beat2','cancel'].map(key=>frontal.clips['cue:theGrandBrass:'+key]);
    expect(new Set(names.map(c=>c.o)).size).toBe(4);
    const windows=Object.values(frontal.clips).sort((a,b)=>a.o-b.o);
    for(let i=1;i<windows.length;i++)expect(windows[i].o-(windows[i-1].o+windows[i-1].d)).toBeGreaterThan(.072);
    expect(statSync(new URL('sfx-frontiers.mp3',files)).size).toBeLessThan(110000);
  });

  it('does not overlap one-shot windows, is smaller than the previous bank, and aligns all battle arrangements', () => {
    const clips = Object.values(manifest.clips).sort((a, b) => a.o - b.o);
    for (let i = 1; i < clips.length; i++) {
      expect(clips[i].o - (clips[i - 1].o + clips[i - 1].d)).toBeCloseTo(.064, 4);
    }
    const names = ['sfx','menu','battle','double','overtime'];
    const bytes = names.reduce((n, file) => n + statSync(new URL(file + '.mp3', files)).size, 0);
    expect(bytes).toBeLessThan(2 * 1024 * 1024);
    expect(manifest.tracks.menu.bpm).not.toBe(manifest.tracks.battle.bpm);
    expect(manifest.tracks.battle.loopSeconds).toBe(manifest.tracks.double.loopSeconds);
    expect(manifest.tracks.double.loopSeconds).toBe(manifest.tracks.overtime.loopSeconds);
  });
});

type FakeBuffer = { name: string; duration: number };
class Param {
  value = 1;
  setTargetAtTime = vi.fn((n: number) => { this.value = n; });
  cancelScheduledValues = vi.fn();
  setValueAtTime = vi.fn((n: number) => { this.value = n; });
  linearRampToValueAtTime = vi.fn((n: number) => { this.value = n; });
  exponentialRampToValueAtTime = vi.fn((n: number) => { this.value = n; });
}
class Node {
  gain = new Param();
  playbackRate = new Param();
  frequency = new Param();
  threshold = new Param();
  knee = new Param();
  ratio = new Param();
  attack = new Param();
  release = new Param();
  buffer: FakeBuffer | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  start = vi.fn();
  stop = vi.fn();
  connect = vi.fn((node) => node);
  disconnect = vi.fn();
}
class Ctx {
  static last: Ctx;
  state = 'running';
  currentTime = 0;
  destination = new Node();
  sources: Node[] = [];
  constructor() { Ctx.last = this; }
  createGain() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createBufferSource() { const n = new Node(); this.sources.push(n); return n; }
  createOscillator() { return new Node(); }
  decodeAudioData(buffer: ArrayBuffer, yes: (b: FakeBuffer) => void) {
    const idx = new Uint8Array(buffer)[0];
    const name = ['sfx','menu','battle','double','overtime'][idx];
    yes({ name, duration: name === 'sfx' ? 200 : manifest.tracks[name].loopSeconds });
  }
}
describe('battle sound and phase mixing', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { AudioContext: Ctx });
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      const name = path.split('/').at(-1)?.split('.')[0] ?? '';
      return { ok: true, json: async () => manifest, arrayBuffer: async () => new Uint8Array([['sfx','menu','battle','double','overtime'].indexOf(name)]).buffer };
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('plays the real sprite window for card hit/death/ability, cast and impact, with a global mute', async () => {
    const e = new AudioEngine();
    await e.prefetch();
    e.unlock();
    await drain();
    expect(e.ready).toBe(true);
    e.unit('riftjawLeviathan', 'deploy');
    e.unit('raptorRider', 'hit');
    e.unit('raptorRider', 'hit');
    e.unit('raptorRider', 'death');
    e.unit('raptorRider', 'ability');
    e.spell('floorIsLava', 'cast');
    e.spell('floorIsLava', 'impact');
    e.play('chestOpenLegendary');
    e.setSound(false);
    e.play('win');
    const sounds = Ctx.last.sources;
    expect(sounds).toHaveLength(7);
    const keys = ['card:riftjawLeviathan:deploy','card:raptorRider:hit','card:raptorRider:death','card:raptorRider:ability','card:floorIsLava:deploy','card:floorIsLava:attack','ui:chestOpenLegendary'];
    expect(sounds.map((s) => s.start.mock.calls[0][1])).toEqual(keys.map((k) => manifest.clips[k].o));
  });

  it('mutes effects and character voice independently and leaves the score available', async () => {
    const e = new AudioEngine();
    e.unlock();
    await drain();
    e.setVolume(0);
    e.setMusicVolume(.4);
    e.unit('riftjawLeviathan', 'deploy');
    e.spell('floorIsLava', 'cast');
    e.play('click');
    await e.startMusic();
    expect(Ctx.last.sources.filter((s) => !s.loop)).toHaveLength(1);
    expect(Ctx.last.sources.filter((s) => s.loop)).toHaveLength(1);
    e.setVolume(.3);
    e.setVoiceVolume(0);
    e.unit('riftjawLeviathan', 'ability');
    e.spell('floorIsLava', 'cast');
    e.play('click');
    expect(Ctx.last.sources.filter((s) => !s.loop)).toHaveLength(3);
    expect(Ctx.last.sources.filter((s) => s.loop)).toHaveLength(1);
  });

  it('keeps usable fallback feedback if an installed PWA serves the pre-refresh manifest', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, json: async () => ({ ui_select: { o: 0, d: .2, rms: -16 } }),
      arrayBuffer: async () => new Uint8Array([0]).buffer,
    })));
    const e = new AudioEngine();
    e.unlock();
    await drain();
    expect(e.ready).toBe(false);
    expect(() => e.play('click')).not.toThrow();
  });

  it('keeps battle beat phase while switching to separately composed double and overtime loops', async () => {
    const e = new AudioEngine();
    e.unlock();
    await drain();
    await e.startMusic();
    e.setTrack('battle');
    await drain();
    Ctx.last.currentTime = 5.125;
    e.intensity(1);
    await drain();
    Ctx.last.currentTime = 19.5;
    e.intensity(2);
    await drain();
    const loops = Ctx.last.sources.filter((s) => s.loop);
    expect(loops.map((n) => n.buffer?.name)).toEqual(['menu', 'battle', 'double', 'overtime']);
    expect(loops.map((n) => n.start.mock.calls[0][1])).toEqual([0, 0, 5.125, 3.5]);
    expect(loops.slice(0, 3).every((n) => n.stop.mock.calls.length === 1)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it('sleeps while the game is hidden and wakes when it comes back', () => {
    let onVis: (() => void) | undefined;
    const doc = { hidden: false, addEventListener: (k: string, f: () => void) => { if (k === 'visibilitychange') onVis = f; } };
    vi.stubGlobal('document', doc);
    const e = new AudioEngine();
    e.unlock();
    e.unlock(); // a second tap must not add a second listener
    const c = Ctx.last as unknown as { state: string; suspend: () => Promise<void>; resume: () => Promise<void> };
    c.suspend = vi.fn(async () => { c.state = 'suspended'; });
    c.resume = vi.fn(async () => { c.state = 'running'; });
    doc.hidden = true; onVis!();
    expect(c.suspend).toHaveBeenCalledTimes(1);
    doc.hidden = false; onVis!();
    expect(c.resume).toHaveBeenCalled();
  });
});
