import './secondaryMenu.css';
import './collectionShop.css';
import { buildQuestJournal, claimVerifiedJournal, formatJournalReward, updateJournalClock } from './questJournal';
import { progressSync } from '../online/progressSync';
import { openArenaUnlockArt } from './roadArt';
import { openProfile } from './identity';
import { buildFriendsPanel } from './friends';
import { buildLeaderboardPanel } from './leaderboard';
import type { TopList } from '../online/ranked';
import type { Friend, Social } from '../online/social';
import {
  ARENAS, TROPHY_ROAD, arenaIndex, rewardArena, CARD_IDS, CARDS, cardProgress, CHESTS, chestState, claimables, COSMETICS,
  isBought, msToWeekEnd, shopItems, formatRoomCode, normalizeRoomCode,
  gemsToOpen, chestTimeText, journalReady, questDay, RARITY, setDeckCard,
  type BattleRewards, type CardId, type ChestKind, type MatchResult, type Profile, type Simulation, type Team,
} from '@games/chaos-core';
import { buy, claimAchievement, nowServer, openChest, startUnlock } from '../progressOps';
import { type Settings } from '../settings';
import { astraHero } from './astraArt';
import { buildQuests, buildRoad, chestSvg, flyCurrency, fmtTime, openChestSequence, setBadge, toast } from './economyUi';
import { button, el } from './dom';
import { infoOnTap, openCardInfo, setCardInfoHandler, type CardInfoHost } from './cardInfo';
import { ICON } from './icons';
import { COIN, GEM, kitIcon, kitUrl, medal } from './kit';
import { ONLINE_OFF_TEXT } from '../online/flow';
import { EQUAL_LEVEL } from '@games/chaos-online';
import type { Sfx } from '../audio';
import { openSettings as openSettingsSheet } from './settingsSheet';
import { ChaosEventsPanel, type EventsActions } from './chaosEvents';
import { showResults as showResultsScreen } from './resultsScreen';
import { firstOpenTip, guidedBattleButton } from './onboarding';
import { seeOnboardingTip } from '../progressOps';
import type { OnboardingTip } from '@games/chaos-core';
import { setMenuArenaForTrophies, setMenuBackdropVisible } from './menuBackdrop';
import './arenaWorld.css';

export interface MenuCallbacks {
  start(): void;
  startPractice(): void;
  settingsChanged(s: Settings): void;
  saveProfile(): void;
  /** a save code was imported: replace the whole profile */
  replaceProfile(p: Profile): void;
  click(): void;
  tab(): void;
  /** named UI sounds */
  sound?(n: Sfx): void;
  /** frames of a card's 3D model turning (card info pages) */
  spin?(id: CardId): Promise<string[]>;
  mastery?: CardInfoHost['mastery'];
  /** online 1v1 with a friend */
  chaosEvents?: EventsActions;
  evolutions?(from:HTMLElement):void;
  online?: { available(): boolean; create(equal: boolean): void; join(code: string): void; create2v2?(): void; public2v2?(): void };
}

const TABS = [
  { id: 'shop', label: 'Shop', icon: kitIcon('shop') },
  { id: 'cards', label: 'Cards', icon: kitIcon('deck') },
  { id: 'battle', label: 'Battle', icon: kitIcon('battle') },
  { id: 'friends', label: 'Social', icon: kitIcon('friends') },
  { id: 'chaos', label: 'Events', icon: kitIcon('chaos-mark') },
] as const;
type TabId = (typeof TABS)[number]['id'];

// small inline glyphs for the social action buttons (same outlined style as the other icons)


const soon = (txt = 'Coming soon') => `<span class="cc-soon">${txt}</span>`;

