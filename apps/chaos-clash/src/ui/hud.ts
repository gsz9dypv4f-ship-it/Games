import { CLASSIC_PREVIEW_DECISION_SECONDS } from '../../../../packages/chaos-core/src/classicPreviewRules';
// In-match HUD (DOM), laid out for clarity:
//  - top-left: opponent name + trophies (+ their chaos upgrades); top-right: "Time left" box
//  - crowns on the right edge, either side of the river
//  - health bars: side towers always (enemy ABOVE their towers, mine BELOW
//    mine), main towers show only a level badge until first damaged, units
//    show a bar + level badge only once damaged
//  - unit name + level pops up briefly where a card is played
//  - bottom panel: options, "Next" card, 4 cards (cost at the bottom centre),
//    a played card leaves an empty slot until the next one slides in,
//    full-width segmented elixir bar with the count on a drop and "Max: 10"
// Input: drag a card onto the arena, or tap a card then tap the arena.
import { CARDS, ENERGY_UNIT, EVOLUTIONS, MOD_BY_ID, RULES, TICK_RATE, masteryStar, type MasteryStarLoadout, type CardId, type Command, type ModDef, type SimEvent, type Simulation, type Team, type Seat, seatTeam } from '@games/chaos-core';
import * as THREE from 'three/webgpu';
import { modelKind } from '../models';
import { hoverOf, unitHeight } from '../render/unitSize';
import { TOWER_HEIGHT, TOWER_SCALE, TOWER_VISUAL } from '../models/towers';
import type { PlacementView } from '../render/placement';
import type { View } from '../render/view';
import { toWorld } from '../render/coords';
import { cardArt } from './art';
import { cardGlyph, ICON } from './icons';
import { chaosIcon, TIER_COLOR, TIER_GLYPH, TIER_RANK } from './chaosIcons';
import { DEFAULT_EMOTES, emoteById } from './emotes';
import { el } from './dom';
import { kitUrl, medal } from './kit';
import { prefersLessMotion } from '../accessibility';
import { aimedAbilityHint, formatOfferTime } from './battleHudState';
import './battleHud.css';
import './evolutionHud.css';
import { evolutionMark } from './evolutionMark';

const escHtml = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const RANK = TIER_RANK;
/** fallback level shown where no player data is at hand */
export const CARD_LEVEL = 1;


export function bestRarity(mods: string[]): ModDef['rarity'] | null {
  let best: ModDef['rarity'] | null = null;
  for (const id of mods) { const r = MOD_BY_ID[id].rarity; if (!best || RANK[r] > RANK[best]) best = r; }
  return best;
}

/** Card element (rendered portrait + elixir cost + tier border). `bottomCost` puts the cost at the bottom centre (battle hand). */
export function cardEl(card: CardId, mods: string[] = [], bottomCost = false): HTMLDivElement {
  const def = CARDS[card];
  const art = cardArt(card);
  const d = el('div', `cc-card${bottomCost ? ' cost-bottom' : ''}${art ? '' : ` noart k-${def.kind}`}`);
  d.dataset.card = card;
  d.innerHTML = `${art ? `<img src="${art}" alt="" draggable="false">` : `<span class="ph">${cardGlyph(card)}</span>`}<span class="cost">${def.cost}</span><span class="nm">${def.name}</span>`;
  const r = bestRarity(mods);
  if (r) {
    d.classList.add(`mod-${r}`);
    const b = el('span', `modbadge ${r}`, TIER_GLYPH[r]);
    b.title = mods.map((m) => MOD_BY_ID[m].name).join(', ');
    d.appendChild(b);
  }
  d.setAttribute('role', 'button');
  d.setAttribute('aria-label', `${def.name}, costs ${def.cost} elixir${r ? `, upgraded (${r})` : ''}`);
  return d;
}

export interface HudCallbacks {
  play(card: CardId, x: number, y: number): void;
  pick(choice: 0 | 1 | 2): void;
  quit(): void;
  toggleMute(): boolean;
  sound(name: 'click' | 'deny' | 'offer' | 'draw1' | 'elixirFull' | 'unstoppable'): void;
  /** Mythic card ability button */
  /** x/y: the aimed spot (Tempest Dive); missing = the ability picks its own */
  ability(card: CardId, x?: number, y?: number): void;
  /** I sent an emote (online: tell the opponent) */
  emote?(id: string): void;
}

interface TowerBar { tf?: string; id: number; team: Team; type: 'main' | 'side'; root: HTMLDivElement; bar: HTMLDivElement; fill: HTMLDivElement; num: HTMLSpanElement; anchor: THREE.Vector3; below: boolean; shown: number; dead: boolean }
interface UnitBar { root: HTMLDivElement; fill: HTMLDivElement; lvl: HTMLDivElement; team: Team | -1; tf?: string; w?: string }
interface Popup { root: HTMLDivElement; world: THREE.Vector3; born: number }


export class Hud {
  readonly root = el('div', 'cc-ui cc-battle cc-hud-quiet');
  private timer: HTMLDivElement;
  private timerLabel: HTMLDivElement;
  private timerBox: HTMLDivElement;
  private crowns: [HTMLDivElement, HTMLDivElement];
  private crownCount: [number, number] = [0, 0];
  private hand: HTMLDivElement;
  private slots: HTMLDivElement[] = [];
  private nextSlot: HTMLDivElement;
  private elixirNum: HTMLDivElement;
  private elixirFill: HTMLDivElement;
  private elixirBox: HTMLDivElement;
  private shownElixir = -1;
  private offerBox: HTMLDivElement;
  private offerTimer: HTMLDivElement;
  private offerSeconds = el('span', 'cc-quiet-offer-seconds');
  private enemyMods: HTMLDivElement;
  private bannerBox: HTMLDivElement;
  private noteEl: HTMLDivElement;
  private noteTimer = 0;
  private hint: HTMLDivElement;
  private ghost: HTMLDivElement;
  private panel: HTMLDivElement;
  private top: HTMLDivElement;
  private overlay: HTMLDivElement;
  private menu: HTMLDivElement;
  private bars: TowerBar[] = [];
  private unitBars: UnitBar[] = [];
  private popups: Popup[] = [];
  private slotCards: (CardId | null)[] = [null, null, null, null];
  private slotReady: number[] = [0, 0, 0, 0];
  private slotShown: (CardId | null)[] = [null, null, null, null];
  private started = false;
  private clock = 0;
  private nextKey = '';
  private modKey = '';
  private offerKey = '';
  private enemyKey = '';
  private selected: CardId | null = null;
  private dragging: { card: CardId; pointerId: number; moved: boolean; startX: number; startY: number } | null = null;
  private muteBtn: HTMLButtonElement;
  private proj = new THREE.Vector3();
  private tmpW = new THREE.Vector3();
  /** seconds a deploy name label stays up (tests may lengthen it for screenshots) */
  popupLife = 1.5;
  /** seconds a played card's slot stays empty before the next card slides in */
  slotDelay = 0.9;

