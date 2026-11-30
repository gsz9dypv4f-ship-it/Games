// In-match HUD (DOM): name plates + crowns + timer, tower HP bars, card hand
// with elixir bar, chaos-upgrade popup, banners, and drag-to-deploy input
// (also tap-a-card-then-tap-the-arena).
import { CARDS, ENERGY_UNIT, MOD_BY_ID, RULES, TICK_RATE, type CardId, type ModDef, type Simulation, type Team } from '@games/chaos-core';
import * as THREE from 'three/webgpu';
import { TOWER_HEIGHT, TOWER_SCALE, TOWER_VISUAL } from '../models/towers';
import type { PlacementView } from '../render/placement';
import type { View } from '../render/view';
import { toWorld } from '../render/world';
import { cardArt } from './art';
import { ICON } from './icons';

const RANK = { common: 1, rare: 2, epic: 3 } as const;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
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

/** Card element (rendered portrait + elixir cost + tier border). */
export function cardEl(card: CardId, mods: string[] = []): HTMLDivElement {
  const def = CARDS[card];
  const d = el('div', 'cc-card');
  d.dataset.card = card;
  const art = cardArt(card);
  d.innerHTML = `${art ? `<img src="${art}" alt="" draggable="false">` : `<span class="ph">${def.icon}</span>`}<span class="cost">${def.cost}</span><span class="nm">${def.name}</span>`;
  const r = bestRarity(mods);
  if (r) {
    d.classList.add(`mod-${r}`);
    const b = el('span', `modbadge ${r}`, r === 'epic' ? '★' : r === 'rare' ? '◆' : '▲');
    b.title = mods.map((m) => MOD_BY_ID[m].name).join(', ');
    d.appendChild(b);
  }
  d.setAttribute('role', 'button');
  d.setAttribute('aria-label', `${def.name}, costs ${def.cost} elixir${r ? `, upgraded (${r})` : ''}`);
  return d;
}

export interface HudCallbacks {
  play(card: CardId, x: number, y: number): void;
  pick(choice: 0 | 1): void;
  quit(): void;
  toggleMute(): boolean;
  sound(name: 'click' | 'deny' | 'offer' | 'draw1'): void;
}

interface TowerBar { id: number; team: Team; type: 'main' | 'side'; root: HTMLDivElement; fill: HTMLDivElement; num: HTMLSpanElement; top: THREE.Vector3; shown: number; dead: boolean }

export class Hud {
  readonly root = el('div', 'cc-ui');
  private clock: HTMLDivElement;
  private clockLabel: HTMLElement;
  private timerBox: HTMLDivElement;
  private crowns: [HTMLDivElement, HTMLDivElement];
  private crownCount: [number, number] = [0, 0];
  private hand: HTMLDivElement;
  private nextSlot: HTMLDivElement;
  private elixirNum: HTMLDivElement;
  private elixirFill: HTMLDivElement;
  private elixirBox: HTMLDivElement;
  private shownElixir = -1;
  private offerBox: HTMLDivElement;
  private offerTimer: HTMLDivElement;
  private enemyMods: HTMLDivElement;
  private bannerBox: HTMLDivElement;
  private noteEl: HTMLDivElement;
  private noteTimer = 0;
  private hint: HTMLDivElement;
  private ghost: HTMLDivElement;
  private tray: HTMLDivElement;
  private bars: TowerBar[] = [];
  private slotCards: (CardId | null)[] = [null, null, null, null];
  private nextKey = '';
  private modKey = '';
  private offerKey = '';
  private enemyKey = '';
  private selected: CardId | null = null;
  private dragging: { card: CardId; pointerId: number; moved: boolean; startX: number; startY: number } | null = null;
  private muteBtn: HTMLButtonElement;
  private proj = new THREE.Vector3();