/** a shop section header: big outlined title, optional clock + timer */
const shopHead = (title: string, timer: string) => `<div class="cc-shead"><h3>${title}</h3>${timer ? `<span>${kitIcon('clock')}${timer}</span>` : ''}</div>`;
/** a gold price pill: currency picture + live amount */
const priceHtml = (n: number, cur: 'coin' | 'gem') => `<div class="price"><img src="${cur === 'coin' ? COIN : GEM}" alt=""><b>${n.toLocaleString('en-GB')}</b></div>`;

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class Menus {
  /** friends (set up by main once the relay is known) */
  social: Social | null = null;
  /** invite a friend into a new room (main wires it to the online flow) */
  inviteFriend: ((f: Friend, mode: '1v1' | '2v2') => void) | null = null;
  /** told when a tab opens */
  onTab: ((tab: TabId) => void) | null = null;
  /** the global leaderboard (fetched by main) */
  top: TopList | null = null;
  /** 2v2 online is available (invites can offer it) */
  has2v2 = false;
  private hasEvolutions = false;
  enableEvolutions() { if(!this.hasEvolutions){this.hasEvolutions=true;if(this.visited.has('cards'))this.buildCards();} }
  readonly menu = el('div', 'cc-menu cc-arena-world');
  readonly results = el('div', 'cc-results');
  private sheet = el('div', 'cc-sheet');
  private modes = el('div', 'cc-modes');
  private track = el('div', 'cc-track');
  private topbar = el('div', 'cc-mtop');
  private tabButtons = new Map<TabId, HTMLButtonElement>();
  private pages = new Map<TabId | 'events', HTMLDivElement>();
  private visited = new Set<TabId>();
  private questShortcut: HTMLButtonElement | null = null;
  private tab: TabId = 'battle';
  private swapCard: CardId | null = null;
  private road = el('div', 'cc-modes cc-roadscreen');
  private duel = el('div', 'cc-modes cc-duel');
  /** where full-screen overlays (chest opening, sheets) go */
  readonly overlayParent: HTMLElement;
  private chestRow: HTMLElement | null = null;
  private chestHead: HTMLElement | null = null;
  private chaosEventsPanel?: ChaosEventsPanel;
  current: string | null = null;

  constructor(parent: HTMLElement, readonly s: Settings, public p: Profile, readonly cb: MenuCallbacks) {
    setCardInfoHandler((id) => this.showCardInfo(id));
    this.overlayParent = parent;
    this.road.hidden = true;
    this.duel.hidden = true;
    this.results.hidden = true;
    this.sheet.hidden = true;
    this.modes.hidden = true;
    this.sheet.addEventListener('click', (e) => { if (e.target === this.sheet) this.closeSheet(); });
    parent.append(this.menu, this.results, this.sheet);
    const pagesBox = el('div', 'cc-pages');
    pagesBox.appendChild(this.track);
    const bar = el('nav', 'cc-tabbar');
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Main navigation');
    for (const t of TABS) {
      const page = el('div', `cc-page ${t.id}`);
      page.setAttribute('role', 'tabpanel');
      page.id = `cc-panel-${t.id}`;
      page.setAttribute('aria-labelledby', `cc-tab-${t.id}`);
      page.dataset.tab = t.id;
      this.pages.set(t.id, page);
      this.track.appendChild(page);
      const b = el('button', `cc-tab ${t.id}`, `<span class="ico" aria-hidden="true">${t.icon}</span><span class="lb">${t.label}</span>`);
      b.type = 'button';
      b.id = `cc-tab-${t.id}`;
      b.setAttribute('aria-controls', page.id);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', `${t.label} tab`);
      b.addEventListener('click', () => { this.cb.tab(); this.go(t.id); });
      b.addEventListener('keydown', (ev) => {
        const i = TABS.findIndex((tab) => tab.id === t.id);
        const next = ev.key === 'Home' ? 0 : ev.key === 'End' ? TABS.length - 1 :
          ev.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length :
          ev.key === 'ArrowRight' ? (i + 1) % TABS.length : -1;
        if (next < 0) return;
        ev.preventDefault();
        const target = TABS[next].id;
        this.cb.tab(); this.go(target); this.tabButtons.get(target)?.focus();
      });
      this.tabButtons.set(t.id, b);
      bar.appendChild(b);
    }
    this.pages.set('events', el('div', 'cc-page events cc-quest-content'));
    this.menu.append(this.topbar, pagesBox, bar, this.modes, this.road, this.duel);
    this.swipe(pagesBox);
    this.go('battle', false);
    // an invite link (?room=CODE) opens the 1v1 Friends screen with the code filled in
    const room = normalizeRoomCode(new URLSearchParams(location.search).get('room') ?? '');
    if (room) this.openDuel(room);
  }

  show(which: 'main' | 'results' | null) {
    this.menu.hidden = which !== 'main';
    this.results.hidden = which !== 'results';
    if (which !== 'main') { this.pages.get('cards')?.querySelector('.cc-first-tip')?.remove(); this.closeSheet(); this.closeModes(); this.road.hidden = true; this.duel.hidden = true; }
    this.current = which;
    setMenuBackdropVisible(which === 'main');
    if (which === 'main') this.refreshAll();
  }

  /** card pictures finished loading in the background: redraw the pages that show cards */
  refreshArt() {
    if (this.visited.has('cards')) this.buildCards();
    if (this.visited.has('shop')) this.buildShop();
  }

  /** the 3D icons arrived: redraw everything that shows coins, gems, trophies, crowns or chests */
  refreshIcons() {
    this.refreshAll();
  }

  /** redraw everything that shows profile data */
  refreshAll() {
    setMenuArenaForTrophies(this.p.trophies);
    this.buildTopbar();
    this.buildBattle();
    if (this.visited.has('cards')) this.buildCards();
    if (this.visited.has('shop')) this.buildShop();
    if (this.visited.has('friends')) this.buildFriends();
    if (this.pages.get('events')!.isConnected) this.buildEvents();
    this.badges();
    this.social?.start();
  }

  private questClockDay = -1;

  /** once a second while the menu is up: chest timers, quest reset, badges */
  tick(now = nowServer()) {
    if (this.current !== 'main') return;
    const day = questDay(now);
    const quests = this.pages.get('events')!;
    if (this.questClockDay !== day) { this.questClockDay = day; if (quests.isConnected) this.buildEvents(); this.badges(); }
    if (quests.isConnected) updateJournalClock(quests, now);
    if (this.chestRow) this.drawChests(now);
    if(this.tab==='chaos')this.chaosEventsPanel?.tick();
    const sr = this.pages.get('shop')!.querySelector('.cc-shopreset') as HTMLElement | null;
    if (sr) this.buildEventsTimer(sr, now);
    this.badges(now);
  }

  private buildEventsTimer(elm: HTMLElement, now: number) {
    const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
    elm.textContent = fmtTime(midnight.getTime() - now);
  }

  /** red count badges on tabs when something can be claimed / upgraded / opened */
  /** the friends list changed (a request, someone came online, ...) */
  refreshFriends() {
    if (!this.visited.has('friends')) { this.badges(); return; }
    const page = this.pages.get('friends')!;
    const scroll = page.scrollTop;
    this.buildFriends();
    page.scrollTop = scroll;
    this.badges();
  }

  private badges(now = nowServer()) {
    const c = claimables(this.p, now);
    setBadge(this.tabButtons.get('friends')!, this.social?.incomingCount() ?? 0);
    setBadge(this.tabButtons.get('cards')!, c.upgrades);
    setBadge(this.tabButtons.get('battle')!, c.chests + c.road);
    const quests = journalReady(this.p, now) + c.achievements;
    if (this.questShortcut) setBadge(this.questShortcut, quests);
    setBadge(this.tabButtons.get('chaos')!, quests);
    const gift = shopItems(this.p, now, new Date(now).getTimezoneOffset()).find((i) => i.kind === 'gift');
    setBadge(this.tabButtons.get('shop')!, gift && !isBought(this.p, gift, now, new Date(now).getTimezoneOffset()) ? 1 : 0);
  }

  /** @internal (settings / results modules) */
  save() { this.cb.saveProfile(); }
  /** @internal (settings / results modules) */
  snd(n: Sfx) { if (this.cb.sound) this.cb.sound(n); else this.cb.click(); }

  /** Arena World uses the arena backdrop, not a second continuously rendered scene. */
  get coversScreen() { return this.current === 'main'; }
  get onBattleTab() { return this.current === 'main' && this.tab === 'battle'; }

  go(tab: TabId, animate = true) {
    const was = this.tab;
    if (!this.visited.has(tab)) {
      this.visited.add(tab);
      if (tab === 'battle') this.buildBattle();
      if (tab === 'cards') this.buildCards();
      if (tab === 'shop') this.buildShop();
      if (tab === 'friends') this.buildFriends();
      if (tab === 'chaos' && this.cb.chaosEvents) {
        this.chaosEventsPanel = new ChaosEventsPanel(this.pages.get('chaos')!, this.cb.chaosEvents, (streak) => this.openQuests(streak));
      }
    }
    this.tab = tab;
    this.menu.dataset.active = tab;
    if (!this.topbar.firstChild) this.buildTopbar();
    this.onTab?.(tab);
    if (tab === 'chaos') this.chaosEventsPanel?.refresh();
    const i = TABS.findIndex((t) => t.id === tab);
    this.track.style.transition = animate ? '' : 'none';
    this.track.style.transform = `translateX(${-i * (100 / TABS.length)}%)`;
    for (const [id, b] of this.tabButtons) {
      b.setAttribute('aria-selected', String(id === tab));
      b.tabIndex = id === tab ? 0 : -1;
    }
    for (const [id, p] of this.pages) {
      if (id === 'events') continue;
      p.setAttribute('aria-hidden', String(id !== tab));
      p.inert = id !== tab;
    }
    if (was === 'cards' && tab !== 'cards') this.pages.get('cards')?.querySelector('.cc-first-tip')?.remove();
    if (tab === 'cards' && this.current === 'main') this.maybeFirstOpen('cards', this.pages.get('cards')!);
    if (!animate) requestAnimationFrame(() => { this.track.style.transition = ''; });
  }

  openQuests(streak = false) {
    this.buildEvents();
    const content = this.pages.get('events')!;
    const box = el('div', 'box cc-arena-quest-box');
    const header = el('div', 'cc-arena-quest-head');
    const close = button('Close', 'small', () => { this.closeSheet(); this.questShortcut?.focus(); });
    header.append(el('h2', '', 'Quests'), close);
    box.append(header, content);
    this.openSheet(box, 'Quests');
    close.focus({ preventScroll: true });
    if (streak) content.querySelector('.journal-streak')?.scrollIntoView({ block: 'start' });
  }

  private maybeFirstOpen(tip: OnboardingTip, parent: HTMLElement, anchor?: Element) {
    if (this.p.onboardingTips.includes(tip)) return;
    const node = firstOpenTip(tip);
    if (anchor) anchor.before(node);
    else parent.prepend(node);
    if (seeOnboardingTip(tip)) this.save();
  }

  private swipe(box: HTMLElement) {
    let sx = 0, sy = 0, id = -1, dragging = false, swallowUntil = 0;
    // a swipe that ends over a button must not press it (the browser still sends a click after a drag)
    box.addEventListener('click', (e) => { if (performance.now() < swallowUntil) { e.stopPropagation(); e.preventDefault(); } }, true);
    const w = () => box.clientWidth || 1;
    const idx = () => TABS.findIndex((t) => t.id === this.tab);
    box.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest('input')) return; sx = e.clientX; sy = e.clientY; id = e.pointerId; dragging = false; });
    box.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!dragging && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) dragging = true;
      if (dragging) {
        this.track.style.transition = 'none';
        const page=100/TABS.length;
        const pct = (-idx() * page) + (dx / w()) * page;
        this.track.style.transform = `translateX(${Math.max(-(TABS.length-1)*page, Math.min(0, pct))}%)`;
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      this.track.style.transition = '';
      if (!dragging) return;
      dragging = false;
      swallowUntil = performance.now() + 400;
      const dx = e.clientX - sx;
      const next = Math.max(0, Math.min(TABS.length - 1, idx() + (dx < -w() * 0.18 ? 1 : dx > w() * 0.18 ? -1 : 0)));
      if (next !== idx()) this.cb.tab();
      this.go(TABS[next].id);
    };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
  }

  // ------------------------------------------------------------ top bar

  private buildTopbar() {
    const p = this.p;
    const coins = p.coins.toLocaleString('en-GB'), gems = p.gems.toLocaleString('en-GB');
    const row = el('div', 'cc-aw-player');
    const tag = p.account?.tag ? `#${p.account.tag}` : '';
    const profile = el('button', 'cc-aw-profile', `<span class="cc-aw-badge" aria-hidden="true">${kitIcon('level')}<b>${p.level}</b></span><span><small>Player · Lv ${p.level}</small><strong><span class="cc-aw-player-name">${escHtml(p.name)}</span>${tag ? `<span class="cc-aw-player-tag">${escHtml(tag)}</span>` : ''}</strong></span>`);
    profile.type = 'button'; profile.setAttribute('aria-label', 'My profile');
    profile.title = `${p.name}${tag}`;
    profile.addEventListener('click', () => { this.cb.click(); openProfile(this, 'me'); });
    const wallet = el('div', 'cc-aw-wallet');
    const currency = (name: string, value: string, art: string, cls: string) => {
      const item = el('div', 'cc-aw-currency', `<img src="${art}" alt=""><b class="${cls}">${value}</b>`);
      item.setAttribute('aria-label', name);
      item.title = name;
      return item;
    };
    wallet.append(currency('Coins', coins, COIN, 'cc-coins'), currency('Gems', gems, GEM, 'cc-gems'));
    const iconButton = (icon: string, label: string, open: () => void) => {
      const b = el('button', 'cc-aw-icon', kitIcon(icon));
      b.type = 'button'; b.setAttribute('aria-label', label); b.title = label;
      b.addEventListener('click', () => { this.cb.click(); open(); });
      return b;
    };
    this.questShortcut = iconButton('quests', 'Quests', () => this.openQuests());
    row.append(profile, wallet, this.questShortcut, iconButton('gear', 'Settings', () => this.openSettings()));
    this.topbar.replaceChildren(row);
  }

  private buildBattle() {
    const p = this.p;
    const page = this.pages.get('battle')!;
    const ai = arenaIndex(p.trophies);
    const arena = ARENAS[ai];
    this.menu.dataset.arena = arena.id;
    const stage = el('section', 'cc-aw-stage');
    stage.setAttribute('aria-label', 'Current arena');
    const title = el('div', 'cc-aw-arena');
    const arenaHeading = el('h1');
    const arenaEntry = el('button', 'cc-aw-arena-entry');
    arenaEntry.type = 'button';
    arenaEntry.dataset.roadEntry = 'arena';
    arenaEntry.setAttribute('aria-haspopup', 'dialog');
    arenaEntry.setAttribute('aria-description', 'Opens Trophy Road');
    const arenaName = el('span');
    arenaName.textContent = arena.name;
    const arenaHint = el('span', 'cc-aw-arena-hint', 'View Trophy Road ›');
    arenaHint.setAttribute('aria-hidden', 'true');
    arenaEntry.append(arenaName, arenaHint);
    arenaEntry.addEventListener('click', () => { this.cb.click(); this.openRoad(arenaEntry); });
    arenaHeading.appendChild(arenaEntry);
    title.append(el('span', 'cc-aw-arena-number', `Arena ${String(ai + 1).padStart(2, '0')}`), arenaHeading);
    const road = el('button', 'cc-road cc-aw-shortcut', `${kitIcon('trophy')}<span>Trophy Road</span>`);
    road.type = 'button';
    road.setAttribute('aria-label', `Trophy road: ${p.trophies} trophies`);
    road.dataset.roadEntry = 'shortcut';
    road.setAttribute('aria-haspopup', 'dialog');
    road.addEventListener('click', () => { this.cb.click(); this.openRoad(road); });
    setBadge(road, claimables(p, nowServer()).road);
    const modes = el('button', 'cc-aw-shortcut', `${kitIcon('modes')}<span>Modes</span>`);
    modes.type = 'button'; modes.setAttribute('aria-label', 'Game modes');
    modes.addEventListener('click', () => { this.cb.click(); this.openModes(); });
    const shortcuts = el('div', 'cc-aw-shortcuts'); shortcuts.append(modes, road);
    stage.append(title, shortcuts);
    const battle = button(`${kitIcon('battle')}<span><b>Battle</b><small>vs Bot</small></span>`, 'sun cc-battlebtn cc-aw-play', () => { this.cb.click(); this.cb.start(); });
    battle.setAttribute('aria-label', 'Battle vs Bot');
    const chests = el('section', 'cc-aw-chest-section');
    chests.setAttribute('aria-label', 'Chest slots');
    this.chestHead = el('div', 'cc-sechead', '<h2>Chests</h2><span></span>');
    this.chestRow = el('div', 'cc-chests');
    chests.append(this.chestHead, this.chestRow);
    this.drawChests(nowServer());
    page.replaceChildren(stage, battle);
    if (p.tutorial === 'battle') page.append(guidedBattleButton(() => { this.cb.click(); this.cb.startPractice(); }));
    page.append(chests);
  }

  private drawChests(now: number) {
    const row = this.chestRow!;
    const p = this.p;
    // Rebuild the buttons only when a chest itself changes (new chest, locked -> unlocking -> ready,
    // tutorial). A ticking countdown is updated in place: a tap must never land on a button that is
    // being replaced (it used to be, the second an unlock started: "3h 00m" -> "2h 59m").
    const key = JSON.stringify(p.chests.map((c) => c && [c.kind, c.arena, chestState(c, now), p.tutorial]));
    if (row.dataset.key === key) {
      p.chests.forEach((c, i) => {
        if (!c || chestState(c, now) !== 'unlocking') return;
        const slot = row.children[i] as HTMLElement | undefined;
        const left = fmtTime(c.unlockEnd! - now);
        const b = slot?.querySelector('b');
        if (b && b.textContent !== left) {
          b.textContent = left;
          slot!.setAttribute('aria-label', `${CHESTS[c.kind].name}: unlocking, ${left} left`);
        }
      });
      return;
    }
    row.dataset.key = key;
    row.innerHTML = '';
    const occ = this.chestHead?.querySelector('span');
    if (occ) occ.textContent = `${p.chests.filter(Boolean).length} / ${p.chests.length} OCCUPIED`;
    p.chests.forEach((c, i) => {
      const slot = el('button', `cc-chestslot${c ? ` ${c.kind} ${chestState(c, now)}` : ' empty'}`);
      slot.type = 'button';
      if (!c) {
        slot.innerHTML = `<span class="nm">Slot ${String(i + 1).padStart(2, '0')}</span><span class="em">${kitIcon('empty')}</span><b>Empty</b>`;
        slot.disabled = true;
        slot.setAttribute('aria-label', 'Empty chest slot');
      } else {
        const st = chestState(c, now);
        const label = st === 'ready' ? '<b class="open">OPEN</b>' : st === 'unlocking' ? `<b>${fmtTime(c.unlockEnd! - now)}</b>` : `<b>Unlock</b><small>${chestTimeText(c.kind)}</small>`;
        slot.innerHTML = `<span class="nm">${CHESTS[c.kind].name.replace(' Chest', '')}</span>${chestSvg(c.kind)}${label}`;
        slot.setAttribute('aria-label', `${CHESTS[c.kind].name}: ${st === 'ready' ? 'ready to open' : st === 'unlocking' ? `unlocking, ${fmtTime(c.unlockEnd! - now)} left` : 'locked'}`);
        slot.addEventListener('click', () => { this.cb.click(); this.chestTap(i); });
        if (p.tutorial === 'chest' && st === 'ready') { slot.classList.add('cc-tut'); slot.appendChild(el('div', 'cc-tutbubble up', 'Your first chest - tap to open!')); }
      }
      row.appendChild(slot);
    });
  }

  /** chest slot tapped: open if ready, else a sheet with unlock / open-with-gems */
  private chestTap(i: number) {
    const p = this.p;
    const c = p.chests[i];
    if (!c) return;
    const now = nowServer();
    const st = chestState(c, now);
    if (st === 'ready') { this.openChestNow(i, false); return; }
    const def = CHESTS[c.kind];
    const box = el('div', 'box cc-chestsheet');
    const step = rewardArena(c.arena), cards = Math.round(def.cards + def.cardsPerArena * step);
    box.innerHTML = `<div class="pic">${chestSvg(c.kind)}</div><h2>${def.name}</h2><div class="cc-subline">Arena ${c.arena + 1} · about ${cards} cards · ${Math.round(def.coins[0] * (1 + step * 0.6))}-${Math.round(def.coins[1] * (1 + step * 0.6))} coins</div>`;
    const row = el('div', 'cc-row cc-chest-actions');
    const gems = gemsToOpen(c, now);
    const unlocking = p.chests.some((o) => o && o !== c && o.unlockEnd !== null && now < o.unlockEnd);
    if (st === 'locked') {
      const u = button(unlocking ? 'Another chest is unlocking' : `Start unlock · ${chestTimeText(c.kind)}`, 'green', () => {
        if (startUnlock(p, i, nowServer())) return;
        this.save(); this.closeSheet(); this.refreshAll();
      });
      u.disabled = unlocking;
      row.appendChild(u);
    } else box.insertAdjacentHTML('beforeend', `<div class="cc-subline">Unlocking: <b>${fmtTime(c.unlockEnd! - now)}</b> left</div>`);
    const g = button(`<span class="cc-chest-fast-label">Open now <span>${gems} ${ICON.gem}</span></span>`, st === 'unlocking' || unlocking ? 'green' : 'small cc-chest-secondary', () => { this.closeSheet(); this.openChestNow(i, true); });
    g.disabled = p.gems < gems;
    g.setAttribute('aria-label', `Open now for ${gems} gems`);
    row.appendChild(g);
    box.appendChild(row);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const dismiss = () => { this.closeSheet(); previous?.focus({ preventScroll: true }); };
    const close = el('div', 'cc-row cc-chest-dismiss');
    const closed = button('Close', 'small', dismiss);
    close.appendChild(closed);
    box.appendChild(close);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); dismiss(); } });
    this.openSheet(box, `${def.name} details`);
    closed.focus({ preventScroll: true });
  }

  private openChestNow(i: number, useGems: boolean) {
    const p = this.p;
    const kind = p.chests[i]?.kind;
    const r = openChest(p, i, nowServer(), useGems);
    if (!r.ok || !kind) { this.snd('deny'); toast(this.overlayParent, r.ok ? '' : r.reason); return; }
    this.save();
    openChestSequence(this.overlayParent, kind, r.reward, (n) => this.snd(n), () => {
      this.refreshAll();
      const looks = (r.unlockedCosmetics ?? []).map((id) => COSMETICS.find((c) => c.id === id)?.name).filter(Boolean).join(', ');
      if (looks) toast(this.overlayParent, `New cosmetic: ${looks}. Equip it in Settings.`, 'good');
    });
  }

  /** the trophy road: full screen, scrolled to where you are */
  openRoad(opener?: HTMLButtonElement) {
    const r = this.road;
    const previous = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const entry = previous?.dataset.roadEntry;
    const dismiss = () => {
      this.cb.click();
      r.hidden = true;
      this.refreshAll();
      const battle = this.pages.get('battle');
      const replacement = entry === 'arena' ? '.cc-aw-arena-entry' : '.cc-road';
      (previous?.isConnected ? previous : battle?.querySelector<HTMLButtonElement>(replacement))?.focus({ preventScroll: true });
    };
    r.innerHTML = '';
    r.setAttribute('role', 'dialog');
    r.setAttribute('aria-label', 'Trophy road');
    const close = el('button', 'cc-modes-close', ICON.chevDown);
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', dismiss);
    r.onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); dismiss(); } };
    const body = el('div', 'cc-roadbody');
    const head = el('div', 'cc-roadhead');
    head.append(close, el('h2', 'cc-modes-title', 'Trophy Road'));
    const nextM = TROPHY_ROAD.filter(m=>m.trophies>(m.verified?(this.p.account?.vtrophies??0):this.p.bestTrophies) && !this.p.road.claimed.includes(TROPHY_ROAD.indexOf(m)))
      .sort((a,b)=>a.trophies-b.trophies)[0];
    const needed=nextM?nextM.trophies-(nextM.verified?(this.p.account?.vtrophies??0):this.p.bestTrophies):0;
    const sum = el('div', 'cc-roadsum', `<span class="medal"><img src="${kitUrl('img/trophy.webp')}" alt=""></span><span class="you"><small>YOUR TROPHIES</small><b>${this.p.trophies.toLocaleString('en-GB')}</b></span>${nextM ? `<span class="nx"><small>NEXT MILESTONE</small><b>${nextM.trophies.toLocaleString('en-GB')} trophies</b><span>${needed.toLocaleString('en-GB')}${nextM.verified?' verified':''} to go</span></span>` : ''}`);
    r.append(head, sum, el('div', 'cc-roadmile', '<span>Rewards and arenas</span><span>↑ Higher trophies</span>'), body);
    const draw = () => buildRoad(body, this.p, async (index, node) => {
      const milestone=TROPHY_ROAD[index];
      if(!milestone)return;
      if(milestone.verified){
        const button=node.querySelector<HTMLButtonElement>('button');
        if(button){button.disabled=true;button.textContent='Checking…';}
        const result=await progressSync.confirmRoadReward(index);
        if(result!=='confirmed'){
          if(result==='locked' && !r.hidden)toast(this.overlayParent,'The relay could not verify that reward yet.','bad');
          if(result==='waiting' && !r.hidden)toast(this.overlayParent,'Waiting for the relay to confirm.','good');
          if(!r.hidden)draw();
          return;
        }
      }else if(!progressSync.act({t:'road',i:index}).ok){
        return;
      }
      const reward=milestone.reward;
      this.save();
      node.classList.add('claiming');
      this.snd(reward.type === 'cosmetic' || reward.type === 'chest' ? 'win' : 'pick');
      setTimeout(() => {
        if(r.hidden)return;
        if (reward.type === 'chest') {
          toast(this.overlayParent, `${CHESTS[reward.chest].name} opened: rewards added!`, 'good');
        } else if (reward.type === 'cosmetic') toast(this.overlayParent, `New cosmetic: ${COSMETICS.find((x) => x.id === reward.id)!.name}! Pick it in Settings.`, 'good');
        else if (reward.type === 'coins') toast(this.overlayParent, `+${reward.amount} coins`, 'good');
        else if (reward.type === 'gems') toast(this.overlayParent, `+${reward.amount} gems`, 'good');
        this.buildTopbar();
        draw();
        if (reward.type === 'arena') openArenaUnlockArt(this.overlayParent, reward.arena, ARENAS[reward.arena].name, close);
      }, 420);
    }, progressSync.enabled ? (this.p.account?.vtrophies ?? 0) : undefined);
    draw();
    r.hidden = false;
    close.focus({ preventScroll: true });
    this.maybeFirstOpen('road', r, body);
    // scroll so the player's position is in view
    requestAnimationFrame(() => {
      const nodes = [...body.querySelectorAll<HTMLElement>('.node.reached')];
      const target = nodes[0] ?? body.querySelector<HTMLElement>('.cc-roadlist > :last-child');
      if (target) body.scrollTop = Math.max(0, target.offsetTop - body.clientHeight * 0.45);
    });
  }

  // ------------------------------------------------------------ Cards tab

  /** Deck/collection card: rarity frame, level band, copies progress (green + arrow when upgradable). */
  /** A deck / collection tile (Astra's deck target): her hero render in the rarity tile frame,
   *  live cost gem, name bar and a level + copies strip. Tap: card info. */
  private deckCard(id: CardId, inDeck: boolean): HTMLDivElement {
    const p = this.p;
    const def = CARDS[id];
    const owned = !!p.cards[id];
    const pr = cardProgress(p, id);
    const ready = owned && (pr.canUpgrade || (!pr.max && pr.count >= pr.need));
    const wrap = el('div', `cc-dcard r-${def.rarity}${owned ? '' : ' unfound'}${pr.canUpgrade ? ' can-up' : ''}`);
    const c = el('button', `cc-card tile r-${def.rarity}`) as HTMLButtonElement;
    c.type = 'button';
    c.dataset.card = id;
    c.setAttribute('aria-label', `${def.name}, costs ${def.cost} elixir`);
    const fill = !owned ? 0 : pr.max ? 100 : Math.min(100, (pr.count / Math.max(1, pr.need)) * 100);
    const where = ARENAS.find((a) => a.cards.includes(id));
    const strip = owned
      ? `<span class="lv${ready ? ' full' : ''}"><i style="width:${fill}%"></i><small>${pr.max ? 'MAX' : `LV ${pr.level}`}</small><b>${pr.max ? '' : `${pr.count}/${pr.need}`}</b></span>`
      : `<span class="lv locked"><small>${where ? where.name : 'Chaos Chest'}</small></span>`;
    c.innerHTML = `<span class="win"><img src="${astraHero(id)}" alt="" draggable="false" decoding="async" loading="lazy" fetchpriority="${inDeck ? 'auto' : 'low'}"></span><span class="cost">${def.cost}</span><span class="nm">${def.name}</span>${strip}`;
    wrap.appendChild(c);
    if (inDeck && this.swapCard) c.classList.add('wiggle');
    return wrap;
  }

  private buildCards() {
    const p = this.p;
    const page = this.pages.get('cards')!;
    const scroll = page.scrollTop;
    const firstTip = page.querySelector('.cc-first-tip');
    page.replaceChildren(...(firstTip ? [firstTip] : []));
    const deckPanel = el('section', 'cc-cpanel', `<div class="cc-chead">${kitIcon('deck')}<h3>Battle Deck</h3><span>${p.deck.length} / 8 CARDS</span></div>`);
    const avg = (p.deck.reduce((a, c) => a + CARDS[c].cost, 0) / 8).toFixed(1);
    const swap = this.swapCard;
    if (swap) {
      const tip = el('div', 'cc-tip cc-deck-edit-tip', `<div id="cc-deck-edit-hint" role="status"><small>EDIT BATTLE DECK</small><b>Choose a slot for ${CARDS[swap].name}</b></div>`);
      tip.appendChild(button('Cancel', 'small', () => {
        this.swapCard = null;
        this.buildCards();
        page.querySelector<HTMLElement>(`.cc-collection [data-card="${swap}"]`)?.focus();
      }));
      deckPanel.append(tip);
    }
    if (p.tutorial === 'upgrade') page.append(el('div', 'cc-tip tut', '<b>Cards with a green bar can be upgraded. Tap one and press Upgrade!</b>'));
    const deckGrid = el('div', 'cc-grid4 cc-deck');
    p.deck.forEach((id, slot) => {
      const w = this.deckCard(id, true);
      const target = w.querySelector<HTMLButtonElement>('.cc-card')!;
      if (swap) {
        target.setAttribute('aria-label', `Replace ${CARDS[id].name}, deck slot ${slot + 1}`);
        target.setAttribute('aria-describedby', 'cc-deck-edit-hint');
      }
      target.addEventListener('click', () => {
        this.cb.click();
        if (this.swapCard) {
          const err = setDeckCard(p, slot, this.swapCard);
          this.swapCard = null;
          if (err) { this.snd('deny'); toast(this.overlayParent, err); } else this.save();
          this.buildCards();
          page.querySelectorAll<HTMLButtonElement>('.cc-deck [data-card]')[slot]?.focus({ preventScroll: true });
        } else this.cardInfo(id, true);
      });
      deckGrid.appendChild(w);
    });
    const deckFoot = el('div', 'cc-deck-foot');
    deckFoot.append(el('div', 'cc-avg', `${ICON.drop}<span>Average elixir</span><b>${avg}</b>`));
    if (!swap) deckFoot.append(button('Browse collection', 'small cc-collection-jump', () => {
      const heading = page.querySelector<HTMLElement>('.cc-collection-panel h3');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
    }));
    if(!swap&&this.hasEvolutions&&p.tutorial==='done'&&this.cb.evolutions){
      const evo=button('Evolutions','small aw-quiet',()=>this.cb.evolutions?.(evo));
      deckFoot.append(evo);
    }
    deckPanel.append(deckGrid, deckFoot);
    page.append(deckPanel);
    const nFound = CARD_IDS.filter((c) => p.cards[c]).length;
    const collPanel = el('section', 'cc-cpanel cc-collection-panel', `<div class="cc-chead">${kitIcon('deck')}<h3 tabindex="-1">Collection</h3><span>${nFound} / ${CARD_IDS.length} FOUND</span></div><p class="cc-csub">Open a card for its stats, upgrades or deck options.</p>`);
    const collGrid = el('div', 'cc-grid4 cc-collection');
    const found = CARD_IDS.filter((c) => p.cards[c] && !p.deck.includes(c));
    const missing = CARD_IDS.filter((c) => !p.cards[c]);
    for (const id of [...found, ...missing]) {
      const w = this.deckCard(id, false);
      const c = w.querySelector('.cc-card')!;
      if (id === this.swapCard) c.classList.add('selected');
      c.addEventListener('click', () => { this.cb.click(); this.cardInfo(id, false); });
      collGrid.appendChild(w);
    }
    collPanel.append(collGrid);
    page.append(collPanel);
    page.scrollTop = scroll;
  }

  private cardInfo(id: CardId, inDeck: boolean) { openCardInfo(this.infoHost(), id, { inDeck }); }

  /** Tap a card anywhere (shop, chest rewards...) to see its info page. */
  showCardInfo(id: CardId) { openCardInfo({ ...this.infoHost(), use: undefined }, id); this.sheet.classList.add('ontop'); }

  private infoHost(): CardInfoHost {
    return {
      p: this.p,
      overlayParent: this.overlayParent,
      snd: (n) => this.snd(n),
      save: () => this.save(),
      openSheet: (box, label) => this.openSheet(box, label),
      closeSheet: () => this.closeSheet(),
      refreshAll: () => this.refreshAll(),
      toast: (msg, kind) => toast(this.overlayParent, msg, kind),
      spin: this.cb.spin,
      mastery: this.cb.mastery,
      use: (id) => {
        this.swapCard = id;
        this.closeSheet();
        this.buildCards();
        this.pages.get('cards')?.querySelector<HTMLButtonElement>('.cc-deck [data-card]')?.focus({ preventScroll: false });
      },
    };
  }

  // ------------------------------------------------------------ Shop

  private buildShop() {
    const p = this.p;
    const page = this.pages.get('shop')!;
    const scroll = page.scrollTop;
    page.innerHTML = '';
    const now = nowServer(), tz = new Date().getTimezoneOffset();
    const items = shopItems(p, now, tz);
    const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
    page.insertAdjacentHTML('beforeend', shopHead('Daily Deals', `New deals in <b class="cc-shopreset">${fmtTime(midnight.getTime() - now)}</b>`));
    const deals = el('div', `cc-deals${items.filter((i) => i.kind === 'card').length === 2 ? ' cc-deals-pair' : ''}`);
    for (const it of items.filter((i) => i.kind === 'gift' || i.kind === 'card')) {
      const bought = isBought(p, it, now, tz);
      if (it.kind === 'gift') {
        const coins = 'coins' in it.reward;
        const reward = coins ? `<div class="pic"><img src="${kitUrl('icons/coin-pile.svg')}" alt=""></div><div class="what">+${(it.reward as { coins: number }).coins} coins</div>`
          : `<div class="pic">${chestSvg((it.reward as { chest: ChestKind }).chest)}</div><div class="what">${CHESTS[(it.reward as { chest: ChestKind }).chest].name}</div>`;
        const d = el('button', `cc-deal cc-shop-gift free${bought ? ' sold' : ''}`, `<div class="t">Free Gift<small>DAILY</small></div>${reward}<div class="price free">${bought ? 'Claimed' : 'FREE!'}</div>`);
        d.setAttribute('aria-label', bought ? 'Free gift (claimed)' : 'Claim free gift');
        if (bought) d.setAttribute('aria-disabled', 'true');
        d.addEventListener('click', () => { if (!bought) this.purchase(it.id, d); });
        deals.appendChild(d);
      } else if (it.kind === 'card') {
        const def = CARDS[it.card];
        const pr = cardProgress(p, it.card);
        const fill = pr.max ? 100 : Math.min(100, ((pr.count + it.count) / Math.max(1, pr.need)) * 100);
        const d = el('button', `cc-deal r-${def.rarity}${bought ? ' sold' : ''}`, `<div class="t">${def.name}<small class="${def.rarity}">${RARITY[def.rarity].name.toUpperCase()}</small></div>
          <div class="pic card"><img src="${astraHero(it.card)}" alt="" loading="lazy"><b>x${it.count}</b></div>
          <div class="cc-prog${pr.count + it.count >= pr.need ? ' full' : ''}"><div class="bar"><i style="width:${fill}%"></i><b>${pr.count}/${pr.need}</b></div></div>
          ${bought ? '<div class="price sold">Sold</div>' : priceHtml(it.price.coins, 'coin')}`);
        d.setAttribute('aria-label', bought ? `${def.name} (sold)` : `Buy ${it.count} ${def.name} for ${it.price.coins} coins`);
        d.addEventListener('click', () => { if (!bought) this.confirmBuy(it.id, `${it.count} × ${def.name}`, it.price.coins, 'coin', d); });
        if (bought) d.setAttribute('aria-disabled', 'true');
        // Keep info and purchase as real sibling controls: one never activates the other.
        const slot = el('div', 'cc-shop-deal-slot');
        const info = el('button', 'cc-shop-card-info ci-i', 'Card info') as HTMLButtonElement;
        info.type = 'button';
        infoOnTap(info, it.card);
        slot.append(d, info);
        deals.appendChild(slot);
      }
    }
    page.appendChild(deals);
    // weekly special offer
    const off = items.find((i) => i.kind === 'offer');
    if (off && off.kind === 'offer') {
      const bought = isBought(p, off, now, tz);
      page.insertAdjacentHTML('beforeend', shopHead('Special Offer', `Ends in <b>${fmtTime(msToWeekEnd(now, tz))}</b>`));
      const o = el('div', 'cc-offerpanel');
      o.innerHTML = `<div class="art"><img class="coins" src="${kitUrl('icons/coin-pile.svg')}" alt="">${chestSvg(off.chest)}<span class="cap">${off.coins.toLocaleString('en-GB')} coins</span></div><div class="side"><div class="oname">${off.name}</div><div class="plus">+ ${CHESTS[off.chest].name}</div></div>`;
      const bb = button(bought ? 'Bought!' : `<img src="${GEM}" alt="">Buy · ${off.price.gems}`, 'sun', () => this.confirmBuy(off.id, off.name, off.price.gems, 'gem', bb));
      bb.disabled = bought;
      bb.setAttribute('aria-label', bought ? `${off.name} (bought)` : `Buy ${off.name} for ${off.price.gems} gems`);
      o.querySelector('.side')!.appendChild(bb);
      page.appendChild(o);
    }
    // chests and coins for gems
    page.insertAdjacentHTML('beforeend', shopHead('Chests', ''));
    const ch = el('div', 'cc-shoprow');
    for (const it of items) if (it.kind === 'chest') {
      const b = el('button', `cc-shopitem ${it.chest}`, `<div class="n">${CHESTS[it.chest].name}</div>${chestSvg(it.chest)}${priceHtml(it.price.gems, 'gem')}`);
      b.setAttribute('aria-label', `Buy ${CHESTS[it.chest].name} for ${it.price.gems} gems`);
      b.addEventListener('click', () => this.confirmBuy(it.id, CHESTS[it.chest].name, it.price.gems, 'gem', b));
      ch.appendChild(b);
    }
    page.appendChild(ch);
    page.insertAdjacentHTML('beforeend', shopHead('Coins', ''));
    const co = el('div', 'cc-shoprow');
    items.filter((i) => i.kind === 'coins').forEach((it, k) => {
      if (it.kind !== 'coins') return;
      const coin = `<img src="${COIN}" alt="">`;
      const b = el('button', `cc-shopitem coins c${k}`, `<div class="n">${it.coins.toLocaleString('en-GB')} coins</div><div class="pile p${k}">${coin}${k > 0 ? coin : ''}${k > 1 ? coin : ''}</div>${priceHtml(it.price.gems, 'gem')}`);
      b.setAttribute('aria-label', `Buy ${it.coins} coins for ${it.price.gems} gems`);
      b.addEventListener('click', () => this.confirmBuy(it.id, `${it.coins.toLocaleString('en-GB')} coins`, it.price.gems, 'gem', b));
      co.appendChild(b);
    });
    page.appendChild(co);
    page.appendChild(el('div', 'cc-foot cc-infonote', `${medal('gem')}<span>Coins and gems are earned by playing.<br>There is no real money in Chaos Clash.</span>`));
    page.scrollTop = scroll;
  }

  /** Astra's buy dialog: medal + "Buy X?" band, the currency medallion, live price, Cancel / Buy! */
  private confirmBuy(id: string, what: string, n: number, cur: 'coin' | 'gem', from: HTMLElement) {
    const box = el('div', 'box cc-buy');
    box.innerHTML = `<h2>Buy ${what}?</h2><div class="cc-bigmedal">${medal(cur)}</div><div class="cc-price">Price: ${n.toLocaleString('en-GB')} ${cur === 'coin' ? 'coins' : 'gems'}</div><div class="cc-subline">Uses in-game currency only.</div>`;
    const row = el('div', 'cc-row');
    row.append(button('Cancel', 'blue', () => this.closeSheet()), button('Buy!', 'sun', () => { this.closeSheet(); this.purchase(id, from); }));
    box.appendChild(row);
    this.openSheet(box, `Buy ${what}`);
  }

  /** Astra's buy-error dialog ("Not enough gems"): warn medal, the reason, Close */
  private buyError(reason: string) {
    const cur = /gems/i.test(reason) ? 'gem' : /coins/i.test(reason) ? 'coin' : null;
    const box = el('div', 'box cc-buy');
    box.innerHTML = `<h2>${reason.replace(/\.$/, '')}</h2>${cur ? `<div class="cc-bigmedal">${medal(cur)}</div>` : ''}<div class="cc-subline">${cur ? `You need more ${cur === 'gem' ? 'gems' : 'coins'} for this. Your balance hasn't changed.` : "Your balance hasn't changed."}</div>`;
    const row = el('div', 'cc-row');
    row.append(button('Close', 'sun', () => this.closeSheet()));
    box.appendChild(row);
    this.openSheet(box, 'Shop: not bought');
  }

  private purchase(id: string, from: HTMLElement) {
    const r = buy(this.p, id, nowServer(), new Date().getTimezoneOffset());
    if (!r.ok) { this.snd('deny'); this.buyError(r.reason); return; }
    this.save();
    this.snd('pick');
    from.classList.add('bought-pop');
    const after = () => { this.refreshAll(); this.buildShop(); };
    if (r.coins) flyCurrency(this.overlayParent, from, 'coin', Math.min(12, 4 + Math.round(r.coins / 800)));
    if (r.chest) setTimeout(() => openChestSequence(this.overlayParent, r.chest!.kind, r.chest!.reward, (n) => this.snd(n), after), r.coins ? 700 : 150);
    else if (r.cards) setTimeout(() => openChestSequence(this.overlayParent, null, { coins: 0, gems: 0, cards: [{ card: r.cards!.card, count: r.cards!.count, rarity: CARDS[r.cards!.card].rarity, isNew: false }] }, (n) => this.snd(n), after, 'Daily Deal'), 150);
    else setTimeout(after, 900);
  }

  // ------------------------------------------------------------ Friends (social)

  private buildFriends() {
    const p = this.pages.get('friends')!;
    p.innerHTML = '';
    p.classList.add('aw-social');
    p.append(el('header', 'aw-page-title', '<span>PLAY TOGETHER</span><h2>Social</h2><p>Friends, invites and leaderboards.</p>'));
    const live = this.cb.online?.available() ?? false;
    const invite = el('section', 'aw-invite-hero');
    invite.innerHTML = `<div class="aw-invite-copy"><span aria-hidden="true">${ICON.swords}</span><div><h3>Play with a friend</h3><p>${live ? 'Private battles and invite links' : 'Online connection needed to start a room'}</p></div></div>`;
    const duel = button('Invite a friend', 'green aw-primary', () => { this.cb.click(); this.openDuel(); });
    invite.appendChild(duel);
    const two = button('2v2 Team Battle', 'small aw-quiet', () => { this.cb.click(); if (live) this.cb.online?.create2v2?.(); });
    two.disabled = !live;
    invite.appendChild(two);
    p.appendChild(invite);
    p.appendChild(buildFriendsPanel(this, this.social, (f, mode) => this.inviteFriend?.(f, mode)));
    p.appendChild(buildLeaderboardPanel(this, this.top));
  }

  private buildEvents() {
    const page = this.pages.get('events')!;
    const scroll = page.scrollTop;
    page.classList.add('aw-quests');
    buildQuests(page, this.p, nowServer(), () => undefined,
      (id) => {
        const g = claimAchievement(this.p, id);
        if (g !== null) {
          this.save(); this.snd('win');
          const reward = COSMETICS.find((c) => c.achievement === id);
          toast(this.overlayParent, reward ? `New ${reward.kind}: ${reward.name}. Equip it in Settings.` : `+${g} gems`, 'good');
          this.buildTopbar(); this.buildEvents(); this.badges();
        }
      }, true);
    const p = this.p;
    page.prepend(buildQuestJournal(p, nowServer(), async (action, status) => {
      const r = await claimVerifiedJournal(p, action);
      if (p !== this.p) return;
      if ('error' in r) { status.textContent = r.message; return; }
      this.save();
      this.snd('win');
      toast(this.overlayParent, `+${formatJournalReward(r.reward)}`, 'good');
      this.buildEvents(); this.badges();
    }));
    page.scrollTop = scroll;
  }

  // ------------------------------------------------------------ Game modes (slides up)

  private buildModes() {
    const m = this.modes;
    m.innerHTML = '';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-label', 'Game modes');
    const close = el('button', 'cc-modes-close', ICON.chevDown);
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => { this.cb.click(); this.closeModes(); });
    m.append(close, el('div', 'cc-modes-title', 'Game Modes'));
    const list = el('div', 'cc-modes-list');
    // Trophy road vs bot: the bot is matched to your arena (no difficulty to pick)
    const tr = el('div', 'cc-ticket blue');
    tr.innerHTML = `<div class="main"><div class="t">Battle vs Bot</div><div class="d">${ICON.trophy}<b>${this.p.trophies}</b> · win +30, lose -20</div><div class="d">Bots match your arena and get sharper as you climb</div></div><div class="stub">${ICON.trophy}</div>`;
    tr.addEventListener('click', () => { this.cb.click(); this.closeModes(); this.cb.start(); });
    tr.setAttribute('role', 'button');
    tr.setAttribute('aria-label', 'Play Battle vs Bot');
    list.appendChild(tr);
    const live = this.cb.online?.available() ?? false;
    for (const [t, d] of [['1v1 Friends', 'Challenge a friend'], ['2v2 Team Battle', 'Play solo with bots or invite friends'], ['Find a 2v2 match', 'Find an opponent. One bot teammate on each side.']]) {
      const one = t === '1v1 Friends';
      const b = el('div', 'cc-ticket purple soon');
      const tag = live ? '' : ` · ${soon(ONLINE_OFF_TEXT)}`;
      b.innerHTML = `<div class="main"><div class="t">${t}</div><div class="d">${d}${tag}</div></div><div class="stub">${ICON.friends}</div>`;
      b.setAttribute('aria-label', live ? t : `${t} (online not switched on yet)`);
      b.setAttribute('role', 'button');
      b.tabIndex = one || live ? 0 : -1;
      if (!one && !live) b.setAttribute('aria-disabled', 'true');
      const activate = () => {
        if (!one && !live) return;
        this.cb.click(); this.closeModes();
        if (one) this.openDuel();
        else if (t === 'Find a 2v2 match') this.cb.online?.public2v2?.();
        else this.cb.online?.create2v2?.();
      };
      b.addEventListener('click', activate);
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        activate();
      });
      list.appendChild(b);
    }
    m.appendChild(list);
  }

  // ------------------------------------------------------------ 1v1 Friends (online, with a room code)

  openDuel(prefill = '') {
    const d = this.duel;
    const live = this.cb.online?.available() ?? false;
    d.innerHTML = '';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', '1v1 Friends');
    const close = el('button', 'cc-modes-close', ICON.chevDown);
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => { this.cb.click(); d.hidden = true; this.refreshAll(); });
    const body = el('div', 'cc-duelbody');
    d.append(close, el('div', 'cc-modes-title', '1v1 Friends'), body);
    body.innerHTML = `
      ${live ? '<div class="cc-duelsoon"><p>Battle a friend anywhere: make a room and send them the code.</p></div>'
        : `<div class="cc-duelsoon">${soon(ONLINE_OFF_TEXT)}<p>Friend battles are built and ready. They start working once the online server is switched on.</p></div>`}
      <section class="cc-duelcard create" aria-label="Create a room">
        <h3>Create a room</h3>
        <p>Get a code, send it to a friend, and the battle starts when they join.</p>
        <label class="cc-switch"><input type="checkbox" checked aria-label="Equal levels"><span class="knob" aria-hidden="true"></span><span class="txt"><b>Equal levels</b><small>Everyone's cards and towers at level ${EQUAL_LEVEL}</small></span></label>
      </section>
      <section class="cc-duelcard join" aria-label="Join a room">
        <h3>Join a room</h3>
        <p>Type the code your friend sent you.</p>
        <label class="cc-roominput"><span class="sr">Room code</span><input class="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="7" placeholder="ABC-D23" aria-label="Room code"></label>
        <div class="cc-roomhint" aria-live="polite"></div>
      </section>
      <ol class="cc-duelsteps"><li>You both bring your own deck.</li><li>Same rules as Battle vs Bot: 3 minutes, Chaos upgrades, overtime.</li><li>Friend battles don't change trophies.</li></ol>`;
    const equal = body.querySelector<HTMLInputElement>('.cc-switch input')!;
    const create = body.querySelector('.create')!;
    const make = button(live ? 'Create room' : ONLINE_OFF_TEXT, 'small green', () => { if (!live) return; d.hidden = true; this.cb.online!.create(equal.checked); });
    make.disabled = !live;
    make.setAttribute('aria-label', live ? 'Create room' : 'Create room (online not switched on yet)');
    const row1 = el('div', 'cc-duelbtns');
    row1.append(make);
    create.appendChild(row1);
    const join = body.querySelector('.join')!;
    const input = body.querySelector<HTMLInputElement>('input.code')!;
    const hint = body.querySelector('.cc-roomhint')!;
    const go = button(live ? 'Join' : ONLINE_OFF_TEXT, 'small', () => {
      const n = normalizeRoomCode(input.value);
      if (!live || !n) return;
      d.hidden = true;
      this.cb.online!.join(n);
    });
    go.setAttribute('aria-label', live ? 'Join room' : 'Join room (online not switched on yet)');
    const row2 = el('div', 'cc-duelbtns');
    row2.append(go);
    join.appendChild(row2);
    const check = () => {
      const raw = input.value;
      const n = normalizeRoomCode(raw);
      // keep it tidy as they type: upper case, dash after 3
      const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      const shown = clean.length > 3 ? `${clean.slice(0, 3)}-${clean.slice(3)}` : clean;
      if (shown !== raw) input.value = shown;
      hint.className = `cc-roomhint ${n ? 'ok' : clean.length === 6 ? 'bad' : ''}`;
      hint.textContent = n ? (live ? `Code ${formatRoomCode(n)} looks right. Tap Join!` : `Code ${formatRoomCode(n)} looks right. Joining works once online is switched on.`)
        : clean.length === 6 ? 'Codes never use O, 0, I, 1 or L. Check the letters.' : '';
      go.disabled = !live || !n;
    };
    input.addEventListener('input', check);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    if (prefill) input.value = prefill;
    check();
    d.hidden = false;
    this.current = 'main';
  }

  openModes() {
    this.buildModes(); this.modes.hidden = false; this.current = 'main';
    this.maybeFirstOpen('modes', this.modes, this.modes.querySelector('.cc-modes-list') ?? undefined);
  }
  closeModes() { this.modes.hidden = true; }

  // ------------------------------------------------------------ sheets

  /** @internal (settings / results modules) */
  openSheet(box: HTMLElement, label: string) {
    enamelDialog(box, label);
    this.sheet.innerHTML = '';
    this.sheet.setAttribute('role', 'dialog');
    this.sheet.setAttribute('aria-label', label);
    this.sheet.appendChild(box);
    this.sheet.hidden = false;
  }

  closeSheet() { this.sheet.hidden = true; this.sheet.classList.remove('ontop'); }

  /** keep the open sheet above the online screens (2v2 lobby invites) */
  sheetOnTop(on: boolean) { this.sheet.classList.toggle('ontop', on); }

  openSettings() { openSettingsSheet(this); }

  showResults(result: MatchResult, sim: Simulation, me: Team, names: [string, string], rw: BattleRewards, onAgain: () => void, onMenu: () => void) {
    showResultsScreen(this, result, sim, me, names, rw, onAgain, onMenu);
  }
}