  /** my side (seat % 2) */
  private readonly team: Team;
  /** 2v2: every seat's name (teammates get a name plate) */
  seatNames: string[] | null = null;

  /** `seat`: my seat (= my team in 1v1) */
  constructor(parent: HTMLElement, private readonly seat: Seat, private readonly view: View, private readonly placement: PlacementView,
    private readonly getSim: () => Simulation, private readonly cb: HudCallbacks, names: [string, string], levels: [number, number], muted: boolean, trophies: [number, number] = [0, 0], private readonly masteryStars?: readonly MasteryStarLoadout[]) {
    this.team = seatTeam(seat);
    parent.appendChild(this.root);
    this.overlay = el('div', 'cc-world');
    // ---- tower health bars ----
    for (const t of getSim().entities.filter((e) => e.kind === 'tower')) {
      const type = t.towerType!;
      const mine = t.team === this.team;
      const root = el('div', `cc-tbar ${type} ${mine ? 'blue' : 'red'}`);
      const bar = el('div', 'bar');
      const fill = el('div', 'fill');
      const num = el('span', 'num', String(t.hp));
      bar.append(el('div', 'chip'), fill, num);
      root.append(el('div', `cc-lv ${mine ? 'blue' : 'red'}`, String(levels[mine ? 0 : 1])), bar);
      if (type === 'main') bar.hidden = true; // badge only until first damaged
      this.overlay.appendChild(root);
      // enemy bars sit above the tower top, mine below the tower's base (towards the camera)
      const footprint = (type === 'main' ? 1.75 : 1.45) * TOWER_SCALE[type] * TOWER_VISUAL;
      const towardsCamera = t.team === 0 ? -1 : 1;
      const anchor = mine
        ? toWorld(t.x, t.y + towardsCamera * (footprint + 0.15), 0)
        : toWorld(t.x, t.y, TOWER_HEIGHT[type] * TOWER_SCALE[type] * TOWER_VISUAL + 0.3);
      this.bars.push({ id: t.id, team: t.team, type, root, bar, fill, num, anchor, below: mine, shown: 1, dead: false });
    }
    // ---- top: opponent (left), timer (right) ----
    this.top = el('div', 'cc-btop');
    const opp = el('div', 'cc-opp');
    opp.innerHTML = `<div class="nm">${escHtml(names[1])}</div><div class="cl">Level ${levels[1]} · Bot</div><div class="tr"><img src="${kitUrl('img/trophy.webp')}" alt=""><span>${trophies[1]}</span></div>`;
    this.enemyMods = el('div', 'cc-enemymods');
    this.enemyMods.setAttribute('aria-label', 'Enemy upgrades');
    opp.appendChild(this.enemyMods);
    this.timerBox = el('div', 'cc-time');
    this.timerLabel = el('div', 'lb', 'Time left');
    this.timer = el('div', 'tt', '3:00');
    this.timerBox.append(this.timerLabel, this.timer);
    // Score and clock share a single strip; neither side's crowns obscure the river.
    const crownBox = el('div', 'cc-crownbar');
    const mk = (cls: string) => { const c = el('div', `cc-crownpill ${cls}`, `<img src="${kitUrl('img/crown.webp')}" alt=""><span>0</span>`); return c; };
    crownBox.setAttribute('role', 'group');
    crownBox.setAttribute('aria-label', 'Crown score');
    const theirs = mk('red'), mine = mk('blue');
    theirs.setAttribute('aria-label', 'Opponent: 0 crowns');
    mine.setAttribute('aria-label', 'You: 0 crowns');
    crownBox.append(mine, theirs);
    this.top.append(opp, crownBox, this.timerBox);
    this.crowns = [mine, theirs];
    // ---- bottom panel ----
    this.panel = el('div', 'cc-panel');
    const left = el('div', 'cc-pleft');
    // the chat bubble opens the emote tray; match options moved to a small gear under the timer
    const emoteBtn = el('button', 'cc-optbtn cc-emotebtn', `<img src="${kitUrl('battle/icon-emote.svg')}" alt="">`);
    emoteBtn.type = 'button';
    emoteBtn.setAttribute('aria-label', 'Emotes');
    this.emoteTray = el('div', 'cc-emotetray');
    this.emoteTray.hidden = true;
    this.setEmotes(DEFAULT_EMOTES);
    emoteBtn.addEventListener('click', () => { this.cb.sound('click'); this.emoteTray.hidden = !this.emoteTray.hidden; this.menu.hidden = true; });
    const opts = el('button', 'cc-gearbtn', `<img src="${kitUrl('battle/icon-settings.svg')}" alt="">`);
    opts.type = 'button';
    opts.setAttribute('aria-label', 'Match options');
    this.nextSlot = el('div', 'cc-next');
    left.append(el('div', 'lb', 'Next'), this.nextSlot, emoteBtn);
    const right = el('div', 'cc-pright');
    this.hand = el('div', 'cc-hand');
    for (let i = 0; i < 4; i++) { const s = el('div', 'cc-slot'); s.dataset.slot = String(i); this.slots.push(s); this.hand.appendChild(s); }
    this.elixirBox = el('div', 'cc-elixir');
    this.elixirNum = el('div', 'num', '5');
    const drop = el('div', 'drop');
    drop.appendChild(this.elixirNum);
    const bar = el('div', 'bar');
    this.elixirFill = el('div', 'fill');
    bar.append(this.elixirFill, el('div', 'ticks'));
    const elixirLabel = el('span', 'cc-quiet-elixir-label', 'Elixir');
    this.elixirBox.append(elixirLabel, drop, bar, el('div', 'max', String(RULES.energyMax)));
    this.elixirBox.setAttribute('role', 'meter');
    this.elixirBox.setAttribute('aria-label', 'Elixir');
    this.elixirBox.setAttribute('aria-valuemin', '0');
    this.elixirBox.setAttribute('aria-valuemax', String(RULES.energyMax));
    // Keep separately usable actions when the deck fields a Mythic and a GOD together.
    const abilityRow = el('div', 'cc-quiet-abilities');
    abilityRow.setAttribute('role', 'group');
    abilityRow.setAttribute('aria-label', 'Card abilities');
    for (let i = 0; i < 2; i++) {
      const button = el('button', 'cc-ability');
      button.type = 'button';
      button.hidden = true;
      const slot = { button, card: null as CardId | null, key: '' };
      this.abilities.push(slot);
      button.addEventListener('click', () => {
        const card = slot.card;
        if (!card) return;
        const hint = aimedAbilityHint(CARDS[card].ability?.effect.kind);
        const wasAiming = this.aiming === card;
        this.clearAim();
        if (hint && !wasAiming) {
          this.aiming = card;
          this.select(null);
          button.classList.add('aiming');
          button.setAttribute('aria-pressed', 'true');
          this.note(hint, 3000);
        } else this.cb.ability(card);
      });
      abilityRow.appendChild(button);
    }
    right.append(abilityRow, this.hand, this.elixirBox);
    this.offerBox = el('div', 'cc-offer');
    this.offerBox.hidden = true;
    this.offerBox.setAttribute('role', 'dialog');
    this.offerBox.setAttribute('aria-label', 'Chaos upgrade');
    this.offerTimer = el('div');
    this.hint = el('div', 'cc-hint', 'Drag a card onto your side of the arena');
    this.panel.append(this.offerBox, left, right);
    // options popover: sound + leave
    this.menu = el('div', 'cc-optmenu');
    this.menu.hidden = true;
    this.muteBtn = el('button', 'cc-btn small', muted ? `${ICON.soundOff} Sound: Off` : `${ICON.soundOn} Sound: On`);
    this.muteBtn.type = 'button';
    this.muteBtn.addEventListener('click', () => { const m = this.cb.toggleMute(); this.muteBtn.innerHTML = m ? `${ICON.soundOff} Sound: Off` : `${ICON.soundOn} Sound: On`; });
    const quit = el('button', 'cc-btn small red', `${ICON.flag} Leave match`);
    quit.type = 'button';
    quit.setAttribute('aria-label', 'Leave match');
    quit.addEventListener('click', () => { this.cb.sound('click'); this.menu.hidden = true; this.confirmLeave(); });
    this.menu.append(el('div', 'hd', `<img src="${kitUrl('battle/icon-settings.svg')}" alt="">Match options`), this.muteBtn, quit);
    opts.addEventListener('click', () => { this.cb.sound('click'); this.menu.hidden = !this.menu.hidden; this.emoteTray.hidden = true; });
    this.top.appendChild(opts);
    this.root.appendChild(this.emoteTray);
    this.bannerBox = el('div', 'cc-banner');
    this.noteEl = el('div', 'cc-note hidden');
    this.ghost = el('div', 'cc-dragghost');
    this.ghost.hidden = true;
    this.root.append(this.overlay, this.top, this.hint, this.panel, this.menu, this.bannerBox, this.noteEl, this.ghost);

    // ---- input ----
    const canvas = view.renderer.domElement;
    this.hand.addEventListener('pointerdown', (e) => this.onCardDown(e));
    this.hand.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.select(null); return; }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = this.cardFromEvent(e);
      if (!card) return;
      e.preventDefault();
      this.select(this.selected === card ? null : card);
    });
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('pointerup', (e) => this.onArenaTap(e));
  }

  /** Height of the bottom panel as a fraction of the screen (for camera framing). */
  /** Astra's leave-confirm dialog (battle-dialogs/leave-confirm): Stay / Leave, it counts as a loss */
  private confirmLeave() {
    const scrim = el('div', 'cc-leave');
    scrim.setAttribute('role', 'alertdialog');
    scrim.setAttribute('aria-label', 'Leave this match?');
    const box = el('div', 'box', `<div class="hd"><img src="${kitUrl('dialog/icon-warn.svg')}" alt="">Leave this match?</div><div class="bd">${medal('warn')}<p>It counts as a loss.</p></div>`);
    const row = el('div', 'row');
    const stay = el('button', 'cc-btn green', 'Stay');
    stay.type = 'button';
    stay.addEventListener('click', () => { this.cb.sound('click'); scrim.remove(); });
    const leave = el('button', 'cc-btn red', 'Leave');
    leave.type = 'button';
    leave.addEventListener('click', () => { scrim.remove(); this.cb.quit(); });
    row.append(stay, leave);
    box.appendChild(row);
    scrim.appendChild(box);
    scrim.addEventListener('click', (e) => { if (e.target === scrim) scrim.remove(); });
    this.root.appendChild(scrim);
    stay.focus();
  }

  trayFraction(): number {
    const h = this.panel.getBoundingClientRect().height;
    const total = this.root.getBoundingClientRect().height || window.innerHeight;
    return Math.min(0.42, (h + 2) / Math.max(1, total) + 0.004);
  }

  /** Height of the top strip (opponent + timer) as a fraction of the screen. */
  topFraction(): number {
    const r = this.top.getBoundingClientRect(), total = this.root.getBoundingClientRect();
    return Math.min(0.2, (r.bottom - total.top + 2) / Math.max(1, total.height || window.innerHeight));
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
  private emoteTray!: HTMLDivElement;
  private lastEmote = -9;

  /** the 4 equipped emotes (from the profile) */
  setEmotes(ids: string[]) {
    this.emoteTray.innerHTML = '';
    for (const id of ids.slice(0, 4)) {
      const em = emoteById(id);
      const b = el('button', `em ${em.anim}`, `${em.svg}<span>${em.text}</span>`);
      b.type = 'button';
      b.setAttribute('aria-label', `Emote: ${em.text}`);
      b.addEventListener('click', () => { this.emoteTray.hidden = true; if (this.clock - this.lastEmote < 2) return; this.lastEmote = this.clock; this.showEmote(this.seat, id); this.cb.emote?.(id); this.cb.sound('click'); });
      this.emoteTray.appendChild(b);
    }
  }

  /** 2v2: quick team pings in the emote tray ("Go left!", "Defend!", ...) */
  enableTeamPings(pings: Array<[string, string]>, send: (id: string) => void) {
    const row = el('div', 'cc-pingrow');
    for (const [id, text] of pings) {
      const b = el('button', 'cc-pingbtn', text);
      b.type = 'button';
      b.setAttribute('aria-label', `Team ping: ${text}`);
      b.addEventListener('click', () => {
        this.emoteTray.hidden = true;
        if (this.clock - this.lastEmote < 1) return;
        this.lastEmote = this.clock;
        send(id);
        this.teamPing('You', text);
        this.cb.sound('click');
      });
      row.appendChild(b);
    }
    this.emoteTray.prepend(row);
  }

  /** a teammate's ping, shown big over my side for a moment */
  teamPing(from: string, text: string) {
    const d = el('div', 'cc-teamping', `<small>${escHtml(from)}</small><b>${escHtml(text)}</b>`);
    d.setAttribute('role', 'status');
    this.root.appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }

  /** an emote pops up: mine above my side, the opponent's under their name */
  /** `team`: the seat that sent it (mine = my own seat) */
  showEmote(team: Seat, id: string) {
    const em = emoteById(id);
    const mine = team === this.seat;
    this.root.querySelectorAll(`.cc-emote.${mine ? 'me' : 'them'}`).forEach((e) => e.remove());
    const d = el('div', `cc-emote ${mine ? 'me' : 'them'} ${em.anim}`, `${em.svg}<b>${em.text}</b>`);
    this.root.appendChild(d);
    setTimeout(() => d.remove(), 2400);
  }

  /** GOD card played: the screen dims, a golden title slams in */
  godMoment(name: string, mine: boolean) {
    const d = el('div', `cc-godmoment ${mine ? 'blue' : 'red'}`, `<div class="t outline"><small>${mine ? 'GOD card' : 'Enemy GOD card'}</small>${name}</div>`);
    this.root.appendChild(d);
    setTimeout(() => d.remove(), 2200);
  }

  banner(text: string, style: 'gem' | 'sun' | 'red' | 'blue') {
    const b = el('div', `b ${style}`, text);
    this.bannerBox.innerHTML = '';
    this.bannerBox.appendChild(b);
    setTimeout(() => b.remove(), 2000);
  }

  /** a short white screen flash on the heaviest impacts (High; respects reduced motion) */
  flash() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const f = el('div', 'cc-hitflash');
    this.root.appendChild(f);
    setTimeout(() => f.remove(), 260);
  }

  /** Small notice under the top bar. */
  note(text: string, ms = 1600) {
    this.noteEl.textContent = text;
    this.noteEl.classList.remove('hidden');
    clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => this.noteEl.classList.add('hidden'), ms);
  }

  toast(text: string, ms = 1600) { this.note(text, ms); }

  /** Sim events: name + level pops up where a card is played. */
  onEvents(events: SimEvent[]) {
    for (const ev of events) {
      if (ev.type !== 'played') continue;
      const def = CARDS[ev.card];
      const mine = ev.team === this.team;
      const mate = mine && ev.seat !== this.seat;
      const lv = this.getSim().players[ev.seat ?? ev.team].levels[ev.card] ?? CARD_LEVEL;
      // 2v2: a name plate says who played it (your teammate in their own colour)
      const who = this.seatNames && ev.seat !== this.seat ? `<div class="who">${escHtml(this.seatNames[ev.seat] ?? '')}</div>` : '';
      const root = el('div', `cc-deploy ${mate ? 'mate' : mine ? 'blue' : 'red'}`, `${who}<div class="n">${def.name}</div><div class="l">Lvl ${lv}</div>`);
      const rank=masteryStar(this.masteryStars?.[ev.seat ?? ev.team]?.[ev.card]);
      if(rank){
        const stars=el('span','cc-deploy-mastery','★'.repeat(rank));
        stars.setAttribute('aria-hidden','true');
        stars.dataset.starRank=String(rank);
        root.querySelector('.l')!.appendChild(stars);
      }
      this.overlay.appendChild(root);
      const h = def.unit ? 2.6 : 1.2;
      this.popups.push({ root, world: toWorld(ev.x, ev.y, h), born: this.clock });
    }
  }

  // ---------------------------------------------------------------- drawing

  private screen(v: THREE.Vector3): { x: number; y: number } {
    const r = this.view.renderer.domElement.getBoundingClientRect();
    const rr = this.root.getBoundingClientRect();
    this.proj.copy(v).project(this.view.camera);
    return { x: r.left - rr.left + ((this.proj.x + 1) / 2) * r.width, y: r.top - rr.top + ((1 - this.proj.y) / 2) * r.height };
  }

  /** height of model-file units (set by the match) */
  modelHeight: (card: CardId) => number = () => 3;
  /** online: my moves sent but not landed yet (instant feedback hides the card, shows a ghost) */
  inFlight: () => Command[] = () => [];
  private ghosts: HTMLDivElement[] = [];
  private flyingKey = '';

  /** online: what the opponent label says under their name */
  setOpponentTag(text: string) {
    const cl = this.root.querySelector<HTMLElement>('.cc-opp .cl');
    if (cl) cl.textContent = text;
  }

  private pingEl: HTMLDivElement | null = null;
  /** online: the connection quality pill (null hides it) */
  /** ping chip (online); weak: the connection keeps dropping moves, so cards land a little later */
  setPing(ms: number | null, weak = false) {
    if (ms === null) { this.pingEl?.remove(); this.pingEl = null; return; }
    if (!this.pingEl) {
      this.pingEl = el('div', 'cc-ping');
      this.pingEl.setAttribute('role', 'status');
      this.root.appendChild(this.pingEl);
    }
    const q = weak ? 'bad' : ms < 120 ? 'good' : ms < 250 ? 'ok' : 'bad';
    const t = `${Math.round(ms)} ms${weak ? ' · weak signal' : ''}`;
    if (this.pingEl.textContent !== t) { this.pingEl.innerHTML = `<i class="${q}"></i>${t}`; this.pingEl.setAttribute('aria-label', `Ping ${t}`); this.pingEl.className = `cc-ping ${q}`; }
  }

  private waitEl: HTMLDivElement | null = null;
  /** online: a dim overlay with a message ("Opponent reconnecting... 27"); null hides it */
  setWaiting(title: string | null, sub = '') {
    if (title === null) { this.waitEl?.remove(); this.waitEl = null; return; }
    if (!this.waitEl) {
      this.waitEl = el('div', 'cc-waitover');
      this.waitEl.setAttribute('role', 'alert');
      this.waitEl.innerHTML = '<div class="box"><div class="spin" aria-hidden="true"></div><b></b><small></small></div>';
      this.root.appendChild(this.waitEl);
    }
    this.waitEl.querySelector('b')!.textContent = title;
    this.waitEl.querySelector('small')!.textContent = sub;
  }
  private abilities: { button: HTMLButtonElement; card: CardId | null; key: string }[] = [];

  private clearAim() {
    if (!this.aiming) return;
    this.aiming = null;
    for (const { button } of this.abilities) {
      button.classList.remove('aiming');
      if (button.hasAttribute('aria-pressed')) button.setAttribute('aria-pressed', 'false');
    }
    this.noteEl.classList.add('hidden');
  }

  update(dt = 1 / 60, alpha = 1) {
    this.clock += dt;
    const sim = this.getSim();
    const me = sim.players[this.seat];
    // crowns are per team (kept on the team's first seat)
    const ours = sim.players[this.team], them = sim.players[this.team === 0 ? 1 : 0];
    let active = 0;
    let aimingShown = false;
    for (const card of me.deck) {
      const ab = CARDS[card].ability;
      if (!ab || !sim.entities.some(e => e.alive && e.owner === this.seat && e.card === card && e.kind !== 'tower')) continue;
      const slot = this.abilities[active++];
      if (!slot) break;
      const cd = Math.ceil(sim.abilityCooldown(this.seat, card) / TICK_RATE);
      const ok = sim.canUseAbility(this.seat, card).ok;
      const key = `${card}|${cd}|${ok}`;
      if (this.aiming === card && ok) aimingShown = true;
      if (key === slot.key) continue;
      slot.key = key;
      slot.card = card;
      slot.button.hidden = false;
      slot.button.disabled = !ok;
      slot.button.innerHTML = `<span class="nm">${ab.name}</span><span class="cost">${ab.cost ?? 2}</span>${cd > 0 ? `<span class="cd">${cd}s</span>` : ''}`;
      slot.button.classList.toggle('aiming', this.aiming === card);
      if (aimedAbilityHint(ab.effect.kind)) slot.button.setAttribute('aria-pressed', String(this.aiming === card));
      else slot.button.removeAttribute('aria-pressed');
      slot.button.setAttribute('aria-label', `${ab.name} ability (${ab.cost ?? 2} elixir)${cd > 0 ? `, ready in ${cd} s` : ''}`);
    }
    for (let i = active; i < this.abilities.length; i++) {
      const slot = this.abilities[i];
      if (!slot.card) continue;
      slot.key = '';
      slot.card = null;
      slot.button.hidden = true;
      slot.button.classList.remove('aiming');
      slot.button.removeAttribute('aria-pressed');
    }
    if (this.aiming && !aimingShown) this.clearAim();
    this.panel.classList.toggle('has-abilities', active > 0);
    // timer
    // regular time counts down; overtime has no end, so it counts up
    const secs = sim.overtime ? Math.floor(sim.overtimeTicks / TICK_RATE) : Math.ceil(sim.timeLeftTicks / TICK_RATE);
    this.setText(this.timer, `${sim.overtime ? '+' : ''}${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
    this.setText(this.timerLabel, sim.event?.id==='tripleElixir' ? 'Elixir x3!' : sim.event?.id==='suddenDeath' ? 'First tower' : sim.overtime ? 'Overtime' : sim.doubleEnergy ? 'Elixir x2!' : 'Time left');
    this.timerBox.classList.toggle('ot', sim.overtime);
    this.timerBox.classList.toggle('x2', sim.event?.id==='tripleElixir' || (sim.doubleEnergy && !sim.overtime));
    // crowns
    ([ours.stars, them.stars] as const).forEach((n, side) => {
      if (n === this.crownCount[side]) return;
      const pill = this.crowns[side];
      pill.querySelector('span')!.textContent = String(n);
      pill.setAttribute('aria-label', `${side === 0 ? 'You' : 'Opponent'}: ${n} crown${n === 1 ? '' : 's'}`);
      pill.classList.remove('pop'); void pill.offsetWidth; pill.classList.add('pop');
      this.crownCount[side] = n;
    });
    // elixir: smooth fill (online: minus what my in-flight moves will spend)
    const flying = this.inFlight();
    const spend = flying.reduce((a, c) => a + (c.type === 'play' ? CARDS[c.card].cost : c.type === 'ability' ? CARDS[c.card].ability?.cost ?? 2 : 0), 0);
    const e = Math.max(0, me.energy / ENERGY_UNIT - spend);
    this.shownElixir = this.shownElixir < 0 || prefersLessMotion() ? e : this.shownElixir + (e - this.shownElixir) * Math.min(1, dt * 12);
    const whole = String(Math.floor(e));
    this.setText(this.elixirNum, whole);
    if (this.elixirBox.getAttribute('aria-valuenow') !== whole) this.elixirBox.setAttribute('aria-valuenow', whole);
    const ew = `${((this.shownElixir / RULES.energyMax) * 100).toFixed(1)}%`;
    if (ew !== this.elixirW) { this.elixirW = ew; this.elixirFill.style.width = ew; }
    this.elixirBox.classList.toggle('x2', sim.elixirRate >= 2);
    const full = e >= RULES.energyMax - 0.01;
    if (full && !this.elixirBox.classList.contains('full') && this.started) this.cb.sound('elixirFull');
    this.elixirBox.classList.toggle('full', full);
    this.updateHand(me, e, flying);
    this.updateGhosts(flying);
    this.updateTowerBars();
    this.updateUnitBars(alpha);
    this.updatePopups();
    this.updateOffer(sim);
    // enemy upgrades (both players can see each other's upgrades)
    const ekey = JSON.stringify(them.mods);
    if (ekey !== this.enemyKey) {
      this.enemyKey = ekey;
      this.enemyMods.innerHTML = '';
      for (const ids of Object.values(them.mods)) for (const id of ids ?? []) {
        const m = MOD_BY_ID[id];
        const art = cardArt(m.card);
        const s = el('span', `m ${m.rarity}`, art ? `<img src="${art}" alt="">` : cardGlyph(m.card));
        s.title = `${CARDS[m.card].name}: ${m.name} - ${m.description}`;
        this.enemyMods.appendChild(s);
      }
    }
    this.hint.hidden = me.cardsPlayed > 0 || sim.tick > 20 * 12;
    this.started = true;
  }

  private elixirW = '';
  private evolutionMarkKey = '';
  private setText(el: HTMLElement, t: string) { if (el.textContent !== t) el.textContent = t; }

  private updateHand(me: Simulation['players'][number], e: number, flying: Command[] = []) {
    const meter=this.getSim().evolutionStatus(this.seat);
    const evolution=meter?.equipped;
    const charge=meter?.charge??0;
    const evolutionKey=evolution?`${evolution}|${charge}`:'';
    const evolutionChanged=evolutionKey!==this.evolutionMarkKey;
    this.evolutionMarkKey=evolutionKey;
    const modKey = JSON.stringify(me.mods);
    const modsChanged = modKey !== this.modKey;
    this.modKey = modKey;
    const away = new Set(flying.filter((c) => c.type === 'play').map((c) => c.type === 'play' && c.card));
    const fk = [...away].join(',');
    const flyChanged = fk !== this.flyingKey;
    this.flyingKey = fk;
    me.hand.forEach((c, i) => {
      // online: a card I just played leaves the hand at once (it lands a moment later)
      if (away.has(c)) {
        if (this.slotShown[i] !== null) { this.slots[i].innerHTML = '<div class="cc-empty"></div>'; this.slotShown[i] = null; }
        return;
      }
      if (flyChanged && this.slotShown[i] === null && this.slotCards[i] === c) this.slotReady[i] = 0; // refused by the server: it comes back
      if (c !== this.slotCards[i]) {
        this.slotCards[i] = c;
        // played card: leave the slot empty for a moment, then slide the new one in
        this.slotReady[i] = this.started ? this.clock + this.slotDelay : 0;
        if (this.started) { this.slots[i].innerHTML = '<div class="cc-empty"></div>'; this.slotShown[i] = null; }
      }
      const due = this.clock >= this.slotReady[i];
      if (due && (this.slotShown[i] !== c || modsChanged || evolutionChanged && c===evolution)) {
        const fresh = this.slotShown[i] !== c && this.started;
        this.slotShown[i] = c;
        const d = cardEl(c, me.mods[c] ?? [], true);
        d.dataset.slot = String(i);
        if (evolution===c) {
          const look=EVOLUTIONS[evolution];
          const ready=charge>=look.copies;
          d.classList.add('cc-evolution-card');
          d.classList.toggle('cc-evolution-ready',ready);
          d.style.setProperty('--evo-color',look.colour);
          const step=el('span','cc-evo-step');
          step.append(evolutionMark(evolution),ready?'Ready':`${charge}/${look.copies}`);
          step.setAttribute('aria-hidden','true');
          d.appendChild(step);
          d.setAttribute('aria-label',`${d.getAttribute('aria-label')??CARDS[c].name}, ${look.name} ${ready?'ready':`${charge} of ${look.copies}`}`);
        }
        d.tabIndex = 0;
        if (fresh) { d.classList.add('drawn'); this.cb.sound('draw1'); }
        if (c === this.selected) d.classList.add('selected');
        d.setAttribute('aria-pressed', String(c === this.selected));
        this.slots[i].innerHTML = '';
        this.slots[i].appendChild(d);
      }
    });
    const nk = me.queue[0] + modKey;
    if (nk !== this.nextKey) {
      this.nextKey = nk;
      this.nextSlot.innerHTML = '';
      const nc = cardEl(me.queue[0], me.mods[me.queue[0]] ?? [], true);
      nc.removeAttribute('role');
      this.nextSlot.append(nc);
    }
    for (const d of this.hand.querySelectorAll<HTMLDivElement>('.cc-slot > .cc-card')) {
      d.classList.toggle('unaffordable', CARDS[d.dataset.card as CardId].cost > e);
    }
  }

  private updateTowerBars() {
    const sim = this.getSim();
    const panelTop = this.panel.getBoundingClientRect().top - this.root.getBoundingClientRect().top;
    for (const b of this.bars) {
      const t = sim.entity(b.id);
      const alive = !!t && t.alive && t.hp > 0;
      if (!alive) { if (!b.dead) { b.dead = true; b.root.hidden = true; } continue; }
      const frac = t!.hp / t!.maxHp;
      if (Math.abs(frac - b.shown) > 0.0005) {
        b.shown = frac;
        const w = `${frac * 100}%`;
        b.fill.style.width = w;
        (b.fill.previousElementSibling as HTMLElement).style.width = w; // lighter chip catches up after a beat (CSS)
        b.num.textContent = String(Math.ceil(t!.hp));
        b.bar.hidden = false; // main towers reveal their bar once damaged
      }
      const p = this.screen(b.anchor);
      if (b.below) p.y = Math.min(p.y, panelTop - 26); // never under the card panel
      else p.y = Math.max(p.y, 26); // never off the top edge
      // only touch the DOM when something actually changed (cheap on phones)
      const tf = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, ${b.below ? '0' : '-100%'})`;
      if (tf !== b.tf) { b.tf = tf; b.root.style.transform = tf; }
    }
  }

  private updateUnitBars(alpha: number) {
    const sim = this.getSim();
    let n = 0;
    const placed: Array<[number, number]> = [];
    for (const e of sim.entities) {
      if (!e.alive || e.kind === 'tower' || e.hp >= e.maxHp && e.shield <= 0) continue;
      const kind = modelKind(e);
      const modelH = !kind && e.card && CARDS[e.card].model ? this.modelHeight(e.card) : 0;
      if (!kind && !modelH) continue;
      const x = e.px + (e.x - e.px) * alpha, y = e.py + (e.y - e.py) * alpha;
      let top = modelH + 0.3;
      if (kind) top = hoverOf(kind) + unitHeight(kind, e.baseRadius ?? e.radius) * (e.scale ?? 1) + 0.15;
      let ub = this.unitBars[n];
      if (!ub) {
        const root = el('div', 'cc-ubar');
        const lvl = el('div', 'cc-lv', String(CARD_LEVEL));
        const bar = el('div', 'bar');
        const fill = el('div', 'fill');
        bar.append(el('div', 'chip'), fill);
        root.append(lvl, bar);
        this.overlay.appendChild(root);
        ub = this.unitBars[n] = { root, fill, lvl, team: -1 };
      }
      const elv = String(e.card ? sim.players[e.owner].levels[e.card] ?? CARD_LEVEL : CARD_LEVEL);
      if (ub.lvl.textContent !== elv) ub.lvl.textContent = elv;
      if (ub.team !== e.team) {
        ub.team = e.team;
        const mine = e.team === this.team;
        const col = mine && e.owner !== this.seat && this.seatNames ? 'mate' : mine ? 'blue' : 'red';
        ub.root.className = `cc-ubar ${col}`;
        ub.lvl.className = `cc-lv ${col}`;
      }
      const p = this.screen(this.tmpW.copy(toWorld(x, y, top)));
      // never stack bars: a bar that would sit on top of another is skipped
      // (e.g. a tight group of swarm aliens shows one bar, not six)
      if (placed.some(([px, py]) => Math.abs(px - p.x) < 34 && Math.abs(py - p.y) < 14)) continue;
      placed.push([p.x, p.y]);
      if (ub.root.hidden) ub.root.hidden = false;
      const w = `${Math.round(Math.max(0, e.hp / e.maxHp) * 100)}%`;
      if (w !== ub.w) {
        // a freshly shown bar starts full-chip so the first hit reads too
        ub.w = w; ub.fill.style.width = w;
        (ub.fill.previousElementSibling as HTMLElement).style.width = w;
      }
      const tf = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
      if (tf !== ub.tf) { ub.tf = tf; ub.root.style.transform = tf; }
      n++;
    }
    for (let i = n; i < this.unitBars.length; i++) if (!this.unitBars[i].root.hidden) this.unitBars[i].root.hidden = true;
  }

  private updatePopups() {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      const age = this.clock - p.born;
      if (age > this.popupLife) { p.root.remove(); this.popups.splice(i, 1); continue; }
      const s = this.screen(p.world);
      const rise = Math.min(age, 0.4) * 30;
      const fadeAt = this.popupLife - 0.4;
      p.root.style.opacity = String(age < fadeAt ? 1 : 1 - (age - fadeAt) / 0.4);
      p.root.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - rise).toFixed(1)}px) translate(-50%, -100%) scale(${age < 0.15 ? 0.6 + age * 2.7 : 1})`;
    }
  }

  private updateOffer(sim: Simulation) {
    const classic = sim.classicPreviewChoice;
    const slot = classic?.seats.find((s) => s.seat === this.seat);
    const offer = slot && classic
      ? { id: slot.offerId, options: slot.options.map((o) => o.id), expiresTick: classic.deadline }
      : sim.players[this.seat].offer;
    const okey = offer ? `${offer.id}` : '';
    if (okey !== this.offerKey) {
      this.offerKey = okey;
      this.offerBox.hidden = !offer;
      if (slot) { this.onCancel(); this.select(null); this.clearAim(); }
      if (offer) {
        const tiers = offer.options.map((id) => MOD_BY_ID[id].rarity);
        const wild = tiers.includes('unstoppable');
        this.cb.sound(wild ? 'unstoppable' : 'offer');
        this.offerBox.classList.toggle('wild', wild);
        this.offerBox.innerHTML = `<h3>${wild ? '<span class="ust">UNSTOPPABLE</span> <small>Pick one</small>' : slot ? 'Battle paused <small>Pick one</small>' : 'Chaos upgrade <small>Pick one</small>'}</h3>`;
        this.offerBox.querySelector('h3')!.appendChild(this.offerSeconds);
        // an UNSTOPPABLE in the offer: a big reveal first, then the cards fly in
        if (wild && !prefersLessMotion()) {
          const flash = el('div', 'cc-ustflash');
          flash.innerHTML = '<b>UNSTOPPABLE</b><small>is on offer</small>';
          this.root.appendChild(flash);
          setTimeout(() => flash.remove(), 1500);
        }
        const opts = el('div', 'opts');
        if (slot) opts.style.gridTemplateColumns = 'repeat(2,minmax(0,1fr))';
        offer.options.forEach((id, i) => {
          const m = MOD_BY_ID[id];
          const tier = slot?.options[i]?.tier;
          const t = tier === 'common' ? { ...TIER_COLOR.rare, label: 'Common' } : TIER_COLOR[tier ?? m.rarity];
          const b = el('button', `cc-opt ${m.rarity}`);
          b.style.setProperty('--tc', t.c); b.style.setProperty('--tl', t.light); b.style.setProperty('--td', t.dark);
          b.type = 'button';
          const art = cardArt(m.card);
          b.innerHTML = `<div class="ic">${chaosIcon(m)}</div><div class="r">${t.label}</div><div class="n">${m.name}</div>`
            + `<div class="who">${art ? `<img src="${art}" alt="">` : `<span class="ph">${cardGlyph(m.card)}</span>`}<span>${CARDS[m.card].name}</span></div><div class="d">${m.description}</div>`;
          b.setAttribute('aria-label', `${t.label}: ${m.name} for ${CARDS[m.card].name}. ${m.description}`);
          b.addEventListener('click', () => { this.cb.pick(i as 0 | 1 | 2); if (!slot) this.offerBox.hidden = true; });
          opts.appendChild(b);
        });
        const timer = el('div', 'timer');
        timer.appendChild(this.offerTimer);
        this.offerBox.append(opts, timer);
      }
    }
    if (offer) {
      if (slot) for (const option of this.offerBox.querySelectorAll('button')) option.disabled = slot.picked !== null;
      const ticks = offer.expiresTick - (classic?.decisionTick ?? sim.tick);
      const remaining = formatOfferTime(ticks, TICK_RATE);
      this.setText(this.offerSeconds, remaining);
      this.offerTimer.style.width = `${Math.max(0, Math.min(1, ticks / ((classic ? CLASSIC_PREVIEW_DECISION_SECONDS : RULES.modifierChoiceSeconds) * TICK_RATE))) * 100}%`;
    }
  }

  // ---------------------------------------------------------------- input

  private cardFromEvent(e: Event): CardId | null {
    const t = (e.target as HTMLElement).closest<HTMLDivElement>('.cc-slot > .cc-card');
    return t ? (t.dataset.card as CardId) : null;
  }

  private onCardDown(e: PointerEvent) {
    if (this.getSim().classicPreviewChoice) return;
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
      this.placement.show(d.card, this.getSim(), this.seat);
      this.ghost.hidden = false;
      const art = cardArt(d.card);
      this.ghost.innerHTML = art ? `<img src="${art}" alt="">` : cardGlyph(d.card);
      this.hand.querySelector(`.cc-slot > [data-card="${d.card}"]`)?.classList.add('dragging');
      this.offerBox.classList.add('faded'); // don't hide your half of the arena while placing
    }
    if (!d.moved) return;
    e.preventDefault();
    const rr = this.root.getBoundingClientRect();
    const p = this.overArena(e.clientX, e.clientY);
    this.ghost.hidden = !!p;
    this.ghost.style.transform = `translate(${e.clientX - rr.left}px, ${e.clientY - rr.top - 30}px)`;
    // the ghost shows where the card will really land: troops and buildings snap to the
    // nearest spot they're allowed on (Clash-style), spells go where the finger is
    const q = p && this.getSim().dropSpot(this.seat, d.card, p.x, p.y);
    if (p && q) this.placement.move(q.x, q.y, this.getSim().canPlay(this.seat, d.card, q.x, q.y).ok);
    else if (p) this.placement.move(p.x, p.y, false);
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

  /** an aimed ability waiting for a tap on the arena */
  private aiming: CardId | null = null;

  private onArenaTap(e: PointerEvent) {
    if (this.getSim().classicPreviewChoice) return;
    if (!this.menu.hidden) { this.menu.hidden = true; return; }
    if (this.aiming && !this.dragging) {
      const p = this.overArena(e.clientX, e.clientY);
      if (!p) return;
      const card = this.aiming;
      this.clearAim();
      this.cb.ability(card, p.x, p.y);
      return;
    }
    if (!this.selected || this.dragging) return;
    const p = this.overArena(e.clientX, e.clientY);
    if (!p) return;
    this.tryPlay(this.selected, p.x, p.y);
  }

  private select(card: CardId | null) {
    if (card) this.clearAim();
    this.selected = card;
    for (const d of this.hand.querySelectorAll<HTMLDivElement>('.cc-slot > .cc-card')) {
      const selected = d.dataset.card === card;
      d.classList.toggle('selected', selected);
      d.setAttribute('aria-pressed', String(selected));
    }
    if (card) this.placement.show(card, this.getSim(), this.seat);
    else this.placement.hide();
  }

  /** Arena coords under a screen point, ignoring points over the panel or the top strip. */
  private overArena(x: number, y: number): { x: number; y: number } | null {
    if (y > this.panel.getBoundingClientRect().top + 6 || y < this.top.getBoundingClientRect().bottom) return null;
    return this.view.pick(x, y);
  }

  private updateGhosts(flying: Command[]) {
    const plays = flying.filter((c): c is Extract<Command, { type: 'play' }> => c.type === 'play');
    while (this.ghosts.length < plays.length) {
      const g = el('div', 'cc-ghost');
      g.setAttribute('aria-hidden', 'true');
      this.overlay.appendChild(g);
      this.ghosts.push(g);
    }
    this.ghosts.forEach((g, i) => {
      const c = plays[i];
      g.hidden = !c;
      if (!c) return;
      if (g.dataset.card !== c.card) {
        g.dataset.card = c.card;
        const art = cardArt(c.card);
        g.innerHTML = `<span class="ring"></span>${art ? `<img src="${art}" alt="">` : cardGlyph(c.card)}`;
      }
      const p = this.screen(toWorld(c.x, c.y, 0));
      g.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
    });
  }

  private tryPlay(card: CardId, x: number, y: number) {
    const sim = this.getSim();
    const flying = this.inFlight();
    if (flying.some((c) => c.type === 'play' && c.card === card)) return; // already on its way
    const spend = flying.reduce((a, c) => a + (c.type === 'play' ? CARDS[c.card].cost : c.type === 'ability' ? CARDS[c.card].ability?.cost ?? 2 : 0), 0);
    if (spend && sim.players[this.seat].energy / ENERGY_UNIT - spend < CARDS[card].cost) { this.cb.sound('deny'); this.note('Not enough elixir', 1200); return; }
    const spot = sim.dropSpot(this.seat, card, x, y);
    if (spot) ({ x, y } = spot);
    const check = sim.canPlay(this.seat, card, x, y);
    if (!check.ok) {
      this.cb.sound('deny');
      this.note(check.reason === 'not enough energy' ? 'Not enough elixir' : check.reason === 'drop it on one of your units' ? 'Drop Portal on one of your units' : 'You can only deploy on your side', 1200);
      return;
    }
    this.cb.play(card, x, y);
    this.select(null);
  }
}
