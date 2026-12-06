import { ARENA, ticks, towerSpots, type OnboardingTip, type SimEvent } from '@games/chaos-core';
import { toWorld } from '../render/coords';
import type { View } from '../render/view';
import { el } from './dom';
import './onboarding.css';

const TIPS: Record<OnboardingTip, [string, string]> = {
  cards: ['Make the deck yours', 'Tap a card to inspect or upgrade it. Your battle deck holds eight cards. Lower average elixir lets you play cards more often.'],
  road: ['Climb the Trophy Road', 'Earn trophies in battles and tap reached milestones to collect rewards. New arenas unlock as you climb.'],
  modes: ['Pick how you play', 'Battle bots to climb the road, or use a room code to play a friend. Friend battles do not change trophies.'],
};

export function firstOpenTip(id: OnboardingTip) {
  const [title, body] = TIPS[id];
  const node = el('aside', 'cc-first-tip');
  node.setAttribute('aria-label', 'First visit tip');
  node.dataset.tip = id;
  const copy = el('div', 'copy');
  copy.append(el('b', '', title), el('p', '', body));
  const close = el('button', '', 'Got it');
  close.type = 'button';
  close.addEventListener('click', () => { const next = node.nextElementSibling?.querySelector<HTMLElement>('button, [tabindex="0"]'); node.remove(); next?.focus(); });
  node.append(el('span', 'mark', '✦'), copy, close);
  return node;
}

export function guidedBattleButton(start: () => void) {
  const b = el('button', 'cc-guided-entry', '<span aria-hidden="true">✦</span><span><b>Guided practice</b><small>Learn the basics, then open your starter chest</small></span><span aria-hidden="true">›</span>');
  b.type = 'button';
  b.addEventListener('click', start);
  return b;
}

export type CoachStep = 'deploy' | 'river' | 'chaos' | 'done';
export class PracticeProgress {
  private deployedAt = -1;
  private chose = false;
  get complete() { return this.deployedAt >= 0 && this.chose; }
  events(events: readonly SimEvent[], tick: number) {
    for (const e of events) {
      if (e.type === 'played' && e.seat === 0 && this.deployedAt < 0) this.deployedAt = tick;
      if (e.type === 'modPicked' && e.team === 0 && !e.auto) this.chose = true;
    }
  }
  step(tick: number): CoachStep {
    if (this.complete) return 'done';
    if (this.deployedAt < 0) return 'deploy';
    return tick < this.deployedAt + ticks(5) ? 'river' : 'chaos';
  }
}

const LESSONS: Record<CoachStep, [number, string, string]> = {
  deploy: [1, 'Drag to deploy', 'Drag a card onto your blue side. Its number is the elixir cost. The purple bar refills over time.'],
  river: [2, 'Bridges and towers', 'Ground troops cross at the bridges. Protect your blue towers and destroy the red main tower to win.'],
  chaos: [3, 'Pick a Chaos upgrade', 'Choose one purple offer when it appears. It powers up that card for the rest of this battle.'],
  done: [3, 'Drill complete!', 'You deployed a card and chose a Chaos upgrade. Your first chest is ready.'],
};

export class BattleCoach {
  private readonly progress = new PracticeProgress();
  private readonly root = el('div', 'cc-battle-coach');
  private readonly box = el('section', 'cc-coach-box');
  private readonly title = el('b', 'title');
  private readonly detail = el('p');
  private readonly stepLabel = el('span', 'eyebrow');
  private readonly finish = el('button', 'cc-btn sun small', 'Finish practice');
  private readonly exit = el('button', 'cc-coach-exit', 'Exit practice');
  private readonly markers: HTMLElement[] = [];
  private visibleStep: CoachStep | null = null;
  constructor(private readonly hud: HTMLElement, private readonly view: View, finish: () => void, exit: () => void) {
    this.root.dataset.coach = 'deploy';
    this.box.setAttribute('aria-label', 'Practice coach');
    const live = el('div', 'cc-coach-live');
    live.setAttribute('aria-live', 'polite');
    live.append(this.stepLabel, this.title, this.detail);
    this.finish.type = this.exit.type = 'button';
    this.finish.hidden = true;
    this.finish.addEventListener('click', () => { if (this.progress.complete) finish(); });
    this.exit.addEventListener('click', exit);
    this.box.append(live, this.finish, this.exit);
    this.root.append(this.box);
    for (let i = 0; i < 3; i++) {
      const marker = el('i', 'cc-coach-marker');
      marker.setAttribute('aria-hidden', 'true');
      marker.hidden = true;
      this.root.append(marker);
      this.markers.push(marker);
    }
    hud.append(this.root);
    hud.dataset.practice = 'deploy';
    this.update(0);
  }
  get complete() { return this.progress.complete; }
  events(events: readonly SimEvent[], tick: number) { this.progress.events(events, tick); }
  update(tick: number) {
    const step = this.progress.step(tick);
    if (step !== this.visibleStep) {
      this.visibleStep = step;
      this.hud.dataset.practice = this.root.dataset.coach = step;
      const [n, title, detail] = LESSONS[step];
      this.stepLabel.textContent = step === 'done' ? 'TRAINING PASSED' : `TRAINING 0${n} / 03`;
      this.title.textContent = title;
      this.detail.textContent = detail;
      this.finish.hidden = step !== 'done';
    }
    // Native 3D camera anchors, no guessing mobile pixel positions or intercepting placement.
    for (const [i, mark] of this.markers.entries()) {
      mark.hidden = step !== 'river';
      if (mark.hidden) continue;
      const main = towerSpots(0)[0];
      const p = i < 2 ? toWorld(ARENA.bridges[i], ARENA.riverCenter, .08) : toWorld(main.x, main.y, 1.05);
      p.project(this.view.camera);
      mark.style.left = `${(p.x + 1) * 50}%`;
      mark.style.top = `${(1 - p.y) * 50}%`;
      mark.textContent = i < 2 ? 'BRIDGE' : 'MAIN TOWER';
    }
  }
  dispose() { delete this.hud.dataset.practice; this.root.remove(); }
}
