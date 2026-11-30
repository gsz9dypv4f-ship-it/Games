// In-match HUD (DOM): top bar, hand + energy, chaos-modifier picker, toasts,
// and drag-to-deploy input (also tap-a-card-then-tap-the-arena).
import { CARDS, ENERGY_UNIT, MATCH_TICKS, MOD_BY_ID, OVERTIME_TICKS, RULES, TICK_RATE, type CardId, type ModDef, type Simulation, type Team } from '@games/chaos-core';
import type { PlacementView } from '../render/placement';
import type { View } from '../render/view';

const RANK = { common: 1, rare: 2, epic: 3 } as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function bestRarity(mods: string[]): ModDef['rarity'] | null {
  let best: ModDef['rarity'] | null = null;
  for (const id of mods) { const r = MOD_BY_ID[id].rarity; if (!best || RANK[r] > RANK[best]) best = r; }
  return best;
}

/** Card element used by the hand, the next-card preview and the deck builder. */
export function cardEl(card: CardId, mods: string[] = []): HTMLDivElement {
  const def = CARDS[card];
  const d = el('div', 'cc-card');
  d.dataset.card = card;
  d.innerHTML = `<span class="cost">${def.cost}</span><span class="ic">${def.icon}</span><span class="nm">${def.name}</span>`;
  const r = bestRarity(mods);
  if (r) {
    d.classList.add(`mod-${r}`);
    const b = el('span', `modbadge ${r}`, r === 'epic' ? '★' : r === 'rare' ? '◆' : '▲');
    b.title = mods.map((m) => MOD_BY_ID[m].name).join(', ');
    d.appendChild(b);
  }
  d.setAttribute('role', 'button');
  d.setAttribute('aria-label', `${def.name}, costs ${def.cost}${r ? `, upgraded (${r})` : ''}`);
  return d;
}

export interface HudCallbacks {
  play(card: CardId, x: number, y: number): void;
  pick(choice: 0 | 1): void;
  quit(): void;
  toggleMute(): boolean;
  sound(name: 'click' | 'deny' | 'offer'): void;
}

export class Hud {
  readonly root = el('div', 'cc-ui');
  private clock: HTMLDivElement;
  private tag: HTMLDivElement;
  private starsMine: HTMLSpanElement;
  private starsTheirs: HTMLSpanElement;
  private hand: HTMLDivElement;
  private nextSlot: HTMLDivElement;
  private energyNum: HTMLDivElement;
  private energyFill: HTMLDivElement;
  private energyBox: HTMLDivElement;
  private offerBox: HTMLDivElement;
  private offerTimer: HTMLDivElement;
  private enemyMods: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private smallToast: HTMLDivElement;
  private hint: HTMLDivElement;
  private ghost: HTMLDivElement;
  private tray: HTMLDivElement;
  private handKey = '';
  private offerKey = '';
  private enemyKey = '';
  private selected: CardId | null = null;
  private dragging: { card: CardId; pointerId: number; moved: boolean; startX: number; startY: number } | null = null;
  private toastTimer = 0;
  private smallTimer = 0;
  private muteBtn: HTMLButtonElement;

  constructor(parent: HTMLElement, private readonly team: Team, private readonly view: View, private readonly placement: PlacementView,
    private readonly getSim: () => Simulation, private readonly cb: HudCallbacks, botLabel: string, muted: boolean) {
    parent.appendChild(this.root);
    // ---- top bar ----
    const top = el('div', 'cc-top');
    const theirs = el('div', 'cc-side red', `<span>🤖 ${botLabel}</span>`);
    theirs.title = 'Opponent';
    this.starsTheirs = el('span', 'cc-stars');
    theirs.appendChild(this.starsTheirs);
    const clockBox = el('div', 'cc-clock');
    this.clock = el('div', 't', '3:00');
    this.tag = el('div', 'tag');
    clockBox.append(this.clock, this.tag);
    const mine = el('div', 'cc-side blue', '<span>You</span>');
    this.starsMine = el('span', 'cc-stars');
    mine.appendChild(this.starsMine);
    const btns = el('div', 'cc-row');
    btns.style.gap = '6px';
    this.muteBtn = el('button', 'cc-iconbtn', muted ? '🔇' : '🔊');
    this.muteBtn.setAttribute('aria-label', 'Mute');
    this.muteBtn.addEventListener('click', () => { this.muteBtn.textContent = this.cb.toggleMute() ? '🔇' : '🔊'; });
    const quit = el('button', 'cc-iconbtn', '✕');
    quit.setAttribute('aria-label', 'Leave match');
    quit.addEventListener('click', () => { if (confirm('Leave this match? It counts as a loss.')) this.cb.quit(); });
    btns.append(this.muteBtn, quit);
    top.append(theirs, clockBox, mine, btns);
    this.enemyMods = el('div', 'cc-enemymods');
    this.enemyMods.setAttribute('aria-label', 'Enemy upgrades');
    // ---- bottom tray ----
    this.tray = el('div', 'cc-tray');
    this.offerBox = el('div', 'cc-offer');
    this.offerBox.hidden = true;
    this.offerBox.setAttribute('role', 'dialog');
    this.offerBox.setAttribute('aria-label', 'Chaos upgrade');
    this.offerTimer = el('div');
    this.hint = el('div', 'cc-hint', 'Drag a card onto your side of the arena');
    this.hand = el('div', 'cc-hand');
    this.nextSlot = el('div', 'cc-next');
    const energy = el('div', 'cc-energy');
    this.energyBox = energy;
    this.energyNum = el('div', 'num', '5');
    const bar = el('div', 'bar');
    this.energyFill = el('div', 'fill');
    bar.append(this.energyFill, el('div', 'ticks'));
    energy.append(this.energyNum, bar);
    this.tray.append(this.offerBox, this.hint, this.hand, energy);
    this.toastEl = el('div', 'cc-toast hidden');
    this.smallToast = el('div', 'cc-toast small hidden');
    this.ghost = el('div', 'cc-dragghost');
    this.ghost.hidden = true;
    this.root.append(top, this.enemyMods, this.tray, this.toastEl, this.smallToast, this.ghost);
    this.layoutFloaters();

    // ---- input ----
    const canvas = view.renderer.domElement;
    this.hand.addEventListener('pointerdown', (e) => this.onCardDown(e));
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('pointerup', (e) => this.onArenaTap(e));
  }

