// Chaos Clash - Phase 1 (battle vs bot).
import './ui/style.css';
import { detectCapabilities, lockPage, Loop, UnsupportedError } from '@games/engine';
import { Bot, Rng, type Difficulty } from '@games/chaos-core';
import { audio } from './audio';
import { Match, ME } from './game/match';
import { View, type Quality } from './render/view';
import { buildWorld, toWorld, type World } from './render/world';
import { botDeck, loadSettings, saveSettings, type Settings } from './settings';
import { Menus } from './ui/menus';

declare global {
  interface Window {
    __chaos?: {
      screen: () => string | null;
      match: () => Match | null;
      fastForward: (seconds: number) => void;
      autopilot?: (difficulty: Difficulty) => void;
      backend: () => string;
      error?: string;
      frames: number;
    };
  }
}

async function main() {
  lockPage();
  const root = document.createElement('div');
  root.className = 'cc-root';
  document.body.appendChild(root);
  const ui = document.createElement('div');
  ui.className = 'cc-ui';

  const settings = loadSettings();
  const caps = detectCapabilities();
  const quality = (): Quality => (settings.quality === 'auto' ? (caps.lowPower ? 'low' : 'high') : settings.quality);
  audio.setSound(settings.sound);
  audio.setMusic(settings.music);

  const view = new View(quality());
  await view.init(root);
  root.appendChild(ui);
  const world: World = buildWorld(view.scene, quality());

  let match: Match | null = null;
  let frames = 0;
  const resize = () => {
    view.bottomInset = match ? match.hud.trayFraction() : 0.05;
    view.topInset = match ? 0.075 : 0.05;
    view.resize(root.clientWidth, root.clientHeight);
  };
  new ResizeObserver(resize).observe(root);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  // first tap anywhere unlocks audio (browser rule)
  const unlock = () => { audio.unlock(); if (settings.music) audio.startMusic(); };
  window.addEventListener('pointerdown', unlock, { once: false, capture: true });

  const menus = new Menus(ui, settings, {
    click: () => audio.play('click'),
    settingsChanged: (s: Settings) => {
      saveSettings(s);
      audio.setSound(s.sound);
      audio.setMusic(s.music);
      if (s.music && s.sound) audio.startMusic();
      view.setQuality(quality());
      world.setRain(quality() === 'low' ? 160 : 520);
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
    match = new Match(view, ui, {
      deck: settings.deck,
      botDeck: botDeck(() => rng.next()),
      difficulty,
      seed,
      muted: !settings.sound,
      toggleMute: () => {
        settings.sound = !settings.sound;
        saveSettings(settings);
        audio.setSound(settings.sound);
        return !settings.sound;
      },
      onQuit: () => endToMenu(),
      onEnd: (result, sim) => {
        // results take over the screen: hide the in-match HUD (cards, toasts)
        if (match) match.hud.root.hidden = true;
        menus.showResults(result, sim, ME, () => startMatch(lastDifficulty), () => endToMenu());
      },
    });
    requestAnimationFrame(resize);
  }
  function endToMenu() {
    match?.dispose();
    match = null;
    menus.show('main');
    resize();
  }

  menus.show('main');
  resize();

  const loop = new Loop((dt, time) => {
    world.update(dt, time);
    if (match) match.frame(dt, time);
    view.render(dt, match?.shake ?? 0);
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

  window.__chaos = {
    screen: () => (match && menus.current === null ? 'match' : menus.current),
    match: () => match,
    fastForward: (s) => match?.fastForward(s),
    autopilot: (d: Difficulty) => { if (match) match.autopilot = new Bot(ME, d, 4242); },
    backend: () => view.backend,
    frames: 0,
  };
}

function fail(err: unknown) {
  console.error(err);
  const msg = err instanceof UnsupportedError ? err.message : 'Something went wrong starting the game.';
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  document.body.innerHTML = `<div style="position:fixed;inset:0;display:grid;place-items:center;background:#07060f;color:#f2efff;font:16px system-ui;padding:24px;text-align:center" role="alert"><div><h1 style="color:#ff2f5f">Chaos Clash can't start</h1><p>${msg}</p><p style="color:#a9a3c9;font-size:13px">${detail.replace(/[<>&]/g, '')}</p><button onclick="location.reload()" style="font-size:18px;padding:12px 24px;border-radius:12px;border:0;background:#ff3df2;color:#1a0520;font-weight:800">Try again</button></div></div>`;
  window.__chaos = { ...(window.__chaos ?? { screen: () => null, match: () => null, fastForward: () => undefined, backend: () => '', frames: 0 }), error: detail };
}

main().catch(fail);
