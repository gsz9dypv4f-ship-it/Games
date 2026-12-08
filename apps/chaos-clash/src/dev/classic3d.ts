import { STARTER_DECK } from '@games/chaos-core';
import { Loop } from '@games/engine';
import { Match } from '../game/match';
import { buildSunnyWorld } from '../render/sunny';
import { View } from '../render/view';
import { setPaintedArt } from '../ui/art';
import { ASTRA_CARDS } from '../ui/astraArt';

/** Gated by the real app entry before its service worker, profile or account boot. */
export async function startClassic3d() {
  const root = document.createElement('div');
  root.className = 'cc-root';
  const phone = document.createElement('div'); phone.className = 'cc-phone';
  const ui = document.createElement('div'); ui.className = 'cc-ui';
  root.append(phone); document.body.append(root);
  const view = new View('low');
  await view.init(phone, true);
  phone.append(ui);
  const world = buildSunnyWorld(view.scene, 'low', view.renderer, 'sunny');
  const badge = document.createElement('p');
  badge.className = 'cc-classic-local-status';
  badge.style.cssText = 'position:fixed;bottom:0;left:8px;z-index:1000;pointer-events:none;color:white;background:#14253c;padding:3px 7px';
  badge.role = 'status'; badge.textContent = 'Classic local practice · No rewards or saves';
  root.append(badge);
  setPaintedArt(ASTRA_CARDS);
  let loop: Loop | undefined;
  let stopped = false;
  const stop = (message: string) => {
    if (stopped) return;
    stopped = true;
    loop?.stop();
    window.removeEventListener('resize', resize);
    badge.textContent = message;
    match.dispose();
  };
  const match = new Match(view, ui, {
    classicLocal: true, seed: 25, deck: [...STARTER_DECK], botDeck: [...STARTER_DECK], quality: 'low',
    names: ['Practice', 'Classic Bot'], levels: [1, 1], cardLevels: [{}, {}], trophies: [0, 0],
    muted: true, toggleMute: () => true,
    onQuit: () => stop('Practice closed. Reload to play again.'),
    onEnd: () => stop('Practice finished. No rewards or progress saved.'),
  });
  const resize = () => {
    view.bottomInset = match.hud.trayFraction();
    view.topInset = Math.max(0.006, match.hud.topFraction());
    view.resize(phone.clientWidth, phone.clientHeight);
  };
  resize();
  window.addEventListener('resize', resize);
  await match.warm;
  document.getElementById('cc-boot')?.remove();
  if (stopped) return;
  loop = new Loop((dt, time) => {
    match.frame(dt, time);
    if (stopped) return;
    const worldDt = match.sim.classicPreviewChoice ? 0 : dt;
    world.update(worldDt, match.sim.tick / 20);
    view.render(worldDt, match.shake);
  }, () => 60);
  loop.start();
}