/** Dialog medallion + eyebrow per sheet (Astra's dialogs: a gold medal over the blue title band) */
const DIALOGS: [RegExp, string, string][] = [
  [/^Buy /, 'coin', 'SHOP'],
  [/^Shop: not bought$/, 'warn', 'SHOP'],
  [/^(Choose your name|Change name)$/, 'pen', 'PLAYER IDENTITY'],
  [/^Profile of /, 'id', 'PLAYER IDENTITY'],
  [/^Daily reward$/, 'gift', 'DAILY'],
  [/ details$/, 'gift', 'CHEST'],
  [/^Top 100$/, 'trophy', 'LEADERBOARD'],
  [/^(Add a friend|Invite to 2v2)$/, 'friends', 'FRIENDS'],
];

/** Give a sheet's first heading Astra's dialog header: medal, small eyebrow and the title on a blue band. */
export function enamelDialog(box: HTMLElement, label: string) {
  const hit = DIALOGS.find(([re]) => re.test(label));
  if (!hit || box.querySelector(':scope > .cc-dhead')) return;
  const h2 = box.querySelector(':scope > h2');
  if (!h2) return;
  box.classList.add('cc-dialog');
  const head = el('div', 'cc-dhead', `${medal(hit[1])}<div class="tt"><small>${hit[2]}</small></div>`);
  h2.replaceWith(head);
  head.querySelector('.tt')!.appendChild(h2);
}