  constructor(parent: HTMLElement, private readonly team: Team, private readonly view: View, private readonly placement: PlacementView,
    private readonly getSim: () => Simulation, private readonly cb: HudCallbacks, names: [string, string], levels: [number, number], muted: boolean) {
    parent.appendChild(this.root);
    const enemy: Team = team === 0 ? 1 : 0;
    // ---- tower HP bars (positioned over the 3D towers every frame) ----
    const barLayer = el('div', 'cc-nums');
    for (const t of getSim().entities.filter((e) => e.kind === 'tower')) {
      const type = t.towerType!;
      const root = el('div', `cc-towerhp ${type} ${t.team === team ? 'blue' : 'red'}`);
      const bar = el('div', 'bar');
      const fill = el('div', 'fill');
      const num = el('span', 'num', String(t.hp));
      bar.append(fill, num);
      if (type === 'main') root.append(el('div', `cc-lvl lvl${t.team === team ? '' : ' red'}`, String(levels[t.team === team ? 0 : 1])), bar);
      else root.append(bar);
      barLayer.appendChild(root);
      this.bars.push({ id: t.id, team: t.team, type, root, fill, num, top: toWorld(t.x, t.y, TOWER_HEIGHT[type] * TOWER_SCALE[type] * TOWER_VISUAL + 0.4), shown: 1, dead: false });
    }
    // ---- top: plates, timer ----
    const top = el('div', 'cc-hud-top');
    const plate = (who: Team) => {
      const mine = who === team;
      const p = el('div', `cc-plate${mine ? ' me' : ''}`);
      p.append(el('div', `cc-lvl lvl${mine ? '' : ' red'}`, String(levels[mine ? 0 : 1])));
      const w = el('div', 'who');
      w.append(el('div', 'name', names[mine ? 0 : 1]));
      const cr = el('div', 'cc-crowns');
      w.append(cr);
      p.append(w);
      return { p, cr };
    };
    const theirs = plate(enemy), mine = plate(team);
    this.timerBox = el('div', 'cc-timer');
    this.clockLabel = el('small', '', 'Time left');
    this.clock = el('div', 'tt', '3:00');
    this.timerBox.append(this.clockLabel, this.clock);
    top.append(theirs.p, this.timerBox, mine.p);
    this.crowns = [mine.cr, theirs.cr];
    for (const c of this.crowns) c.innerHTML = [0, 1, 2].map(() => `<span class="off">${ICON.crown()}</span>`).join('');
    // corner buttons
    const corner = el('div', 'cc-corner');
    this.muteBtn = el('button', 'cc-iconbtn', muted ? ICON.soundOff : ICON.soundOn);
    this.muteBtn.setAttribute('aria-label', 'Mute');
    this.muteBtn.addEventListener('click', () => { this.muteBtn.innerHTML = this.cb.toggleMute() ? ICON.soundOff : ICON.soundOn; });
    const quit = el('button', 'cc-iconbtn', ICON.flag);
    quit.setAttribute('aria-label', 'Leave match');
    quit.addEventListener('click', () => { if (confirm('Leave this match? It counts as a loss.')) this.cb.quit(); });
    corner.append(this.muteBtn, quit);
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
    this.hand.appendChild(this.nextSlot);
    for (let i = 0; i < 4; i++) { const s = el('div', 'cc-slot'); s.dataset.slot = String(i); this.hand.appendChild(s); }
    this.elixirBox = el('div', 'cc-elixir');
    this.elixirNum = el('div', 'gem', '5');
    const bar = el('div', 'bar');
    this.elixirFill = el('div', 'fill');
    bar.append(this.elixirFill, el('div', 'ticks'));
    this.elixirBox.append(this.elixirNum, bar);
    this.elixirBox.setAttribute('aria-label', 'Elixir');
    this.tray.append(this.offerBox, this.hint, this.hand, this.elixirBox);
    this.bannerBox = el('div', 'cc-banner');
    this.noteEl = el('div', 'cc-note hidden');
    this.ghost = el('div', 'cc-dragghost');
    this.ghost.hidden = true;
    this.root.append(barLayer, top, corner, this.enemyMods, this.tray, this.bannerBox, this.noteEl, this.ghost);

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
    const total = this.root.getBoundingClientRect().height || window.innerHeight;
    return Math.min(0.42, (h - 8) / Math.max(1, total));
  }

  dispose() {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    clearTimeout(this.noteTimer);
    this.placement.hide();
    this.root.remove();
  }

  /** Big sliding banner ("Double elixir!", "Overtime!", "Victory!"). */
  banner(text: string, style: 'gem' | 'sun' | 'red' | 'blue') {
    const b = el('div', `b ${style}`, text);
    this.bannerBox.innerHTML = '';
    this.bannerBox.appendChild(b);
    setTimeout(() => b.remove(), 2000);
  }

