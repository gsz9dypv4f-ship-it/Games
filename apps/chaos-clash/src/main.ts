// Chaos Clash - Phase 2 (visual overhaul): battle vs bot.
import './ui/style.css';
import { detectCapabilities, Loop, UnsupportedError } from '@games/engine';
import { Bot, CARD_IDS, Rng, type Difficulty } from '@games/chaos-core';
import { audio } from './audio';
import { Match, ME } from './game/match';
import { renderCardArt } from './render/cardArt';
import { renderPortraits, renderTurnaroundMain } from './render/portraits';
import { buildSunnyWorld } from './render/sunny';
import { View, type Quality } from './render/view';
import { toWorld, type World } from './render/world';
import { botDeck, levelFor, loadSettings, saveSettings, type Settings } from './settings';
import { clearCardArt, hasAllArt, setCardArt } from './ui/art';
import { Menus } from './ui/menus';

declare global {
  interface Window {
    __chaos?: {
      screen: () => string | null;
      match: () => Match | null;
      fastForward: (seconds: number) => void;
      audioReady?: () => boolean;
      autopilot?: (difficulty: Difficulty) => void;
      backend: () => string;
      quality: () => Quality;
      artReady: () => boolean;
      perf?: () => { fps: number; cpuMs: number; updateMs: number; worstMs: number; frames: number; pixelRatio: number; drawCalls: number; triangles: number; adaptive: { level: number; bloom: boolean; shadows: boolean; steps: number } };
      setAdaptive?: (on: boolean) => void;
      dropCardArt?: () => void;
      perfReset?: () => void;
      error?: string;
      frames: number;
    };
  }
}

const BOT_NAMES = ['Bolt', 'Sprocket', 'Gizmo', 'Rivet', 'Widget', 'Cog', 'Zapper', 'Dynamo'];

/**
 * Page lock tuned for iPhone Safari:
 *  - pinch-zoom is blocked everywhere (iOS ignores user-scalable=no)
 *  - double-tap zoom is blocked by `touch-action: manipulation` (CSS)
 *  - during a battle every touch-move is cancelled (no page scroll / bounce / zoom)
 *  - in menus, touch-moves inside a scrolling area are left alone so it scrolls
 *    with normal momentum; anywhere else they're cancelled so the page never bounces
 * (The shared engine's lockPage() cancelled ALL touch-moves, which froze every menu.)
 */
function lockForGame(inBattle: () => boolean) {
  document.documentElement.classList.add('cc-locked');
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) { stop(e); return; } // pinch
    const t = e.target as HTMLElement | null;
    if (inBattle() || t?.closest('.cc-battle, .cc-canvas')) { stop(e); return; }
    if (t?.closest('.cc-page, .cc-modes-list, .cc-sheet .box, .cc-results, input[type=range]')) return;
    stop(e);
  }, { passive: false });
}

