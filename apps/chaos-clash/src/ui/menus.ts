import { progressSync } from '../online/progressSync';
import { openArenaUnlockArt } from './roadArt';
// Main menu, laid out for clarity (structure inspired by the references,
// art all our own):
//  - top bar: player level, coins and gems in rounded pills
//  - pages: Shop, Cards, Battle, Friends, Events (swipe or tap)
//  - bottom tab bar: big icons, the selected tab raised + labelled with swipe arrows
//  - Battle: player name + trophies, 3D arena diorama, trophy progress bar,
//    big Battle button with a deck shortcut and a Game Modes button
//  - Cards: deck (2 rows of 4) with level + upgrade progress, average elixir, collection
//  - Quests: 3 daily quests + achievements; Shop / Friends / Game Modes: previews
//  Step 2: everything reads the player's Profile (economy rules in @games/chaos-core).
import { openProfile } from './identity';
import { buildFriendsPanel } from './friends';
import { buildLeaderboardPanel } from './leaderboard';
import type { TopList } from '../online/ranked';
import type { Friend, Social } from '../online/social';
import {
  ARENAS, TROPHY_ROAD, arenaIndex, CARD_IDS, CARDS, cardProgress, CHESTS, chestState, claimables, COSMETICS,
  isBought, msToWeekEnd, shopItems, formatRoomCode, normalizeRoomCode,
  gemsToOpen, chestTimeText, loginStatus, LOGIN_CALENDAR, PLAYER_XP, RARITY, setDeckCard,
  type BattleRewards, type CardId, type ChestKind, type MatchResult, type Profile, type Simulation, type Team,
} from '@games/chaos-core';
import { buy, claimAchievement, claimLogin, claimQuest, claimRoad, nowServer, openChest, refreshQuests, startUnlock } from '../progressOps';
import { Diorama } from '../render/diorama';
import { type Settings } from '../settings';
import { astraHero } from './astraArt';
import { buildQuests, buildRoad, chestSvg, flyCurrency, fmtTime, openChestSequence, setBadge, toast } from './economyUi';
import { button, el } from './dom';
import { infoOnTap, openCardInfo, setCardInfoHandler, type CardInfoHost } from './cardInfo';
import { CHEV, ICON } from './icons';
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
  /** online 1v1 with a friend */
  chaosEvents?: EventsActions;
  online?: { available(): boolean; create(equal: boolean): void; join(code: string): void; create2v2?(): void };
}

const TABS = [
  { id: 'shop', label: 'Shop', icon: kitIcon('shop') },
  { id: 'cards', label: 'Cards', icon: kitIcon('deck') },
  { id: 'battle', label: 'Battle', icon: kitIcon('battle') },
  { id: 'friends', label: 'Friends', icon: kitIcon('friends') },
  { id: 'events', label: 'Quests', icon: kitIcon('quests') },
  { id: 'chaos', label: 'Events', icon: kitIcon('chaos-mark') },
] as const;
type TabId = (typeof TABS)[number]['id'];

// small inline glyphs for the social action buttons (same outlined style as the other icons)


const soon = (txt = 'Coming soon') => `<span class="cc-soon">${txt}</span>`;
const ribbon = (txt: string, cls = '') => `<div class="cc-ribbon ${cls}"><span>${txt}</span></div>`;

