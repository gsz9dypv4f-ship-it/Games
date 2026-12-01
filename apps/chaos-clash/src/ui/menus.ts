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
import {
  ARENAS, arenaIndex, CARD_IDS, CARDS, cardProgress, CHESTS, chestState, claimables, claimAchievement, claimQuest, claimRoad, COSMETICS,
  buy, isBought, msToWeekEnd, shopItems, formatRoomCode, normalizeRoomCode,
  exportCode, gemsToOpen, importCode, claimLogin, loginStatus, LOGIN_CALENDAR, redeemCode, openChest, PLAYER_XP, RARITY, refreshQuests, setDeckCard, startUnlock, upgradeCard, upgradeCost, levelMult,
  type BattleRewards, type CardId, type MatchResult, type Profile, type Simulation, type Team,
} from '@games/chaos-core';
import { Diorama } from '../render/diorama';
import { type Settings } from '../settings';
import { cardArt } from './art';
import { buildQuests, buildRoad, chestSvg, flyCurrency, fmtTime, openChestSequence, setBadge, toast } from './economyUi';
import { cardEl, el } from './hud';
import { CHEV, ICON } from './icons';
import { DEFAULT_EMOTES, EMOTES } from './emotes';
import { ONLINE_OFF_TEXT } from '../online/flow';
import { EQUAL_LEVEL } from '@games/chaos-online';

export interface MenuCallbacks {
  start(): void;
  settingsChanged(s: Settings): void;
  saveProfile(): void;
  /** a save code was imported: replace the whole profile */
  replaceProfile(p: Profile): void;
  click(): void;
  tab(): void;
  /** named UI sounds */
  sound?(n: 'offer' | 'pick' | 'win' | 'click' | 'deny' | 'crown'): void;
  /** online 1v1 with a friend */
  online?: { available(): boolean; create(equal: boolean): void; join(code: string): void };
}

const TABS = [
  { id: 'shop', label: 'Shop', icon: ICON.shop },
  { id: 'cards', label: 'Cards', icon: ICON.cards },
  { id: 'battle', label: 'Battle', icon: ICON.swords },
  { id: 'friends', label: 'Friends', icon: ICON.friends },
  { id: 'events', label: 'Quests', icon: ICON.events },
] as const;
type TabId = (typeof TABS)[number]['id'];

// small inline glyphs for the social action buttons (same outlined style as the other icons)
const BOLT = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M13 2 4 14h7l-2 8 9-12h-7z" fill="#fff3a0" stroke="#17203a" stroke-width="2" stroke-linejoin="round"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" fill="#fff" stroke="#17203a" stroke-width="2" stroke-linejoin="round"/></svg>';
const BOT_FRIENDS: Array<[string, number]> = [['Sprocket', 1240], ['Gizmo', 980], ['Rivet', 760], ['Widget', 510], ['Dynamo', 330]];

function button(html: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `cc-btn ${cls}`, html);
  b.type = 'button';
  b.addEventListener('click', onClick);
  b.addEventListener('pointerdown', () => { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); });
  return b;
}

const soon = (txt = 'Coming soon') => `<span class="cc-soon">${txt}</span>`;
const ribbon = (txt: string, cls = '') => `<div class="cc-ribbon ${cls}"><span>${txt}</span></div>`;

export class Menus {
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
  private overlayParent: HTMLElement;
  private chestRow: HTMLElement | null = null;
  current: string | null = null;

  constructor(parent: HTMLElement, private s: Settings, private p: Profile, private cb: MenuCallbacks) {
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
    this.buildModes();
    this.go('battle', false);
    // an invite link (?room=CODE) opens the 1v1 Friends screen with the code filled in
    const room = normalizeRoomCode(new URLSearchParams(location.search).get('room') ?? '');
    if (room) this.openDuel(room);
  }

  show(which: 'main' | 'results' | null) {
    this.menu.hidden = which !== 'main';
    this.results.hidden = which !== 'results';
    if (which !== 'main') { this.closeSheet(); this.closeModes(); this.road.hidden = true; this.duel.hidden = true; }
    this.current = which;
    if (which === 'main') this.refreshAll();
  }

  /** card pictures finished loading in the background: redraw the pages that show cards */
  refreshArt() {
    this.buildBattle(); this.buildCards(); this.buildShop();
  }

  /** redraw everything that shows profile data */
  refreshAll() {
    refreshQuests(this.p, Date.now(), new Date().getTimezoneOffset());
    this.buildTopbar(); this.buildBattle(); this.buildCards(); this.buildEvents(); this.buildShop(); this.badges();
    this.maybeLogin();
  }