async function main() {
  const root = document.createElement('div');
  root.className = 'cc-root';
  document.body.appendChild(root);
  const phone = document.createElement('div');
  phone.className = 'cc-phone';
  root.appendChild(phone);
  const loading = document.createElement('div');
  loading.className = 'cc-loading';
  loading.innerHTML = '<div class="cc-logo">CHAOS<br><span>CLASH</span></div><div class="bar"><div></div></div>';
  phone.appendChild(loading);
  const progress = (f: number) => { (loading.querySelector('.bar div') as HTMLDivElement).style.width = `${Math.round(f * 100)}%`; };
  progress(0.1);
  const ui = document.createElement('div');
  ui.className = 'cc-ui';

  const settings = loadSettings();
  let inBattle = false;
  lockForGame(() => inBattle);
  const caps = detectCapabilities();
  const quality = (): Quality => (settings.quality === 'auto' ? (caps.lowPower ? 'low' : 'high') : settings.quality);
  audio.setSound(settings.sound);
  audio.setMusic(settings.music);
  audio.setVolume(settings.volume);
  audio.setMusicVolume(settings.musicVolume);

  const view = new View(quality());
  await view.init(phone);
  // if iOS drops the main graphics context, say so and offer a clean reload
  const lostBox = () => {
    if (phone.querySelector('.cc-lost')) return;
    const d = document.createElement('div');
    d.className = 'cc-lost';
    d.textContent = 'Graphics were paused by the phone. Tap to reload.';
    d.addEventListener('click', () => location.reload());
    phone.appendChild(d);
  };
  view.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lostBox(); });
  (view.renderer as unknown as { onDeviceLost?: () => void }).onDeviceLost = lostBox;
  progress(0.35);
  phone.appendChild(ui);
  let worldQuality = quality();
  let world: World = buildSunnyWorld(view.scene, worldQuality, view.renderer);
  view.setShadows = (on) => world.setShadows?.(on);
  progress(0.55);
  // card portraits are rendered from the 3D models (separate small WebGL canvas)
  await new Promise((r) => setTimeout(r, 0));
  // portraits: main renderer + the game's own materials; fall back to the small offscreen renderer
  view.resize(phone.clientWidth || 390, phone.clientHeight || 700); // real canvas size before drawing portraits
  try { setCardArt(await renderPortraits(view.renderer)); } catch (err) { console.warn('main-renderer portraits failed', err); }
  if (!hasAllArt(CARD_IDS)) { try { setCardArt(renderCardArt()); } catch (err) { console.warn('card art failed', err); } }
  progress(0.9);

  let match: Match | null = null;
  let frames = 0;
  const resize = () => {
    view.bottomInset = match ? match.hud.trayFraction() : 0.05;
    // the opponent / timer boxes may overlap the empty grass behind the enemy main tower
    view.topInset = match ? match.hud.topFraction() * 0.22 : 0.05;
    view.resize(phone.clientWidth, phone.clientHeight);
  };
  new ResizeObserver(resize).observe(phone);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  // first tap anywhere unlocks audio (browser rule)
  const unlock = () => { audio.unlock(); if (settings.music) audio.startMusic(); };
  window.addEventListener('pointerdown', unlock, { once: false, capture: true });

  const menus = new Menus(ui, settings, {
    click: () => audio.play('click'),
    tab: () => audio.play('tab'),
    settingsChanged: (s: Settings) => {
      saveSettings(s);
      audio.setSound(s.sound);
      audio.setMusic(s.music);
      audio.setVolume(s.volume);
      audio.setMusicVolume(s.musicVolume);
      if (s.music && s.sound) audio.startMusic();
      const q = quality();
      view.setQuality(q);
      if (q !== worldQuality && !match) {
        // rebuild the arena for the new graphics tier
        world.group.removeFromParent();
        worldQuality = q;
        world = buildSunnyWorld(view.scene, q, view.renderer);
      }
    },
    start: (d: Difficulty) => startMatch(d),
  });

  const rng = new Rng((Date.now() ^ 0x9e3779b9) >>> 0);
  let lastDifficulty: Difficulty = settings.difficulty;
  function startMatch(difficulty: Difficulty) {
    lastDifficulty = difficulty;
    match?.dispose();
    menus.show(null);
    const seed = rng.nextU32();
    const botName = `${BOT_NAMES[seed % BOT_NAMES.length]} Bot`;
    const names: [string, string] = [settings.name, botName];
    const lvl = levelFor(settings.trophies);
    const botLvl = Math.max(1, lvl + (difficulty === 'easy' ? -1 : difficulty === 'hard' ? 1 : 0));
    match = new Match(view, ui, {
      deck: settings.deck,
      botDeck: botDeck(() => rng.next()),
      difficulty,
      seed,
      quality: worldQuality,
      names,
      levels: [lvl, botLvl],
      trophies: [settings.trophies, Math.max(0, settings.trophies + ((seed % 61) - 30))],
      muted: !settings.sound,
      toggleMute: () => {
        settings.sound = !settings.sound;
        saveSettings(settings);
        audio.setSound(settings.sound);
        return !settings.sound;
      },
      onQuit: () => { settings.trophies = Math.max(0, settings.trophies - 20); saveSettings(settings); endToMenu(); },
      onEnd: (result, sim) => {
        // results take over the screen: hide the in-match HUD
        if (match) match.hud.root.hidden = true;
        inBattle = false;
        const delta = result.winner === ME ? 30 : result.winner === null ? 0 : -Math.min(20, settings.trophies);
        settings.trophies = Math.max(0, settings.trophies + delta);
        if (result.winner === ME) settings.coins += 25; // placeholder reward until the Phase 3 economy
        saveSettings(settings);
        menus.showResults(result, sim, ME, names, delta, () => startMatch(lastDifficulty), () => endToMenu());
      },
    });
    inBattle = true;
    audio.setTrack('battle');
    requestAnimationFrame(resize);
  }
  function endToMenu() {
    inBattle = false;
    audio.setTrack('menu');
    match?.dispose();
    match = null;
    menus.show('main');
    resize();
  }

  menus.show('main');
  resize();
  progress(1);
  setTimeout(() => { loading.classList.add('hidden'); setTimeout(() => loading.remove(), 450); }, 150);

  // frame timing (read by the frame-rate test): JS time spent per frame
  const perf = { frames: 0, cpuMs: 0, updateMs: 0, worstMs: 0, start: performance.now() };
  const loop = new Loop((dt, time) => {
    const t0 = performance.now();
    world.update(dt, time);
    if (match) match.frame(dt, time);
    else view.menuCamera(time);
    const t1 = performance.now();
    // the main menu is opaque (it has its own small arena diorama): skip the big render
    if (match || !menus.coversScreen) view.render(dt, match?.shake ?? 0);
    const ms = performance.now() - t0;
    perf.frames++; perf.cpuMs += ms; perf.updateMs += t1 - t0; perf.worstMs = Math.max(perf.worstMs, ms);
    frames++;
    if (window.__chaos) window.__chaos.frames = frames;
  });
  loop.start();

  // test helper: screen position of an arena tile
  (window as unknown as { __chaosProject: (x: number, y: number) => { x: number; y: number } }).__chaosProject = (x, y) => {
    const v = toWorld(x, y, 0).project(view.camera);
    const r = view.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  };

  // test hook: model turnarounds for the concept comparison sheet
  (window as unknown as { __chaosArt: unknown }).__chaosArt = { turnaround: (k: string, s?: number) => renderTurnaroundMain(view.renderer, k as never, s) };

  window.__chaos = {
    screen: () => (match && menus.current === null ? 'match' : menus.current),
    match: () => match,
    fastForward: (s) => match?.fastForward(s),
    audioReady: () => audio.ready,
    autopilot: (d: Difficulty) => { if (match) match.autopilot = new Bot(ME, d, 4242); },
    backend: () => view.backend,
    quality: () => worldQuality,
    artReady: () => hasAllArt(CARD_IDS),
    perf: () => ({ fps: (perf.frames * 1000) / (performance.now() - perf.start), cpuMs: perf.cpuMs / Math.max(1, perf.frames), updateMs: perf.updateMs / Math.max(1, perf.frames), worstMs: perf.worstMs, frames: perf.frames, pixelRatio: view.renderer.getPixelRatio(), drawCalls: view.stats.drawCalls, triangles: view.stats.triangles, adaptive: { ...view.adaptive } }),
    setAdaptive: (on: boolean) => { view.adaptiveOn = on; },
    dropCardArt: () => clearCardArt(),
    perfReset: () => { perf.frames = 0; perf.cpuMs = 0; perf.updateMs = 0; perf.worstMs = 0; perf.start = performance.now(); },
    frames: 0,
  };
}

function fail(err: unknown) {
  console.error(err);
  const msg = err instanceof UnsupportedError ? err.message : 'Something went wrong starting the game.';
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  document.body.innerHTML = `<div style="position:fixed;inset:0;display:grid;place-items:center;background:#3f6fd8;color:#fff;font:16px system-ui;padding:24px;text-align:center" role="alert"><div><h1>Chaos Clash can't start</h1><p>${msg}</p><p style="opacity:.8;font-size:13px">${detail.replace(/[<>&]/g, '')}</p><button onclick="location.reload()" style="font-size:18px;padding:12px 24px;border-radius:14px;border:3px solid #17203a;background:#ffcf33;color:#17203a;font-weight:800">Try again</button></div></div>`;
  window.__chaos = { ...(window.__chaos ?? { screen: () => null, match: () => null, fastForward: () => undefined, backend: () => '', quality: () => 'low' as Quality, artReady: () => false, frames: 0 }), error: detail };
}

main().catch(fail);