  /** Height of the bottom tray as a fraction of the screen (for camera framing). */
  trayFraction(): number {
    const h = this.tray.getBoundingClientRect().height;
    return Math.min(0.42, (h + 6) / Math.max(1, window.innerHeight));
  }

  private layoutFloaters() {
    this.offerBox.style.bottom = 'calc(100% + 6px)';
    this.hint.style.bottom = 'calc(100% + 4px)';
  }

  dispose() {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    this.root.remove();
  }

  toast(text: string, ms = 1600, small = false) {
    const t = small ? this.smallToast : this.toastEl;
    t.textContent = text;
    t.classList.remove('hidden');
    if (small) { clearTimeout(this.smallTimer); this.smallTimer = window.setTimeout(() => t.classList.add('hidden'), ms); }
    else { clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => t.classList.add('hidden'), ms); }
  }

  // ---------------------------------------------------------------- drawing

  update() {
    const sim = this.getSim();
    const me = sim.players[this.team], them = sim.players[this.team === 0 ? 1 : 0];
    // clock
    const left = Math.max(0, sim.timeLeftTicks);
    const secs = Math.ceil(left / TICK_RATE);
    this.clock.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    this.tag.textContent = sim.overtime ? 'OVERTIME' : sim.doubleEnergy ? 'x2 ENERGY' : '';
    void MATCH_TICKS; void OVERTIME_TICKS;
    const stars = (n: number, cls: string) => [0, 1, 2].map((i) => `<span class="${i < n ? `on ${cls}` : 'off'}">★</span>`).join('');
    this.starsMine.innerHTML = stars(me.stars, 'blue');
    this.starsTheirs.innerHTML = stars(them.stars, 'red');
    // energy
    const e = me.energy / ENERGY_UNIT;
    this.energyNum.textContent = String(Math.floor(e));
    this.energyFill.style.width = `${(e / RULES.energyMax) * 100}%`;
    this.energyBox.classList.toggle('double', sim.doubleEnergy);
    // hand (rebuild only when it changes)
    const key = me.hand.join() + '|' + me.queue[0] + '|' + JSON.stringify(me.mods);
    if (key !== this.handKey) {
      this.handKey = key;
      this.hand.innerHTML = '';
      this.nextSlot.innerHTML = '';
      this.nextSlot.append(cardEl(me.queue[0], me.mods[me.queue[0]] ?? []), Object.assign(el('span'), { textContent: 'NEXT' }));
      this.hand.appendChild(this.nextSlot);
      me.hand.forEach((c, i) => {
        const d = cardEl(c, me.mods[c] ?? []);
        d.dataset.slot = String(i);
        if (c === this.selected) d.classList.add('selected');
        this.hand.appendChild(d);
      });
    }
    for (const d of this.hand.querySelectorAll<HTMLDivElement>('.cc-hand > .cc-card')) {
      d.classList.toggle('unaffordable', CARDS[d.dataset.card as CardId].cost > e);
    }
    // chaos offer
    const offer = me.offer;
    const okey = offer ? `${offer.id}` : '';
    if (okey !== this.offerKey) {
      this.offerKey = okey;
      this.offerBox.hidden = !offer;
      if (offer) {
        this.cb.sound('offer');
        this.offerBox.innerHTML = '<h3>⚡ CHAOS UPGRADE - PICK ONE</h3>';
        const opts = el('div', 'opts');
        offer.options.forEach((id, i) => {
          const m = MOD_BY_ID[id];
          const b = el('button', `cc-opt ${m.rarity}`);
          b.innerHTML = `<div class="r">${m.rarity}</div><div class="n">${CARDS[m.card].icon} ${m.name}</div><div class="d"><b>${CARDS[m.card].name}:</b> ${m.description}</div>`;
          b.addEventListener('click', () => { this.cb.pick(i as 0 | 1); this.offerBox.hidden = true; });
          opts.appendChild(b);
        });
        const timer = el('div', 'timer');
        timer.appendChild(this.offerTimer);
        this.offerBox.append(opts, timer);
      }
    }
    if (offer) this.offerTimer.style.width = `${Math.max(0, (offer.expiresTick - sim.tick) / (RULES.modifierChoiceSeconds * TICK_RATE)) * 100}%`;
    // enemy upgrades strip (both players can see each other's upgrades)
    const ekey = JSON.stringify(them.mods);
    if (ekey !== this.enemyKey) {
      this.enemyKey = ekey;
      this.enemyMods.innerHTML = '';
      for (const ids of Object.values(them.mods)) for (const id of ids ?? []) {
        const m = MOD_BY_ID[id];
        const s = el('span', `m ${m.rarity}`, `${CARDS[m.card].icon}`);
        s.title = `${CARDS[m.card].name}: ${m.name} - ${m.description}`;
        this.enemyMods.appendChild(s);
      }
    }
    this.hint.hidden = me.cardsPlayed > 0 || sim.tick > 20 * 20;
  }

  // ---------------------------------------------------------------- input

  private cardFromEvent(e: Event): CardId | null {
    const t = (e.target as HTMLElement).closest<HTMLDivElement>('.cc-hand > .cc-card');
    return t ? (t.dataset.card as CardId) : null;
  }

  private onCardDown(e: PointerEvent) {
    const card = this.cardFromEvent(e);
    if (!card) return;
    e.preventDefault();
    this.dragging = { card, pointerId: e.pointerId, moved: false, startX: e.clientX, startY: e.clientY };
    this.cb.sound('click');
  }

  private onMove = (e: PointerEvent) => {
    const d = this.dragging;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 12) {
      d.moved = true;
      this.select(null);
      this.placement.show(d.card, this.getSim(), this.team);
      this.ghost.hidden = false;
      this.ghost.textContent = CARDS[d.card].icon;
      this.hand.querySelector(`[data-card="${d.card}"]`)?.classList.add('dragging');
    }
    if (!d.moved) return;
    e.preventDefault();
    this.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY - 40}px)`;
    const p = this.overArena(e.clientX, e.clientY);
    if (p) {
      this.placement.move(p.x, p.y, this.getSim().canPlay(this.team, d.card, p.x, p.y).ok);
    } else this.placement.hideGhost();
  };

  private onUp = (e: PointerEvent) => {
    const d = this.dragging;
    if (!d || e.pointerId !== d.pointerId) return;
    this.dragging = null;
    this.ghost.hidden = true;
    this.hand.querySelector('.dragging')?.classList.remove('dragging');
    if (!d.moved) {
      // tap: select the card, then tap the arena
      this.select(this.selected === d.card ? null : d.card);
      return;
    }
    this.placement.hide();
    const p = this.overArena(e.clientX, e.clientY);
    if (p) this.tryPlay(d.card, p.x, p.y);
  };

  private onCancel = () => {
    this.dragging = null;
    this.ghost.hidden = true;
    this.placement.hide();
    this.hand.querySelector('.dragging')?.classList.remove('dragging');
  };

  private onArenaTap(e: PointerEvent) {
    if (!this.selected || this.dragging) return;
    const p = this.overArena(e.clientX, e.clientY);
    if (!p) return;
    const card = this.selected;
    this.tryPlay(card, p.x, p.y);
  }

  private select(card: CardId | null) {
    this.selected = card;
    for (const d of this.hand.querySelectorAll<HTMLDivElement>('.cc-hand > .cc-card')) d.classList.toggle('selected', d.dataset.card === card);
    if (card) this.placement.show(card, this.getSim(), this.team);
    else this.placement.hide();
  }

  /** Arena coords under a screen point, ignoring points over the tray. */
  private overArena(x: number, y: number): { x: number; y: number } | null {
    const trayTop = this.tray.getBoundingClientRect().top + 24;
    if (y > trayTop) return null;
    return this.view.pick(x, y);
  }

  private tryPlay(card: CardId, x: number, y: number) {
    const sim = this.getSim();
    const check = sim.canPlay(this.team, card, x, y);
    if (!check.ok) {
      this.cb.sound('deny');
      this.toast(check.reason === 'not enough energy' ? 'Not enough energy' : check.reason === 'drop it on one of your units' ? 'Drop Portal on one of your units' : 'You can only deploy on your side', 1200, true);
      return;
    }
    this.cb.play(card, x, y);
    this.select(null);
  }
}