  /** daily login reward: a 7-day calendar popup, once a day (not during the tutorial) */
  private loginShown = -1;
  private maybeLogin() {
    const now = Date.now(), tz = new Date().getTimezoneOffset();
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
      const r = claimLogin(this.p, Date.now(), new Date().getTimezoneOffset());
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
  tick(now = Date.now()) {
    if (this.current !== 'main') return;
    if (refreshQuests(this.p, now, new Date(now).getTimezoneOffset())) { this.cb.saveProfile(); this.buildEvents(); }
    if (this.chestRow) this.drawChests(now);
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
  private badges(now = Date.now()) {
    const c = claimables(this.p, now);
    setBadge(this.tabButtons.get('cards')!, c.upgrades);
    setBadge(this.tabButtons.get('battle')!, c.chests + c.road);
    setBadge(this.tabButtons.get('events')!, c.quests + c.achievements);
    const gift = shopItems(this.p, now, new Date(now).getTimezoneOffset()).find((i) => i.kind === 'gift');
    setBadge(this.tabButtons.get('shop')!, gift && !isBought(this.p, gift, now, new Date(now).getTimezoneOffset()) ? 1 : 0);
  }

  private save() { this.cb.saveProfile(); }
  private snd(n: 'offer' | 'pick' | 'win' | 'click' | 'deny' | 'crown') { if (this.cb.sound) this.cb.sound(n); else this.cb.click(); }

  /** the battle-tab diorama: shown when the main menu is on the Battle tab with nothing on top */
  get dioramaShown() { return this.current === 'main' && this.tab === 'battle' && this.sheet.hidden && this.modes.hidden && this.road.hidden && this.duel.hidden && !this.overlayParent.querySelector('.cc-chestopen'); }
  get dioramaView() { return this.diorama; }

  /** The menu covers the whole screen (the 3D battle view needn't render). */
  get coversScreen() { return this.current === 'main'; }
  get onBattleTab() { return this.current === 'main' && this.tab === 'battle'; }

  go(tab: TabId, animate = true) {
    this.tab = tab;
    const i = TABS.findIndex((t) => t.id === tab);
    this.track.style.transition = animate ? '' : 'none';
    this.track.style.transform = `translateX(${-i * 20}%)`;
    for (const [id, b] of this.tabButtons) b.setAttribute('aria-selected', String(id === tab));
    for (const [id, p] of this.pages) {
      p.setAttribute('aria-hidden', String(id !== tab));
      if (animate && id === tab) { p.classList.remove('enter'); void p.offsetWidth; p.classList.add('enter'); }
    }
    if (!animate) requestAnimationFrame(() => { this.track.style.transition = ''; });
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
        const pct = (-idx() * 20) + (dx / w()) * 20;
        this.track.style.transform = `translateX(${Math.max(-80, Math.min(0, pct))}%)`;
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
    const need = PLAYER_XP[p.level - 1] ?? PLAYER_XP[PLAYER_XP.length - 1];
    const maxed = p.level > PLAYER_XP.length;
    this.topbar.innerHTML = '';
    const pill = (cls: string, icon: string, inner: string, label: string) => {
      const e = el('div', `cc-mpill ${cls}`, `<span class="ic">${icon}</span>${inner}`);
      e.setAttribute('aria-label', label);
      return e;
    };
    this.topbar.append(
      pill('lvl', `<span class="lvnum">${p.level}</span>`, `<span class="xp"><i style="width:${maxed ? 100 : Math.min(100, (p.xp / need) * 100)}%"></i><b>${maxed ? 'MAX' : `${p.xp}/${need}`}</b></span>`, `Level ${p.level}`),
      pill('coin', ICON.coin, `<b class="cc-coins">${p.coins.toLocaleString('en-GB')}</b>`, 'Coins'),
      pill('gem', ICON.gem, `<b class="cc-gems">${p.gems.toLocaleString('en-GB')}</b>`, 'Gems'),
    );
  }

  // ------------------------------------------------------------ Battle tab

  private buildBattle() {
    const p = this.p;
    const page = this.pages.get('battle')!;
    page.innerHTML = '';
    const head = el('div', 'cc-bhead');
    const prof = el('div', 'cc-profile', `<div class="nm">${p.name}</div><div class="sub">Level ${p.level}</div><div class="tro">${ICON.trophy}<b>${p.trophies}</b></div>`);
    const side = el('div', 'cc-bhead-btns');
    const gear = el('button', 'cc-iconbtn', ICON.gear);
    gear.type = 'button';
    gear.setAttribute('aria-label', 'Settings');
    gear.addEventListener('click', () => { this.cb.click(); this.openSettings(); });
    const fr = el('button', 'cc-iconbtn', ICON.friends);
    fr.type = 'button';
    fr.setAttribute('aria-label', 'Friends');
    fr.addEventListener('click', () => { this.cb.tab(); this.go('friends'); });
    side.append(fr, gear);
    head.append(prof, side);
    // arena diorama + name + trophy road plaque (tap: the trophy road)
    const ai = arenaIndex(p.trophies);
    const arena = ARENAS[ai], next = ARENAS[ai + 1];
    this.diorama.setArena(arena.id);
    const stage = el('div', 'cc-stage');
    stage.appendChild(el('div', 'cc-arena-title', `<div class="t outline">${arena.name}</div><div class="sub">Arena ${ai + 1}</div>`));
    stage.appendChild(this.diorama.slot);
    const from = arena.trophies, to = next?.trophies ?? arena.trophies;
    const frac = next ? Math.min(1, (p.trophies - from) / (to - from)) : 1;
    const road = el('button', 'cc-road', `${ICON.trophy}<div class="bar"><i style="width:${frac * 100}%"></i><b>${p.trophies}${next ? `/${to}` : ''}</b></div><span class="next">${next ? `${ICON.lock} ${next.name}` : 'Top arena!'}</span>`);
    road.type = 'button';
    road.setAttribute('aria-label', `Trophy road: ${p.trophies} trophies${next ? `, ${to} unlocks ${next.name}` : ''}`);
    road.addEventListener('click', () => { this.cb.click(); this.openRoad(); });
    const c = claimables(p, Date.now());
    setBadge(road, c.road);
    // battle row: deck shortcut, Battle, game modes
    const row = el('div', 'cc-battlerow');
    const deckBtn = el('button', 'cc-deckbtn');
    deckBtn.type = 'button';
    deckBtn.setAttribute('aria-label', 'Deck');
    const first = p.deck[0];
    const art = cardArt(first);
    deckBtn.innerHTML = `${art ? `<img src="${art}" alt="">` : ''}<span class="lv">${p.cards[first]?.level ?? 1}</span>`;
    deckBtn.addEventListener('click', () => { this.cb.tab(); this.go('cards'); });
    const battle = button(`Battle<div class="sub">${ICON.swords}vs Bot · ${ARENAS[arenaIndex(p.trophies)].name}</div>`, 'sun cc-battlebtn', () => { this.cb.click(); this.cb.start(); });
    battle.setAttribute('aria-label', 'Battle vs Bot');
    if (p.tutorial === 'battle') { battle.classList.add('cc-tut'); battle.appendChild(el('div', 'cc-tutbubble', 'Tap <b>Battle</b> for your first match!')); }
    const modesBtn = el('button', 'cc-modesbtn', `${ICON.trophy}<span>Modes</span>`);
    modesBtn.type = 'button';
    modesBtn.setAttribute('aria-label', 'Game modes');
    modesBtn.addEventListener('click', () => { this.cb.click(); this.openModes(); });
    row.append(deckBtn, battle, modesBtn);
    stage.appendChild(road); // trophy road sits on the diorama's base, like a plaque
    // 4 chest slots
    this.chestRow = el('div', 'cc-chests');
    this.drawChests(Date.now());
    page.append(head, stage, row, this.chestRow);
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
    p.chests.forEach((c, i) => {
      const slot = el('button', `cc-chestslot${c ? ` ${c.kind} ${chestState(c, now)}` : ' empty'}`);
      slot.type = 'button';
      if (!c) {
        slot.innerHTML = '<span class="em">Chest slot</span>';
        slot.disabled = true;
        slot.setAttribute('aria-label', 'Empty chest slot');
      } else {
        const st = chestState(c, now);
        const label = st === 'ready' ? '<b class="open">OPEN!</b>' : st === 'unlocking' ? `<b>${fmtTime(c.unlockEnd! - now)}</b>` : `<b>${CHESTS[c.kind].hours}h</b><small>Tap to unlock</small>`;
        slot.innerHTML = `<span class="ar">Arena ${c.arena + 1}</span>${chestSvg(c.kind)}${label}`;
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
    const now = Date.now();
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
      const u = button(unlocking ? 'Another chest is unlocking' : `Start unlock · ${def.hours}h`, 'blue', () => {
        if (startUnlock(p, i, Date.now())) return;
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
    const r = openChest(p, i, Date.now(), useGems);
    if (!r.ok || !kind) { this.snd('deny'); toast(this.overlayParent, r.ok ? '' : r.reason); return; }
    this.save();
    openChestSequence(this.overlayParent, kind, r.reward, (n) => this.snd(n), () => this.refreshAll());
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
    r.append(close, el('div', 'cc-modes-title', 'Trophy Road'), body);
    const draw = () => buildRoad(body, this.p, (index, node) => {
      const reward = claimRoad(this.p, index, Date.now());
      if (!reward) return;
      this.save();
      node.classList.add('claiming');
      this.snd(reward.type === 'cosmetic' || reward.type === 'chest' ? 'win' : 'pick');
      setTimeout(() => {
        if (reward.type === 'chest') {
          // road chests open straight away (they were added to the profile by claimRoad)
          toast(this.overlayParent, `${CHESTS[reward.chest].name} opened: rewards added!`, 'good');
        } else if (reward.type === 'cosmetic') toast(this.overlayParent, `New ${COSMETICS.find((x) => x.id === reward.id)!.kind === 'towerSkin' ? 'tower skin' : 'card back'}: ${COSMETICS.find((x) => x.id === reward.id)!.name}! Pick it in Settings.`, 'good');
        else if (reward.type === 'coins') toast(this.overlayParent, `+${reward.amount} coins`, 'good');
        else if (reward.type === 'gems') toast(this.overlayParent, `+${reward.amount} gems`, 'good');
        this.buildTopbar();
        draw();
      }, 420);
    });
    draw();
    r.hidden = false;
    // scroll so the player's position is in view
    requestAnimationFrame(() => {
      const nodes = [...body.querySelectorAll<HTMLElement>('.node.reached')];
      const target = nodes[0] ?? body.querySelector<HTMLElement>('.node:last-child');
      if (target) body.scrollTop = Math.max(0, target.offsetTop - body.clientHeight * 0.45);
    });
  }

  // ------------------------------------------------------------ Cards tab

  /** Deck/collection card: rarity frame, level band, copies progress (green + arrow when upgradable). */
  private deckCard(id: CardId, inDeck: boolean): HTMLDivElement {
    const p = this.p;
    const owned = !!p.cards[id];
    const pr = cardProgress(p, id);
    const wrap = el('div', `cc-dcard r-${CARDS[id].rarity}${owned ? '' : ' unfound'}${pr.canUpgrade ? ' can-up' : ''}`);
    const c = cardEl(id);
    c.classList.add('lvl', `r-${CARDS[id].rarity}`);
    c.appendChild(el('span', `lvband ${CARDS[id].rarity}`, owned ? (pr.max ? 'MAX' : `Level ${pr.level}`) : 'Not found'));
    wrap.appendChild(c);
    if (owned) {
      const fill = pr.max ? 100 : Math.min(100, (pr.count / Math.max(1, pr.need)) * 100);
      wrap.appendChild(el('div', `cc-prog${pr.canUpgrade || (!pr.max && pr.count >= pr.need) ? ' full' : ''}`, `<span class="ar">${ICON.up}</span><div class="bar"><i style="width:${fill}%"></i><b>${pr.max ? 'MAX' : `${pr.count}/${pr.need}`}</b></div>`));
    } else {
      const where = ARENAS.find((a) => a.cards.includes(id));
      wrap.appendChild(el('div', 'cc-prog locked', `<b>${where ? where.name : 'Chaos Chest'}</b>`));
    }
    if (inDeck && this.swapCard) c.classList.add('wiggle');
    return wrap;
  }

  private buildCards() {
    const p = this.p;
    const page = this.pages.get('cards')!;
    const scroll = page.scrollTop;
    page.innerHTML = '';
    page.insertAdjacentHTML('beforeend', `<div class="cc-header">${ICON.cards}<span>Battle Deck</span></div>`);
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
    page.append(deckGrid, el('div', 'cc-avg', `${ICON.drop}<b>${avg}</b><span>Average elixir</span>`));
    page.insertAdjacentHTML('beforeend', `<div class="cc-ribbon blue"><span>Collection</span></div>`);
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
    const nFound = CARD_IDS.filter((c) => p.cards[c]).length;
    page.append(collGrid, el('div', 'cc-foot', `${nFound} of ${CARD_IDS.length} cards found · new cards drop in higher arenas`));
    page.scrollTop = scroll;
  }

  private cardInfo(id: CardId, inDeck: boolean) {
    const p = this.p;
    const def = CARDS[id];
    const owned = !!p.cards[id];
    const pr = cardProgress(p, id);
    const lv = owned ? pr.level : 1;
    const m = levelMult(lv), mNext = levelMult(lv + 1);
    const u = def.unit, sp = def.spell;
    const up = (v: number) => (owned && !pr.max ? ` <i class="up">+${Math.round(v * mNext) - Math.round(v * m)}</i>` : '');
    const stats: Array<[string, string]> = u
      ? [['Hitpoints', `${Math.round(u.hp * m)}${up(u.hp)}`], ['Damage', `${Math.round(u.damage * m)}${up(u.damage)}${u.count ? ` ×${u.count}` : ''}`], ['Hit speed', `${u.hitSpeed}s`], [u.speed ? 'Speed' : 'Lifetime', u.speed ? String(u.speed) : `${u.lifetime}s`], ['Range', String(u.range)], ['Targets', u.buildingsOnly ? 'Buildings' : u.targets === 'both' ? 'Air & ground' : u.targets === 'air' ? 'Air' : 'Ground']]
      : [['Radius', String(sp!.radius)], ...(sp!.damage ? [['Damage', `${Math.round(sp!.damage * m)}${up(sp!.damage)}`] as [string, string]] : [])];
    const box = el('div', 'box');
    const top = el('div', 'cc-info');
    const ce = cardEl(id);
    ce.classList.add(`r-${def.rarity}`);
    top.appendChild(ce);
    const txt = el('div');
    txt.innerHTML = `<h2>${def.name}</h2><div class="cc-rarity r-${def.rarity}">${RARITY[def.rarity].name}${owned ? ` · Level ${lv}` : ' · not found yet'}</div><p>${def.description}</p><div class="cc-stats">${stats.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}</div>`;
    top.appendChild(txt);
    box.appendChild(top);
    if (def.ability) box.appendChild(el('div', 'cc-mods', `<b>Ability: ${def.ability.name}</b> (${def.ability.cost ?? 2} elixir, ${def.ability.cooldown}s cooldown): ${def.ability.description}`));
    const mods = el('div', 'cc-mods');
    mods.innerHTML = '<b>Chaos upgrades this card can roll:</b>' + def.modifiers.map((md) => `<div class="${md.rarity}"><b>${md.name}</b> (${md.rarity}): ${md.description}</div>`).join('');
    box.appendChild(mods);
    const row = el('div', 'cc-row');
    row.style.marginTop = '12px';
    if (owned && !pr.max) {
      const cost = upgradeCost(id, lv)!;
      const ub = button(`Upgrade<div class="sub">${pr.count}/${cost.copies} cards · ${cost.coins} ${ICON.coin}</div>`, pr.canUpgrade ? 'green cc-upbtn' : 'cc-upbtn', () => {
        const r = upgradeCard(p, id);
        if (!r.ok) { this.snd('deny'); toast(this.overlayParent, r.reason === 'not enough cards' ? `Need ${cost.copies - pr.count} more ${def.name} cards` : r.reason === 'not enough coins' ? `Need ${cost.coins - p.coins} more coins` : r.reason); return; }
        this.save();
        this.snd('win');
        this.upgradeFx(ce, r.level, r.levelsGained);
        setTimeout(() => { this.closeSheet(); this.refreshAll(); if (r.levelsGained) toast(this.overlayParent, `Player level ${p.level}!`, 'good'); }, 1300);
      });
      ub.setAttribute('aria-label', `Upgrade ${def.name} to level ${lv + 1}`);
      if (!pr.canUpgrade) ub.classList.add('dim');
      row.appendChild(ub);
    }
    if (owned && !inDeck) row.appendChild(button('Use', 'blue', () => { this.swapCard = id; this.closeSheet(); this.buildCards(); }));
    row.appendChild(button('Close', 'small', () => this.closeSheet()));
    box.appendChild(row);
    this.openSheet(box, `${def.name} info`);
  }

  /** upgrade celebration: the card glows, a burst, the new level pops */
  private upgradeFx(card: HTMLElement, level: number, playerLevels: number) {
    card.classList.add('upgrading');
    const burst = el('div', 'cc-upburst', `<b class="outline">Level ${level}!</b>`);
    card.appendChild(burst);
    if (playerLevels) card.appendChild(el('div', 'cc-upxp outline', 'Level up!'));
  }

  // ------------------------------------------------------------ Shop

  private buildShop() {
    const p = this.p;
    const page = this.pages.get('shop')!;
    const scroll = page.scrollTop;
    page.innerHTML = '';
    const now = Date.now(), tz = new Date().getTimezoneOffset();
    const items = shopItems(p, now, tz);
    const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
    page.insertAdjacentHTML('beforeend', `${ribbon('Daily Deals')}<div class="cc-subline">New deals in <b class="cc-shopreset">${fmtTime(midnight.getTime() - now)}</b></div>`);
    const deals = el('div', 'cc-deals');
    for (const it of items.filter((i) => i.kind === 'gift' || i.kind === 'card')) {
      const bought = isBought(p, it, now, tz);
      if (it.kind === 'gift') {
        const reward = 'coins' in it.reward ? `<div class="pic">${ICON.bag}<b>${it.reward.coins}</b></div>` : `<div class="pic">${chestSvg(it.reward.chest)}<b>Chest</b></div>`;
        const d = el('button', `cc-deal free${bought ? ' sold' : ''}`, `<div class="t">Free Gift</div>${reward}<div class="price">${bought ? 'Claimed' : 'FREE!'}</div>`);
        d.setAttribute('aria-label', bought ? 'Free gift (claimed)' : 'Claim free gift');
        d.addEventListener('click', () => { if (!bought) this.purchase(it.id, d); });
        deals.appendChild(d);
      } else if (it.kind === 'card') {
        const def = CARDS[it.card];
        const pr = cardProgress(p, it.card);
        const art = cardArt(it.card);
        const fill = pr.max ? 100 : Math.min(100, ((pr.count + it.count) / Math.max(1, pr.need)) * 100);
        const d = el('button', `cc-deal r-${def.rarity}${bought ? ' sold' : ''}`, `<div class="t">${def.name}<small class="${def.rarity}">${RARITY[def.rarity].name}</small></div>
          <div class="pic card">${art ? `<img src="${art}" alt="">` : ''}<b>x${it.count}</b></div>
          <div class="cc-prog${pr.count + it.count >= pr.need ? ' full' : ''}"><span class="ar">${ICON.up}</span><div class="bar"><i style="width:${fill}%"></i><b>${pr.count}/${pr.need}</b></div></div>
          <div class="price">${bought ? 'Sold' : `${it.price.coins} ${ICON.coin}`}</div>`);
        d.setAttribute('aria-label', bought ? `${def.name} (sold)` : `Buy ${it.count} ${def.name} for ${it.price.coins} coins`);
        d.addEventListener('click', () => { if (!bought) this.confirmBuy(it.id, `${it.count} × ${def.name}`, `${it.price.coins} ${ICON.coin}`, d); });
        deals.appendChild(d);
      }
    }
    page.appendChild(deals);
    // weekly special offer
    const off = items.find((i) => i.kind === 'offer');
    if (off && off.kind === 'offer') {
      const bought = isBought(p, off, now, tz);
      page.insertAdjacentHTML('beforeend', `${ribbon('Special Offer!')}<div class="cc-subline">Ends in <b>${fmtTime(msToWeekEnd(now, tz))}</b></div>`);
      const o = el('div', 'cc-offerpanel');
      o.innerHTML = `<div class="oname outline">${off.name}</div><div class="items"><div class="it gold">${ICON.coin}<b>${off.coins.toLocaleString('en-GB')}</b></div><div class="it">${chestSvg(off.chest)}<b>${CHESTS[off.chest].name}</b></div></div>`;
      const bb = button(bought ? 'Bought!' : `Buy · ${off.price.gems} ${ICON.gem}`, 'green', () => this.confirmBuy(off.id, off.name, `${off.price.gems} ${ICON.gem}`, bb));
      bb.disabled = bought;
      bb.setAttribute('aria-label', bought ? `${off.name} (bought)` : `Buy ${off.name} for ${off.price.gems} gems`);
      o.appendChild(bb);
      page.appendChild(o);
    }
    // chests and coins for gems
    page.insertAdjacentHTML('beforeend', ribbon('Chests', 'blue'));
    const ch = el('div', 'cc-shoprow');
    for (const it of items) if (it.kind === 'chest') {
      const b = el('button', 'cc-shopitem', `${chestSvg(it.chest)}<div class="n">${CHESTS[it.chest].name}</div><div class="price">${it.price.gems} ${ICON.gem}</div>`);
      b.setAttribute('aria-label', `Buy ${CHESTS[it.chest].name} for ${it.price.gems} gems`);
      b.addEventListener('click', () => this.confirmBuy(it.id, CHESTS[it.chest].name, `${it.price.gems} ${ICON.gem}`, b));
      ch.appendChild(b);
    }
    page.appendChild(ch);
    page.insertAdjacentHTML('beforeend', ribbon('Coins', 'blue'));
    const co = el('div', 'cc-shoprow');
    items.filter((i) => i.kind === 'coins').forEach((it, k) => {
      if (it.kind !== 'coins') return;
      const b = el('button', 'cc-shopitem coins', `<div class="pile p${k}">${ICON.coin}${k > 0 ? ICON.coin : ''}${k > 1 ? ICON.coin : ''}</div><div class="n">${it.coins.toLocaleString('en-GB')} coins</div><div class="price">${it.price.gems} ${ICON.gem}</div>`);
      b.setAttribute('aria-label', `Buy ${it.coins} coins for ${it.price.gems} gems`);
      b.addEventListener('click', () => this.confirmBuy(it.id, `${it.coins.toLocaleString('en-GB')} coins`, `${it.price.gems} ${ICON.gem}`, b));
      co.appendChild(b);
    });
    page.appendChild(co);
    page.appendChild(el('div', 'cc-foot', 'Coins and gems are earned by playing. There is no real money in Chaos Clash.'));
    page.scrollTop = scroll;
  }

  private confirmBuy(id: string, what: string, price: string, from: HTMLElement) {
    const box = el('div', 'box cc-buy');
    box.innerHTML = `<h2>Buy ${what}?</h2><div class="cc-subline">Price: <b>${price}</b></div>`;
    const row = el('div', 'cc-row');
    row.append(button('Buy!', 'green', () => { this.closeSheet(); this.purchase(id, from); }), button('Cancel', 'small', () => this.closeSheet()));
    box.appendChild(row);
    this.openSheet(box, `Buy ${what.replace(/<[^>]+>/g, '')}`);
  }

  private purchase(id: string, from: HTMLElement) {
    const r = buy(this.p, id, Date.now(), new Date().getTimezoneOffset());
    if (!r.ok) { this.snd('deny'); toast(this.overlayParent, r.reason); return; }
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
    const panel = el('div', 'cc-social');
    // reference layout: title bar with small tool buttons, a darker inset list, action buttons at the bottom
    panel.innerHTML = `<div class="hd"><span>Friends</span>${soon()}<span class="tools"><i aria-hidden="true">${ICON.up}</i></span></div>
      <div class="inset">
      <div class="sec">Online</div><div class="empty">Invite friends to battle them here.</div>
      <div class="sec">Leaderboard</div>
      ${BOT_FRIENDS.map(([n, t], i) => `<div class="row"><span class="av">${ICON.user}</span><div class="who"><b>${n} Bot</b><small>${i === 0 ? 'Practice partner' : 'Bot'}</small></div><div class="tro">${ICON.trophy}<b>${t}</b></div></div>`).join('')}
      <div class="row me"><span class="av">${ICON.user}</span><div class="who"><b>${this.p.name}</b><small>You</small></div><div class="tro">${ICON.trophy}<b>${this.p.trophies}</b></div></div>
      </div>`;
    const btns = el('div', 'cc-social-btns');
    const q = button(`<span class="bolt" aria-hidden="true">${BOLT}</span>Quickplay`, 'small', () => undefined);
    const a = button(`<span class="plus" aria-hidden="true">${PLUS}</span>Add Friends!`, 'small green', () => undefined);
    q.disabled = a.disabled = true;
    q.setAttribute('aria-label', 'Quickplay (coming soon)');
    a.setAttribute('aria-label', 'Add Friends (coming soon)');
    btns.append(q, a);
    panel.appendChild(btns);
    p.appendChild(panel);
  }

  private buildEvents() {
    const page = this.pages.get('events')!;
    const scroll = page.scrollTop;
    buildQuests(page, this.p, Date.now(),
      (id) => { const r = claimQuest(this.p, id); if (r) { this.save(); this.snd('pick'); toast(this.overlayParent, `+${r.coins} coins${r.gems ? `, +${r.gems} gems` : ''}`, 'good'); this.buildTopbar(); this.buildEvents(); this.badges(); } },
      (id) => { const g = claimAchievement(this.p, id); if (g !== null) { this.save(); this.snd('win'); toast(this.overlayParent, `+${g} gems`, 'good'); this.buildTopbar(); this.buildEvents(); this.badges(); } });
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
      const b = el('div', `cc-ticket purple${one ? ' soon' : ' locked'}`);
      const tag = one ? (live ? '' : ` · ${soon(ONLINE_OFF_TEXT)}`) : ` · ${soon()}`;
      b.innerHTML = `<div class="main"><div class="t">${t}</div><div class="d">${d}${tag}</div></div><div class="stub">${ICON.friends}</div>`;
      b.setAttribute('aria-label', one ? (live ? t : `${t} (online not switched on yet)`) : `${t} (coming soon)`);
      if (one) {
        b.setAttribute('role', 'button');
        b.addEventListener('click', () => { this.cb.click(); this.closeModes(); this.openDuel(); });
      }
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

  openModes() { this.buildModes(); this.modes.hidden = false; this.current = 'main'; }
  closeModes() { this.modes.hidden = true; }

  // ------------------------------------------------------------ sheets

  private openSheet(box: HTMLElement, label: string) {
    this.sheet.innerHTML = '';
    this.sheet.setAttribute('role', 'dialog');
    this.sheet.setAttribute('aria-label', label);
    this.sheet.appendChild(box);
    this.sheet.hidden = false;
  }

  closeSheet() { this.sheet.hidden = true; }

  openSettings() {
    const box = el('div', 'box');
    box.appendChild(el('h2', '', 'Settings'));
    const seg = (label: string, options: Array<[string, string]>, get: () => string, set: (v: string) => void) => {
      const row = el('div', 'cc-setting', `<span>${label}</span>`);
      const g = el('div', 'cc-seg');
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', label);
      for (const [v, l] of options) {
        const b = el('button', '', l);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(get() === v));
        b.addEventListener('click', () => {
          this.cb.click();
          set(v);
          for (const x of g.children) x.setAttribute('aria-pressed', String(x === b));
          this.cb.settingsChanged(this.s);
        });
        g.appendChild(b);
      }
      row.appendChild(g);
      box.appendChild(row);
    };
    const slider = (label: string, get: () => number, set: (v: number) => void) => {
      const row = el('label', 'cc-setting', `<span>${label}</span>`);
      const r = el('input');
      r.type = 'range'; r.min = '0'; r.max = '100'; r.value = String(Math.round(get() * 100));
      r.setAttribute('aria-label', label);
      r.addEventListener('input', () => { set(Number(r.value) / 100); this.cb.settingsChanged(this.s); });
      r.addEventListener('change', () => this.cb.click());
      row.appendChild(r);
      box.appendChild(row);
    };
    seg('Sound', [['on', 'On'], ['off', 'Mute']], () => (this.s.sound ? 'on' : 'off'), (v) => { this.s.sound = v === 'on'; });
    slider('Volume', () => this.s.volume, (v) => { this.s.volume = v; });
    seg('Music', [['on', 'On'], ['off', 'Off']], () => (this.s.music ? 'on' : 'off'), (v) => { this.s.music = v === 'on'; });
    slider('Music volume', () => this.s.musicVolume, (v) => { this.s.musicVolume = v; });
    seg('Graphics', [['auto', 'Auto'], ['low', 'Low'], ['high', 'High']], () => this.s.quality, (v) => { this.s.quality = v as Settings['quality']; });
    seg('Units', [['scans', 'Detailed'], ['classic', 'Classic']], () => this.s.models, (v) => { this.s.models = v as Settings['models']; });
    // cosmetics from the trophy road
    for (const kind of ['towerSkin', 'cardBack'] as const) {
      const owned = COSMETICS.filter((c) => c.kind === kind && this.p.cosmetics.owned.includes(c.id));
      if (owned.length < 2) continue;
      seg(kind === 'towerSkin' ? 'Tower skin' : 'Card back', owned.map((c) => [c.id, c.name] as [string, string]),
        () => (kind === 'towerSkin' ? this.p.cosmetics.towerSkin : this.p.cosmetics.cardBack),
        (v) => { if (kind === 'towerSkin') this.p.cosmetics.towerSkin = v; else this.p.cosmetics.cardBack = v; this.save(); });
    }
    // battle emotes: pick 4 of 8
    const emo = el('div', 'cc-savecode cc-emotepick');
    emo.innerHTML = '<b>Battle emotes</b><small>Pick 4 for the chat bubble in battle.</small>';
    const grid = el('div', 'grid');
    const chosen = () => this.p.emotes ?? DEFAULT_EMOTES.slice();
    const drawEmotes = () => {
      grid.innerHTML = '';
      for (const em of EMOTES) {
        const on = chosen().includes(em.id);
        const b = el('button', `em ${on ? 'on' : ''}`, `${em.svg}<span>${em.text}</span>`);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', `Emote ${em.text}`);
        b.addEventListener('click', () => {
          const c = chosen().slice();
          if (on) { if (c.length <= 1) return; c.splice(c.indexOf(em.id), 1); } else { if (c.length >= 4) c.shift(); c.push(em.id); }
          this.p.emotes = c;
          this.save();
          this.cb.click();
          drawEmotes();
        });
        grid.appendChild(b);
      }
    };
    drawEmotes();
    emo.appendChild(grid);
    box.appendChild(emo);
    // save code: move progress to another device
    const sc = el('div', 'cc-savecode');
    sc.innerHTML = '<b>Save code</b><small>Copy this code to carry your progress to another phone or computer.</small>';
    const out = el('textarea');
    out.readOnly = true;
    out.rows = 2;
    out.setAttribute('aria-label', 'Your save code');
    const scRow = el('div', 'cc-row');
    const show = button('Show my code', 'small blue', () => {
      out.value = exportCode(this.p);
      out.hidden = false;
      out.select();
      try { void navigator.clipboard?.writeText(out.value).then(() => toast(this.overlayParent, 'Code copied!', 'good'), () => undefined); } catch { /* select + copy by hand */ }
    });
    out.hidden = true;
    const inp = el('textarea');
    inp.rows = 2;
    inp.placeholder = 'Paste a code from another device';
    inp.setAttribute('aria-label', 'Paste a save code');
    const load = button('Load code', 'small', () => {
      const r = importCode(inp.value, this.p.seed);
      if (!r.ok) { this.snd('deny'); toast(this.overlayParent, r.reason); return; }
      if (!confirm(`Replace this device's progress with the code's (${r.profile.trophies} trophies, level ${r.profile.level})?`)) return;
      this.cb.replaceProfile(r.profile);
      this.closeSheet();
      this.refreshAll();
      toast(this.overlayParent, 'Progress loaded!', 'good');
    });
    scRow.append(show, load);
    sc.append(out, inp, scRow);
    box.appendChild(sc);
    // secret codes (stored hashed in the game data)
    const ec = el('div', 'cc-savecode cc-entercode');
    ec.innerHTML = '<b>Enter code</b><small>Got a secret code? Type it here.</small>';
    const ci = el('input');
    ci.type = 'text';
    ci.autocomplete = 'off';
    ci.setAttribute('aria-label', 'Secret code');
    ci.placeholder = 'Code';
    const cb = button('Redeem', 'small green', () => {
      const r = redeemCode(this.p, ci.value);
      if (!r.ok) { this.snd('deny'); toast(this.overlayParent, r.reason); return; }
      this.save();
      this.snd('win');
      ci.value = '';
      toast(this.overlayParent, r.reward.type === 'card' ? `Unlocked: ${r.cardName}!` : r.reward.type === 'gems' ? `+${r.reward.amount} gems` : `+${r.reward.amount} coins`, 'good');
      this.refreshAll();
    });
    const ecRow = el('div', 'cc-row');
    ecRow.append(ci, cb);
    ec.appendChild(ecRow);
    box.appendChild(ec);
    box.appendChild(el('p', '', '<small>Auto picks Low graphics on phones and older devices (simpler models, no glow, smoother).</small>'));
    const row = el('div', 'cc-row');
    row.appendChild(button('Done', 'green', () => this.closeSheet()));
    box.appendChild(row);
    this.openSheet(box, 'Settings');
  }

  // ------------------------------------------------------------ results

  showResults(result: MatchResult, sim: Simulation, me: Team, names: [string, string], rw: BattleRewards, onAgain: () => void, onMenu: () => void) {
    const d = this.results;
    d.innerHTML = '';
    const win = result.winner === me, draw = result.winner === null;
    d.append(el('h2', `outline ${win ? 'win' : draw ? 'draw' : 'lose'}`, win ? 'Victory!' : draw ? 'Draw' : 'Defeat'));
    const why = { 'main tower': 'Main tower destroyed!', 'more towers': 'More crowns when time ran out', 'overtime tower': 'First tower down in overtime', draw: 'Same crowns at the end' }[result.reason];
    d.append(el('div', 'stat', why));
    const crowns = (n: number, color: string) => `<div class="big">${[0, 1, 2].map((i) => ICON.crown(i < n ? color : '#9aa3bd').replace('<svg', `<svg class="${i < n ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.25}s"`)).join('')}</div>`;
    const vs = el('div', 'vs');
    const them: Team = me === 0 ? 1 : 0;
    vs.innerHTML = `<div class="side"><div class="name">${names[0]}</div>${crowns(result.stars[me], '#ffcf33')}</div><div class="t outline" style="font-size:22px">VS</div><div class="side"><div class="name">${names[1]}</div>${crowns(result.stars[them], '#ff8a95')}</div>`;
    d.append(vs);
    // rewards: trophies, XP, chest, quests
    const rew = el('div', 'cc-rewards');
    rew.innerHTML = `<div class="r tro">${ICON.trophy}<b class="outline">${rw.trophies >= 0 ? '+' : ''}${rw.trophies}</b></div>
      <div class="r xp"><span class="lvnum">XP</span><b class="outline">+${rw.xp}</b>${rw.levelsGained ? '<i>Level up!</i>' : ''}</div>
      ${rw.chest ? `<div class="r chest">${chestSvg(rw.chest)}<span>${CHESTS[rw.chest].name}</span></div>` : rw.slotsFull ? `<div class="r chest full">${chestSvg('wooden')}<span>Chest slots full!</span></div>` : ''}`;
    d.append(rew);
    if (rw.newArena !== null) d.append(el('div', 'cc-newarena outline', `New arena: ${ARENAS[rw.newArena].name}!`));
    const qs = rw.quests.filter((q) => q.progress > 0);
    if (qs.length) d.append(el('div', 'cc-resquests', qs.map((q) => `<div class="${q.done ? 'done' : ''}"><span>${q.text}</span><b>${q.progress}/${q.goal}${q.done ? ' ✓' : ''}</b></div>`).join('')));
    const p = sim.players[me];
    const mods = Object.values(p.mods).flat().length;
    d.append(el('div', 'stat', `Cards played: ${p.cardsPlayed} · Elixir spent: ${p.energySpent} · Chaos upgrades: ${mods} · Time: ${Math.floor(result.tick / 20 / 60)}:${String(Math.floor(result.tick / 20) % 60).padStart(2, '0')}`));
    const row = el('div', 'cc-row');
    row.append(button('Play again', 'sun', onAgain), button('OK', 'green', onMenu));
    d.append(row);
    this.show('results');
  }
}