  /** Small notice under the top bar. */
  note(text: string, ms = 1600) {
    this.noteEl.textContent = text;
    this.noteEl.classList.remove('hidden');
    clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.noteEl.classList.add('hidden'), ms);
  }

  /** kept for older callers */
  toast(text: string, ms = 1600) { this.note(text, ms); }

  towerDestroyed(team: Team, type: 'main' | 'side') {
    const mine = team === this.team;
    this.banner(mine ? (type === 'main' ? 'Main tower lost!' : 'Tower lost!') : type === 'main' ? 'Main tower down!' : 'Tower down!', mine ? 'red' : 'blue');
  }

  // ---------------------------------------------------------------- drawing

  update(dt = 1 / 60) {
    const sim = this.getSim();
    const me = sim.players[this.team], them = sim.players[this.team === 0 ? 1 : 0];
    // timer
    const left = Math.max(0, sim.timeLeftTicks);
    const secs = Math.ceil(left / TICK_RATE);
    this.clock.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    this.clockLabel.textContent = sim.overtime ? 'Overtime' : sim.doubleEnergy ? 'Elixir x2' : 'Time left';
    this.timerBox.classList.toggle('ot', sim.overtime);
    this.timerBox.classList.toggle('x2', sim.doubleEnergy && !sim.overtime);
    // crowns (pop when earned)
    ([me.stars, them.stars] as const).forEach((n, side) => {
      if (n === this.crownCount[side]) return;
      const box = this.crowns[side];
      const spans = box.querySelectorAll('span');
      spans.forEach((s, i) => {
        const on = i < n;
        s.classList.toggle('off', !on);
        if (on && i >= this.crownCount[side]) { s.classList.remove('pop'); void s.offsetWidth; s.classList.add('pop'); }
      });
      this.crownCount[side] = n;
    });
    // elixir: smooth fill
    const e = me.energy / ENERGY_UNIT;
    this.shownElixir = this.shownElixir < 0 ? e : this.shownElixir + (e - this.shownElixir) * Math.min(1, dt * 12);
    this.elixirNum.textContent = String(Math.floor(e));
    this.elixirFill.style.width = `${(this.shownElixir / RULES.energyMax) * 100}%`;
    this.elixirBox.classList.toggle('x2', sim.doubleEnergy);
    this.elixirBox.classList.toggle('full', e >= RULES.energyMax - 0.01);
    // hand: update per slot so a new card can animate in
    const modKey = JSON.stringify(me.mods);
    const modsChanged = modKey !== this.modKey;
    this.modKey = modKey;
    me.hand.forEach((c, i) => {
      if (c === this.slotCards[i] && !modsChanged) return;
      const fresh = c !== this.slotCards[i];
      this.slotCards[i] = c;
      const slot = this.hand.children[i + 1] as HTMLDivElement;
      slot.innerHTML = '';
      const d = cardEl(c, me.mods[c] ?? []);
      d.dataset.slot = String(i);
      if (fresh && this.nextKey) { d.classList.add('drawn'); this.cb.sound('draw1'); }
      if (c === this.selected) d.classList.add('selected');
      slot.appendChild(d);
    });
    const nk = me.queue[0] + modKey;
    if (nk !== this.nextKey) {
      this.nextKey = nk;
      this.nextSlot.innerHTML = '';
      const nc = cardEl(me.queue[0], me.mods[me.queue[0]] ?? []);
      nc.removeAttribute('role');
      this.nextSlot.append(el('span', '', 'Next'), nc);
    }
    for (const d of this.hand.querySelectorAll<HTMLDivElement>('.cc-slot > .cc-card')) {
      d.classList.toggle('unaffordable', CARDS[d.dataset.card as CardId].cost > e);
    }
    // tower HP bars
    const r = this.view.renderer.domElement.getBoundingClientRect();
    const rr = this.root.getBoundingClientRect();
    for (const b of this.bars) {
      const t = sim.entity(b.id);
      const alive = !!t && t.alive && t.hp > 0;
      if (!alive) { if (!b.dead) { b.dead = true; b.root.hidden = true; } continue; }
      const frac = t!.hp / t!.maxHp;
      if (Math.abs(frac - b.shown) > 0.001) { b.shown = frac; b.fill.style.width = `${frac * 100}%`; b.num.textContent = String(Math.ceil(t!.hp)); }
      this.proj.copy(b.top).project(this.view.camera);
      const x = r.left - rr.left + ((this.proj.x + 1) / 2) * r.width;
      const y = r.top - rr.top + ((1 - this.proj.y) / 2) * r.height;
      b.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    // chaos offer
    const offer = me.offer;
    const okey = offer ? `${offer.id}` : '';
    if (okey !== this.offerKey) {
      this.offerKey = okey;
      this.offerBox.hidden = !offer;
      if (offer) {
        this.cb.sound('offer');
        this.offerBox.innerHTML = '<h3>Chaos upgrade! Pick one</h3>';
        const opts = el('div', 'opts');
        offer.options.forEach((id, i) => {
          const m = MOD_BY_ID[id];
          const b = el('button', `cc-opt ${m.rarity}`);
          const art = cardArt(m.card);
          b.innerHTML = `${art ? `<img src="${art}" alt="">` : `<span class="ph">${CARDS[m.card].icon}</span>`}<div><div class="r">${m.rarity}</div><div class="n">${m.name}</div><div class="d"><b>${CARDS[m.card].name}:</b> ${m.description}</div></div>`;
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
        const art = cardArt(m.card);
        const s = el('span', `m ${m.rarity}`, art ? `<img src="${art}" alt="">` : CARDS[m.card].icon);
        s.title = `${CARDS[m.card].name}: ${m.name} - ${m.description}`;
        this.enemyMods.appendChild(s);
      }
    }
    this.hint.hidden = me.cardsPlayed > 0 || sim.tick > 20 * 20;
  }

  // ---------------------------------------------------------------- input

  private cardFromEvent(e: Event): CardId | null {
    const t = (e.target as HTMLElement).closest<HTMLDivElement>('.cc-slot > .cc-card');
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
      const art = cardArt(d.card);
      this.ghost.innerHTML = art ? `<img src="${art}" alt="">` : CARDS[d.card].icon;
      this.hand.querySelector(`.cc-slot > [data-card="${d.card}"]`)?.classList.add('dragging');
      this.offerBox.classList.add('faded'); // don't hide your half of the arena while placing
    }
    if (!d.moved) return;
    e.preventDefault();
    const rr = this.root.getBoundingClientRect();
    const p = this.overArena(e.clientX, e.clientY);
    // over the arena the 3D ghost takes over; the card thumbnail only shows over the tray
    this.ghost.hidden = !!p;
    this.ghost.style.transform = `translate(${e.clientX - rr.left}px, ${e.clientY - rr.top - 30}px)`;
    if (p) this.placement.move(p.x, p.y, this.getSim().canPlay(this.team, d.card, p.x, p.y).ok);
    else this.placement.hideGhost();
  };

  private onUp = (e: PointerEvent) => {
    const d = this.dragging;
    if (!d || e.pointerId !== d.pointerId) return;
    this.dragging = null;
    this.ghost.hidden = true;
    this.offerBox.classList.remove('faded');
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
    this.offerBox.classList.remove('faded');
    this.ghost.hidden = true;
    this.placement.hide();
    this.hand.querySelector('.dragging')?.classList.remove('dragging');
  };

  private onArenaTap(e: PointerEvent) {
    if (!this.selected || this.dragging) return;
    const p = this.overArena(e.clientX, e.clientY);
    if (!p) return;
    this.tryPlay(this.selected, p.x, p.y);
  }

  private select(card: CardId | null) {
    this.selected = card;
    for (const d of this.hand.querySelectorAll<HTMLDivElement>('.cc-slot > .cc-card')) d.classList.toggle('selected', d.dataset.card === card);
    if (card) this.placement.show(card, this.getSim(), this.team);
    else this.placement.hide();
  }

  /** Arena coords under a screen point, ignoring points over the tray. */
  private overArena(x: number, y: number): { x: number; y: number } | null {
    const trayTop = this.hand.getBoundingClientRect().top + 10;
    if (y > trayTop) return null;
    return this.view.pick(x, y);
  }

  private tryPlay(card: CardId, x: number, y: number) {
    const sim = this.getSim();
    const check = sim.canPlay(this.team, card, x, y);
    if (!check.ok) {
      this.cb.sound('deny');
      this.note(check.reason === 'not enough energy' ? 'Not enough elixir' : check.reason === 'drop it on one of your units' ? 'Drop Portal on one of your units' : 'You can only deploy on your side', 1200);
      return;
    }
    this.cb.play(card, x, y);
    this.select(null);
  }
}