/** header title + caption per tab (Astra's targets: "CHAOS CLASH · FIELD TERMINAL", "CARDS", "TRADING POST") */
const TAB_TITLES: Record<TabId, [string, string]> = {
  battle: ['CHAOS CLASH', 'FIELD TERMINAL'],
  shop: ['CHAOS CLASH', 'TRADING POST'],
  cards: ['CARDS', 'FIELD TERMINAL'],
  friends: ['FRIENDS', 'FIELD TERMINAL'],
  events: ['QUESTS', 'FIELD TERMINAL'],
  chaos: ['CHAOS EVENTS', 'FIELD TERMINAL'],
};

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
  readonly menu = el('div', 'cc-menu');
  readonly results = el('div', 'cc-results');
  private sheet = el('div', 'cc-sheet');
  private modes = el('div', 'cc-modes');
  private track = el('div', 'cc-track');
  private topbar = el('div', 'cc-mtop');
  private tabButtons = new Map<TabId, HTMLButtonElement>();
  private pages = new Map<TabId, HTMLDivElement>();
  private tab: TabId = 'battle';
  private swapCard: CardId | null = null;
  private diorama = new Diorama();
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
    bar.dataset.eventTabs='6';this.track.dataset.eventTabs='6';
    for (const t of TABS) {
      const page = el('div', `cc-page ${t.id}`);
      page.setAttribute('role', 'tabpanel');
      page.dataset.tab = t.id;
      this.pages.set(t.id, page);
      this.track.appendChild(page);
      const b = el('button', `cc-tab ${t.id}`, `<span class="arr l">${CHEV.left}</span><span class="ico">${t.icon}</span><span class="lb">${t.label}</span><span class="arr r">${CHEV.right}</span>`);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', `${t.label} tab`);
      b.addEventListener('click', () => { this.cb.tab(); this.go(t.id); });
      this.tabButtons.set(t.id, b);
      bar.appendChild(b);
    }
    this.menu.append(this.topbar, pagesBox, bar, this.modes, this.road, this.duel);
    this.swipe(pagesBox);
    this.buildTopbar();
    this.buildBattle();
    this.buildCards();
    this.buildShop();
    this.buildFriends();
    this.buildEvents();
    if(this.cb.chaosEvents) this.chaosEventsPanel=new ChaosEventsPanel(this.pages.get('chaos')!,this.cb.chaosEvents);
    this.buildModes();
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
    if (which === 'main') this.refreshAll();
  }

  /** card pictures finished loading in the background: redraw the pages that show cards */
  refreshArt() {
    this.buildBattle(); this.buildCards(); this.buildShop();
  }

  /** the 3D icons arrived: redraw everything that shows coins, gems, trophies, crowns or chests */
  refreshIcons() {
    this.buildTopbar(); this.buildBattle(); this.buildCards(); this.buildEvents(); this.buildShop(); this.badges();
  }

  /** redraw everything that shows profile data */
  refreshAll() {
    refreshQuests(this.p, nowServer(), new Date().getTimezoneOffset());
    this.buildTopbar(); this.buildBattle(); this.buildCards(); this.buildEvents(); this.buildShop(); this.buildFriends(); this.badges();
    this.social?.start();
    this.maybeLogin();
  }

  /** daily login reward: a 7-day calendar popup, once a day (not during the tutorial) */
  private loginShown = -1;
  private maybeLogin() {
    const now = nowServer(), tz = new Date().getTimezoneOffset();
    const st = loginStatus(this.p, now, tz);
    if (!st.claimable || this.p.tutorial !== 'done' || this.loginShown === st.day || this.current !== 'main') return;
    // automated tests opt in with ?login (the popup would sit over every other test)
    if (navigator.webdriver && !location.search.includes('login')) return;
    this.loginShown = st.day;
    const box = el('div', 'box cc-login');
    box.innerHTML = `<h2>Daily reward</h2><div class="cc-subline">Come back every day: day 7 is a Gold Chest!</div>`;
    const cal = el('div', 'cal');
    LOGIN_CALENDAR.forEach((r, i) => {
      const ic = r.type === 'coins' ? ICON.coin : r.type === 'gems' ? ICON.gem : chestSvg(r.chest);
      const txt = r.type === 'chest' ? CHESTS[r.chest].name.replace(' Chest', '') : String(r.amount);
      cal.appendChild(el('div', `d${i < st.index ? ' got' : i === st.index ? ' today' : ''}`, `<small>Day ${i + 1}</small>${ic}<b>${txt}</b>`));
    });
    box.appendChild(cal);
    const row = el('div', 'cc-row');
    row.appendChild(button('Claim!', 'green', () => {
      const r = claimLogin(this.p, nowServer(), new Date().getTimezoneOffset());
      this.closeSheet();
      if (!r) return;
      this.save();
      this.snd('pick');
      if (r.chest && r.reward.type === 'chest') openChestSequence(this.overlayParent, r.reward.chest, r.chest, (n) => this.snd(n), () => this.refreshAll());
      else { toast(this.overlayParent, r.reward.type === 'coins' ? `+${r.reward.amount} coins` : r.reward.type === 'gems' ? `+${r.reward.amount} gems` : '', 'good'); this.refreshAll(); }
    }));
    box.appendChild(row);
    this.openSheet(box, 'Daily reward');
  }

  /** once a second while the menu is up: chest timers, quest reset, badges */
  tick(now = nowServer()) {
    if (this.current !== 'main') return;
    if (refreshQuests(this.p, now, new Date(now).getTimezoneOffset())) { this.cb.saveProfile(); this.buildEvents(); }
    if (this.chestRow) this.drawChests(now);
    if(this.tab==='chaos')this.chaosEventsPanel?.tick();
    const sr = this.pages.get('shop')!.querySelector('.cc-shopreset') as HTMLElement | null;
    if (sr) this.buildEventsTimer(sr, now);
    const reset = this.pages.get('events')!.querySelector('.cc-reset');
    if (reset) this.buildEventsTimer(reset as HTMLElement, now);
    this.badges(now);
    if (this.sheet.hidden && !this.overlayParent.querySelector('.cc-chestopen')) this.maybeLogin();
  }

  private buildEventsTimer(elm: HTMLElement, now: number) {
    const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
    elm.textContent = fmtTime(midnight.getTime() - now);
  }

  /** red count badges on tabs when something can be claimed / upgraded / opened */
  /** the friends list changed (a request, someone came online, ...) */
  refreshFriends() {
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
    setBadge(this.tabButtons.get('events')!, c.quests + c.achievements);
    const gift = shopItems(this.p, now, new Date(now).getTimezoneOffset()).find((i) => i.kind === 'gift');
    setBadge(this.tabButtons.get('shop')!, gift && !isBought(this.p, gift, now, new Date(now).getTimezoneOffset()) ? 1 : 0);
  }

  /** @internal (settings / results modules) */
  save() { this.cb.saveProfile(); }
  /** @internal (settings / results modules) */
  snd(n: Sfx) { if (this.cb.sound) this.cb.sound(n); else this.cb.click(); }

  /** the battle-tab diorama: shown when the main menu is on the Battle tab with nothing on top */
  get dioramaShown() { return this.current === 'main' && this.tab === 'battle' && this.sheet.hidden && this.modes.hidden && this.road.hidden && this.duel.hidden && !this.overlayParent.querySelector('.cc-chestopen'); }
  get dioramaView() { return this.diorama; }

  /** The menu covers the whole screen (the 3D battle view needn't render). */
  get coversScreen() { return this.current === 'main'; }
  get onBattleTab() { return this.current === 'main' && this.tab === 'battle'; }

  go(tab: TabId, animate = true) {
    const was = this.tab;
    this.tab = tab;
    if (was !== tab || !this.topbar.firstChild) this.buildTopbar();
    this.onTab?.(tab);
    if(tab==='chaos')this.chaosEventsPanel?.refresh();
    const i = TABS.findIndex((t) => t.id === tab);
    this.track.style.transition = animate ? '' : 'none';
    this.track.style.transform = `translateX(${-i * (100/TABS.length)}%)`;
    for (const [id, b] of this.tabButtons) b.setAttribute('aria-selected', String(id === tab));
    for (const [id, p] of this.pages) {
      p.setAttribute('aria-hidden', String(id !== tab));
      if (animate && id === tab) { p.classList.remove('enter'); void p.offsetWidth; p.classList.add('enter'); }
    }
    if (was === 'cards' && tab !== 'cards') this.pages.get('cards')?.querySelector('.cc-first-tip')?.remove();
    if (tab === 'cards' && this.current === 'main') this.maybeFirstOpen('cards', this.pages.get('cards')!);
    if (!animate) requestAnimationFrame(() => { this.track.style.transition = ''; });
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

  /** The header, per tab (Astra's home / cards / shop targets): a title row, then either the
   *  profile plate + stacked wallet + Friends + Settings (Battle, Shop, Friends) or the
   *  compact level / coins / gems plates (Cards, Quests). One copy only: tests and the
   *  coin fly-in find "Coins" / "Gems" / "My profile" / "Settings" here. */
  private buildTopbar() {
    const p = this.p, tab = this.tab;
    const need = PLAYER_XP[p.level - 1] ?? PLAYER_XP[PLAYER_XP.length - 1];
    const maxed = p.level > PLAYER_XP.length;
    const xpPct = maxed ? 100 : Math.min(100, (p.xp / need) * 100);
    const xpTxt = maxed ? 'MAX' : `${p.xp} / ${need}`;
    const full = tab === 'battle' || tab === 'shop';
    const [title, caption] = TAB_TITLES[tab];
    this.topbar.innerHTML = '';
    this.topbar.className = `cc-mtop ${full ? 'full' : 'compact'}`;
    this.topbar.appendChild(el('div', 'cc-brand', `<span class="mark">${kitIcon('chaos-mark')}</span><span class="t1">${title}</span><span class="cap">${caption}</span>`));
    const row = el('div', 'cc-mrow');
    const pill = (cls: string, icon: string, inner: string, label: string) => {
      const e = el('div', `cc-mpill ${cls}`, `<span class="ic">${icon}</span>${inner}`);
      e.setAttribute('aria-label', label);
      return e;
    };
    const coins = pill('coin', `<img src="${COIN}" alt="">`, `<b class="cc-coins">${p.coins.toLocaleString('en-GB')}</b>`, 'Coins');
    const gems = pill('gem', `<img src="${GEM}" alt="">`, `<b class="cc-gems">${p.gems.toLocaleString('en-GB')}</b>`, 'Gems');
    if (full) {
      const prof = el('button', 'cc-profile', `<span class="lvhex">${kitIcon('level')}<b>${p.level}</b></span><span class="who"><span class="nm">${escHtml(p.name)}${p.account?.tag ? `<span class="tag">#${p.account.tag}</span>` : ''}</span><span class="xp"><small>XP ${xpTxt}</small><i><i style="width:${xpPct}%"></i></i></span></span><span class="chev">${kitIcon('chevron')}</span>`);
      prof.type = 'button';
      prof.setAttribute('aria-label', 'My profile');
      prof.addEventListener('click', () => { this.cb.click(); openProfile(this, 'me'); });
      const wallet = el('div', 'cc-wallet');
      wallet.append(coins, gems);
      const fr = el('button', 'cc-iconbtn', kitIcon('friends'));
      fr.type = 'button';
      fr.setAttribute('aria-label', 'Friends');
      fr.addEventListener('click', () => { this.cb.tab(); this.go('friends'); });
      const gear = el('button', 'cc-iconbtn', kitIcon('gear'));
      gear.type = 'button';
      gear.setAttribute('aria-label', 'Settings');
      gear.addEventListener('click', () => { this.cb.click(); this.openSettings(); });
      row.append(prof, wallet, fr, gear);
    } else {
      row.append(
        pill('lvl', kitIcon('level'), `<b class="lvnum">Lvl ${p.level}</b><span class="xp"><i style="width:${xpPct}%"></i></span>`, `Level ${p.level}`),
        coins, gems,
      );
    }
    this.topbar.appendChild(row);
  }

  // ------------------------------------------------------------ Battle tab

  private buildBattle() {
    const p = this.p;
    const page = this.pages.get('battle')!;
    page.innerHTML = '';
    // arena diorama + name + trophy road plaque (tap: the trophy road)
    const ai = arenaIndex(p.trophies);
    const arena = ARENAS[ai], next = ARENAS[ai + 1];
    this.diorama.setArena(arena.id);
    const stage = el('div', 'cc-stage');
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const aperture = el('div', 'cc-aperture');
    aperture.appendChild(this.diorama.slot);
    stage.append(aperture, el('div', 'cc-arena-title', `<span class="pill">ARENA ${pad2(ai + 1)}</span><div class="t">${arena.name}</div>`),
      el('div', 'cc-arena-count', `${pad2(ai + 1)} / ${pad2(ARENAS.length)}`));
    const from = arena.trophies, to = next?.trophies ?? arena.trophies;
    const frac = next ? Math.min(1, (p.trophies - from) / (to - from)) : 1;
    const road = el('button', 'cc-road', `<span class="medal">${kitIcon('trophy')}</span><span class="info"><span class="r1"><b>Trophy Road</b><b>${p.trophies}${next ? ` / ${to}` : ''}</b></span><span class="bar"><i style="width:${frac * 100}%"></i></span><span class="next">${next ? `${kitIcon('lock')} Next: ${next.name}` : 'Top arena!'}</span></span><span class="chev">${kitIcon('chevron')}</span>`);
    road.type = 'button';
    road.setAttribute('aria-label', `Trophy road: ${p.trophies} trophies${next ? `, ${to} unlocks ${next.name}` : ''}`);
    road.addEventListener('click', () => { this.cb.click(); this.openRoad(); });
    const c = claimables(p, nowServer());
    setBadge(road, c.road);
    // battle row: deck shortcut, Battle, game modes
    const row = el('div', 'cc-battlerow');
    const deckBtn = el('button', 'cc-deckbtn');
    deckBtn.type = 'button';
    deckBtn.setAttribute('aria-label', 'Deck');
    deckBtn.innerHTML = `${kitIcon('deck')}<span>Deck</span>`;
    deckBtn.addEventListener('click', () => { this.cb.tab(); this.go('cards'); });
    const battle = button(`<span class="sw">${kitIcon('battle')}</span><span class="bt"><span class="big">BATTLE</span><span class="sub">vs Bot</span></span>`, 'sun cc-battlebtn', () => { this.cb.click(); this.cb.start(); });
    battle.appendChild(el('span', 'cc-shine'));
    battle.setAttribute('aria-label', 'Battle vs Bot');
    const modesBtn = el('button', 'cc-modesbtn', `${kitIcon('modes')}<span>Modes</span>`);
    modesBtn.type = 'button';
    modesBtn.setAttribute('aria-label', 'Game modes');
    modesBtn.addEventListener('click', () => { this.cb.click(); this.openModes(); });
    row.append(deckBtn, battle, modesBtn);
    stage.appendChild(road); // trophy road sits on the diorama's base, like a plaque
    // 4 chest slots
    this.chestHead = el('div', 'cc-sechead', '<h3>Chest Bay</h3><span></span>');
    this.chestRow = el('div', 'cc-chests');
    this.drawChests(nowServer());
    page.append(stage, row);
    if (p.tutorial === 'battle') page.append(guidedBattleButton(() => { this.cb.click(); this.cb.startPractice(); }));
    page.append(this.chestHead, this.chestRow);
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
    const cards = def.cards + def.cardsPerArena * c.arena;
    box.innerHTML = `<div class="pic">${chestSvg(c.kind)}</div><h2>${def.name}</h2><div class="cc-subline">Arena ${c.arena + 1} · about ${cards} cards · ${Math.round(def.coins[0] * (1 + c.arena * 0.6))}-${Math.round(def.coins[1] * (1 + c.arena * 0.6))} coins</div>`;
    const row = el('div', 'cc-row');
    const gems = gemsToOpen(c, now);
    const unlocking = p.chests.some((o) => o && o !== c && o.unlockEnd !== null && now < o.unlockEnd);
    if (st === 'locked') {
      const u = button(unlocking ? 'Another chest is unlocking' : `Start unlock · ${chestTimeText(c.kind)}`, 'blue', () => {
        if (startUnlock(p, i, nowServer())) return;
        this.save(); this.closeSheet(); this.refreshAll();
      });
      u.disabled = unlocking;
      row.appendChild(u);
    } else box.insertAdjacentHTML('beforeend', `<div class="cc-subline">Unlocking: <b>${fmtTime(c.unlockEnd! - now)}</b> left</div>`);
    const g = button(`Open now · ${gems} ${ICON.gem}`, 'green', () => { this.closeSheet(); this.openChestNow(i, true); });
    g.disabled = p.gems < gems;
    g.setAttribute('aria-label', `Open now for ${gems} gems`);
    row.appendChild(g);
    box.appendChild(row);
    const close = el('div', 'cc-row');
    close.appendChild(button('Close', 'small', () => this.closeSheet()));
    box.appendChild(close);
    this.openSheet(box, `${def.name} details`);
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
  openRoad() {
    const r = this.road;
    r.innerHTML = '';
    r.setAttribute('role', 'dialog');
    r.setAttribute('aria-label', 'Trophy road');
    const close = el('button', 'cc-modes-close', ICON.chevDown);
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => { this.cb.click(); r.hidden = true; this.refreshAll(); });
    const body = el('div', 'cc-roadbody');
    const head = el('div', 'cc-roadhead');
    head.append(close, el('h2', 'cc-modes-title', 'Trophy Road'));
    const nextM = TROPHY_ROAD.find((m) => m.trophies > this.p.trophies);
    const sum = el('div', 'cc-roadsum', `<span class="medal"><img src="${kitUrl('img/trophy.webp')}" alt=""></span><span class="you"><small>YOU ARE HERE</small><b>${this.p.trophies} trophies</b></span>${nextM ? `<span class="nx"><small>NEXT REWARD</small><b>${nextM.trophies} trophies</b></span>` : ''}`);
    r.append(head, sum, el('div', 'cc-roadmile', '<span>MILESTONES</span><span>↑ Scroll to climb</span>'), body);
    const draw = () => buildRoad(body, this.p, (index, node) => {
      const reward = claimRoad(this.p, index, nowServer());
      if (!reward) return;
      this.save();
      node.classList.add('claiming');
      this.snd(reward.type === 'cosmetic' || reward.type === 'chest' ? 'win' : 'pick');
      setTimeout(() => {
        if (reward.type === 'chest') {
          // road chests open straight away (they were added to the profile by claimRoad)
          toast(this.overlayParent, `${CHESTS[reward.chest].name} opened: rewards added!`, 'good');
        } else if (reward.type === 'cosmetic') toast(this.overlayParent, `New cosmetic: ${COSMETICS.find((x) => x.id === reward.id)!.name}! Pick it in Settings.`, 'good');
        else if (reward.type === 'coins') toast(this.overlayParent, `+${reward.amount} coins`, 'good');
        else if (reward.type === 'gems') toast(this.overlayParent, `+${reward.amount} gems`, 'good');
        this.buildTopbar();
        draw();
        if (reward.type === 'arena' && !r.hidden) openArenaUnlockArt(this.overlayParent, reward.arena, ARENAS[reward.arena].name, close);
      }, 420);
    }, progressSync.enabled ? (this.p.account?.vtrophies ?? 0) : undefined);
    draw();
    r.hidden = false;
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
    const c = el('div', `cc-card tile r-${def.rarity}`);
    c.dataset.card = id;
    c.setAttribute('role', 'button');
    c.setAttribute('aria-label', `${def.name}, costs ${def.cost} elixir`);
    const fill = !owned ? 0 : pr.max ? 100 : Math.min(100, (pr.count / Math.max(1, pr.need)) * 100);
    const where = ARENAS.find((a) => a.cards.includes(id));
    const strip = owned
      ? `<span class="lv${ready ? ' full' : ''}"><i style="width:${fill}%"></i><small>${pr.max ? 'MAX' : `LV ${pr.level}`}</small><b>${pr.max ? '' : `${pr.count}/${pr.need}`}</b></span>`
      : `<span class="lv locked"><small>${where ? where.name : 'Chaos Chest'}</small></span>`;
    c.innerHTML = `<span class="win"><img src="${astraHero(id)}" alt="" draggable="false" loading="lazy"></span><span class="cost">${def.cost}</span><span class="nm">${def.name}</span>${strip}`;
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
    if (this.swapCard) {
      const tip = el('div', 'cc-tip', `<b>Tap a card in your deck to swap in ${CARDS[this.swapCard].name}.</b>`);
      tip.appendChild(button('Cancel', 'small red', () => { this.swapCard = null; this.buildCards(); }));
      page.append(tip);
    }
    if (p.tutorial === 'upgrade') page.append(el('div', 'cc-tip tut', '<b>Cards with a green bar can be upgraded. Tap one and press Upgrade!</b>'));
    const deckGrid = el('div', 'cc-grid4 cc-deck');
    p.deck.forEach((id, slot) => {
      const w = this.deckCard(id, true);
      w.querySelector('.cc-card')!.addEventListener('click', () => {
        this.cb.click();
        if (this.swapCard) {
          const err = setDeckCard(p, slot, this.swapCard);
          this.swapCard = null;
          if (err) { this.snd('deny'); toast(this.overlayParent, err); } else this.save();
          this.buildCards();
        } else this.cardInfo(id, true);
      });
      deckGrid.appendChild(w);
    });
    deckPanel.append(deckGrid, el('div', 'cc-avg', `${ICON.drop}<span>Average elixir</span><b>${avg}</b>`));
    page.append(deckPanel);
    const nFound = CARD_IDS.filter((c) => p.cards[c]).length;
    const collPanel = el('section', 'cc-cpanel', `<div class="cc-chead">${kitIcon('deck')}<h3>Collection</h3><span>${nFound} FOUND</span></div><p class="cc-csub">Find new cards in chests and higher arenas.</p>`);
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
    collPanel.append(collGrid, el('div', 'cc-foot', `${nFound} of ${CARD_IDS.length} cards found`));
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
      use: (id) => { this.swapCard = id; this.closeSheet(); this.buildCards(); },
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
    const deals = el('div', 'cc-deals');
    for (const it of items.filter((i) => i.kind === 'gift' || i.kind === 'card')) {
      const bought = isBought(p, it, now, tz);
      if (it.kind === 'gift') {
        const coins = 'coins' in it.reward;
        const reward = coins ? `<div class="pic"><img src="${kitUrl('icons/coin-pile.svg')}" alt=""></div><div class="what">+${(it.reward as { coins: number }).coins} coins</div>`
          : `<div class="pic">${chestSvg((it.reward as { chest: ChestKind }).chest)}</div><div class="what">${CHESTS[(it.reward as { chest: ChestKind }).chest].name}</div>`;
        const d = el('button', `cc-deal free${bought ? ' sold' : ''}`, `<div class="t">Free Gift<small>DAILY</small></div>${reward}<div class="price free">${bought ? 'Claimed' : 'FREE!'}</div>`);
        d.setAttribute('aria-label', bought ? 'Free gift (claimed)' : 'Claim free gift');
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
        // the little "i": the card's info page (doesn't buy)
        const info = el('span', 'ci-i', 'i');
        infoOnTap(info, it.card);
        d.appendChild(info);
        deals.appendChild(d);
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
    const board = el('div', 'cc-board');
    board.innerHTML = `<div class="b">${ICON.shield}<span>2v2</span></div><div class="b">${ICON.swords}<span>Clubs</span></div><div class="b">${ICON.chat}<span>Chat</span></div>`;
    p.appendChild(board);
    const duel = el('div', 'cc-ticket purple soon cc-duelentry');
    const live = this.cb.online?.available() ?? false;
    duel.innerHTML = `<div class="main"><div class="t">1v1 Friends</div><div class="d">Battle a friend with a room code${live ? '' : ` · ${soon(ONLINE_OFF_TEXT)}`}</div></div><div class="stub">${ICON.swords}</div>`;
    duel.setAttribute('role', 'button');
    duel.setAttribute('aria-label', 'Open 1v1 Friends');
    duel.addEventListener('click', () => { this.cb.click(); this.openDuel(); });
    p.appendChild(duel);
    // 2v2: a room for up to 4 friends; bots fill the empty seats
    const two = el('div', 'cc-ticket blue soon cc-duelentry cc-2v2entry');
    two.innerHTML = `<div class="main"><div class="t">2v2</div><div class="d">Team up with friends; bots fill empty seats${live ? '' : ` · ${soon(ONLINE_OFF_TEXT)}`}</div></div><div class="stub">${ICON.shield}</div>`;
    two.setAttribute('role', 'button');
    two.setAttribute('aria-label', 'Open 2v2');
    two.addEventListener('click', () => { this.cb.click(); if (live) this.cb.online?.create2v2?.(); });
    p.appendChild(two);
    p.appendChild(buildFriendsPanel(this, this.social, (f, mode) => this.inviteFriend?.(f, mode)));
    p.appendChild(buildLeaderboardPanel(this, this.top));
  }

  private buildEvents() {
    const page = this.pages.get('events')!;
    const scroll = page.scrollTop;
    buildQuests(page, this.p, nowServer(),
      (id) => { const r = claimQuest(this.p, id); if (r) { this.save(); this.snd('pick'); toast(this.overlayParent, `+${r.coins} coins${r.gems ? `, +${r.gems} gems` : ''}`, 'good'); this.buildTopbar(); this.buildEvents(); this.badges(); } },
      (id) => {
        const g = claimAchievement(this.p, id);
        if (g !== null) {
          this.save(); this.snd('win');
          const reward = COSMETICS.find((c) => c.achievement === id);
          toast(this.overlayParent, reward ? `New ${reward.kind}: ${reward.name}. Equip it in Settings.` : `+${g} gems`, 'good');
          this.buildTopbar(); this.buildEvents(); this.badges();
        }
      });
    page.insertAdjacentHTML('beforeend', `${ribbon('Events')}<div class="cc-subline">Special challenges with wild rules · ${soon()}</div>`);
    for (const [t, d, c] of [['Double Chaos', 'Chaos upgrades every 20 seconds', 'purple'], ['Swarm Party', 'Every deck gets the Alien Swarm', 'green']]) {
      page.insertAdjacentHTML('beforeend', `<div class="cc-ticket ${c} locked"><div class="main"><div class="t">${t}</div><div class="d">${d}</div></div><div class="stub">${ICON.lock}</div></div>`);
    }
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
    for (const [t, d] of [['1v1 Friends', 'Challenge a friend'], ['2v2 Friends', 'Team up with a friend']]) {
      const one = t === '1v1 Friends';
      const b = el('div', 'cc-ticket purple soon');
      const tag = live ? '' : ` · ${soon(ONLINE_OFF_TEXT)}`;
      b.innerHTML = `<div class="main"><div class="t">${t}</div><div class="d">${d}${tag}</div></div><div class="stub">${ICON.friends}</div>`;
      b.setAttribute('aria-label', live ? t : `${t} (online not switched on yet)`);
      b.setAttribute('role', 'button');
      b.addEventListener('click', () => { this.cb.click(); this.closeModes(); if (one) this.openDuel(); else if (live) this.cb.online?.create2v2?.(); });
      list.appendChild(b);
    }
    list.insertAdjacentHTML('beforeend', '<div class="cc-divider"><span>Competitive Modes</span></div>');
    list.insertAdjacentHTML('beforeend', `<div class="cc-ticket dark locked"><div class="main center"><div class="t">Ranked</div><div class="d">Unlocks at 1000 trophies</div></div><div class="stub">${ICON.lock}</div></div>`);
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
