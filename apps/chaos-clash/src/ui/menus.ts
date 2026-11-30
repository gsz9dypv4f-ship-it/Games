// Main menu, laid out for clarity (structure inspired by the references,
// art all our own):
//  - top bar: player level, coins and gems in rounded pills
//  - pages: Shop, Cards, Battle, Friends, Events (swipe or tap)
//  - bottom tab bar: big icons, the selected tab raised + labelled with swipe arrows
//  - Battle: player name + trophies, 3D arena diorama, trophy progress bar,
//    big Battle button with a deck shortcut and a Game Modes button
//  - Cards: deck (2 rows of 4) with level + upgrade progress, average elixir, collection
//  - Shop / Friends / Events / Game Modes: polished "coming soon" previews
import { CARD_IDS, CARDS, type CardId, type Difficulty, type MatchResult, type Simulation, type Team } from '@games/chaos-core';
import { Diorama } from '../render/diorama';
import { ARENAS } from '../render/world';
import { levelFor, type Settings } from '../settings';
import { cardArt } from './art';
import { CARD_LEVEL, cardEl, el } from './hud';
import { CHEV, ICON } from './icons';

export interface MenuCallbacks {
  start(difficulty: Difficulty): void;
  settingsChanged(s: Settings): void;
  click(): void;
  tab(): void;
}

const TABS = [
  { id: 'shop', label: 'Shop', icon: ICON.shop },
  { id: 'cards', label: 'Cards', icon: ICON.cards },
  { id: 'battle', label: 'Battle', icon: ICON.swords },
  { id: 'friends', label: 'Friends', icon: ICON.friends },
  { id: 'events', label: 'Events', icon: ICON.events },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** Trophies needed to unlock the next arena (placeholder for Phase 3). */
const NEXT_ARENA_AT = 400;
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
  current: string | null = null;

  constructor(parent: HTMLElement, private s: Settings, private cb: MenuCallbacks) {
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
    this.menu.append(this.topbar, pagesBox, bar, this.modes);
    this.swipe(pagesBox);
    this.buildTopbar();
    this.buildBattle();
    this.buildCards();
    this.buildShop();
    this.buildFriends();
    this.buildEvents();
    this.buildModes();
    this.go('battle', false);
  }

  show(which: 'main' | 'results' | null) {
    this.menu.hidden = which !== 'main';
    this.results.hidden = which !== 'results';
    if (which !== 'main') { this.closeSheet(); this.closeModes(); }
    if (which === 'main') { this.buildTopbar(); this.buildBattle(); this.buildCards(); }
    this.current = which;
  }

  /** card pictures finished loading in the background: redraw the pages that show cards */
  refreshArt() {
    this.buildBattle(); this.buildCards(); this.buildShop();
  }

  /** the battle-tab diorama: shown when the main menu is on the Battle tab with nothing on top */
  get dioramaShown() { return this.current === 'main' && this.tab === 'battle' && this.sheet.hidden && this.modes.hidden; }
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
    let sx = 0, sy = 0, id = -1, dragging = false;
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
    const lvl = levelFor(this.s.trophies);
    const xp = this.s.trophies % 100;
    this.topbar.innerHTML = '';
    const pill = (cls: string, icon: string, inner: string, label: string) => {
      const p = el('div', `cc-mpill ${cls}`, `<span class="ic">${icon}</span>${inner}`);
      p.setAttribute('aria-label', label);
      return p;
    };
    this.topbar.append(
      pill('lvl', `<span class="lvnum">${lvl}</span>`, `<span class="xp"><i style="width:${xp}%"></i><b>${xp}/100</b></span>`, `Level ${lvl}`),
      pill('coin', ICON.coin, `<b>${this.s.coins.toLocaleString('en-GB')}</b><span class="plus">+</span>`, 'Coins'),
      pill('gem', ICON.gem, `<b>${this.s.gems}</b><span class="plus">+</span>`, 'Gems'),
    );
  }

  // ------------------------------------------------------------ Battle tab

  private buildBattle() {
    const p = this.pages.get('battle')!;
    p.innerHTML = '';
    const head = el('div', 'cc-bhead');
    const prof = el('div', 'cc-profile', `<div class="nm">${this.s.name}</div><div class="sub">Level ${levelFor(this.s.trophies)}</div><div class="tro">${ICON.trophy}<b>${this.s.trophies}</b></div>`);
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
    // arena diorama + name + trophy road bar
    const stage = el('div', 'cc-stage');
    stage.appendChild(el('div', 'cc-arena-title', `<div class="t outline">${ARENAS.sunny.name}</div><div class="sub">Arena 1</div>`));
    stage.appendChild(this.diorama.slot);
    const frac = Math.min(1, this.s.trophies / NEXT_ARENA_AT);
    const road = el('div', 'cc-road', `${ICON.trophy}<div class="bar"><i style="width:${frac * 100}%"></i><b>${this.s.trophies}/${NEXT_ARENA_AT}</b></div><span class="next">${ICON.lock} ${ARENAS.neon.name}</span>`);
    road.setAttribute('aria-label', `Trophy road: ${this.s.trophies} of ${NEXT_ARENA_AT} to unlock ${ARENAS.neon.name}`);
    // battle row: deck shortcut, Battle, game modes
    const row = el('div', 'cc-battlerow');
    const deckBtn = el('button', 'cc-deckbtn');
    deckBtn.type = 'button';
    deckBtn.setAttribute('aria-label', 'Deck');
    const first = this.s.deck[0];
    const art = cardArt(first);
    deckBtn.innerHTML = `${art ? `<img src="${art}" alt="">` : ''}<span class="lv">1</span>`;
    deckBtn.addEventListener('click', () => { this.cb.tab(); this.go('cards'); });
    const diffName = this.s.difficulty[0].toUpperCase() + this.s.difficulty.slice(1);
    const battle = button(`Battle<div class="sub">${ICON.swords}vs Bot · ${diffName}</div>`, 'sun cc-battlebtn', () => { this.cb.click(); this.cb.start(this.s.difficulty); });
    battle.setAttribute('aria-label', 'Battle vs Bot');
    const modesBtn = el('button', 'cc-modesbtn', `${ICON.trophy}<span>Modes</span>`);
    modesBtn.type = 'button';
    modesBtn.setAttribute('aria-label', 'Game modes');
    modesBtn.addEventListener('click', () => { this.cb.click(); this.openModes(); });
    row.append(deckBtn, battle, modesBtn);
    stage.appendChild(road); // trophy road sits on the diorama's base, like a plaque
    p.append(head, stage, row);
  }

  // ------------------------------------------------------------ Cards tab

  /** Deck/collection card with its level band and upgrade progress (placeholders until Phase 3). */
  private deckCard(id: CardId, inDeck: boolean): HTMLDivElement {
    const wrap = el('div', 'cc-dcard');
    const c = cardEl(id);
    c.classList.add('lvl');
    c.appendChild(el('span', `lvband ${CARDS[id].kind}`, `Level ${CARD_LEVEL}`)); // band coloured by card type
    wrap.appendChild(c);
    wrap.appendChild(el('div', 'cc-prog', `<span class="ar">${ICON.up}</span><div class="bar"><i style="width:0%"></i><b>0/2</b></div>`));
    if (inDeck && this.swapCard) c.classList.add('wiggle');
    return wrap;
  }

  private buildCards() {
    const p = this.pages.get('cards')!;
    p.innerHTML = '';
    p.insertAdjacentHTML('beforeend', `<div class="cc-header">${ICON.cards}<span>Battle Deck</span></div>`);
    const avg = (this.s.deck.reduce((a, c) => a + CARDS[c].cost, 0) / 8).toFixed(1);
    if (this.swapCard) {
      const tip = el('div', 'cc-tip', `<b>Tap a card in your deck to swap in ${CARDS[this.swapCard].name}.</b>`);
      tip.appendChild(button('Cancel', 'small red', () => { this.swapCard = null; this.buildCards(); }));
      p.append(tip);
    }
    const deckGrid = el('div', 'cc-grid4 cc-deck');
    for (const id of this.s.deck) {
      const w = this.deckCard(id, true);
      w.querySelector('.cc-card')!.addEventListener('click', () => {
        this.cb.click();
        if (this.swapCard) {
          this.s.deck = this.s.deck.map((d) => (d === id ? this.swapCard! : d));
          this.swapCard = null;
          this.cb.settingsChanged(this.s);
          this.buildCards();
        } else this.cardInfo(id, true);
      });
      deckGrid.appendChild(w);
    }
    p.append(deckGrid, el('div', 'cc-avg', `${ICON.drop}<b>${avg}</b><span>Average elixir</span>`));
    p.insertAdjacentHTML('beforeend', ribbon('Collection', 'blue'));
    const collGrid = el('div', 'cc-grid4 cc-collection');
    for (const id of CARD_IDS.filter((c) => !this.s.deck.includes(c))) {
      const w = this.deckCard(id, false);
      const c = w.querySelector('.cc-card')!;
      if (id === this.swapCard) c.classList.add('selected');
      c.addEventListener('click', () => { this.cb.click(); this.cardInfo(id, false); });
      collGrid.appendChild(w);
    }
    p.append(collGrid, el('div', 'cc-foot', `${CARD_IDS.length} of ${CARD_IDS.length} cards found · card levels arrive in a later update`));
  }

  private cardInfo(id: CardId, inDeck: boolean) {
    const def = CARDS[id];
    const u = def.unit, sp = def.spell;
    const stats: Array<[string, string | number]> = u
      ? [['Hitpoints', u.hp], ['Damage', u.damage + (u.count ? ` ×${u.count}` : '')], ['Hit speed', `${u.hitSpeed}s`], [u.speed ? 'Speed' : 'Lifetime', u.speed ? u.speed : `${u.lifetime}s`], ['Range', u.range], ['Targets', u.buildingsOnly ? 'Buildings' : u.targets === 'both' ? 'Air & ground' : u.targets === 'air' ? 'Air' : 'Ground']]
      : [['Radius', sp!.radius], ...(sp!.damage ? [['Damage', sp!.damage] as [string, number]] : [])];
    const box = el('div', 'box');
    const top = el('div', 'cc-info');
    top.appendChild(cardEl(id));
    const txt = el('div');
    txt.innerHTML = `<h2>${def.name}</h2><p>${def.description}</p><div class="cc-stats">${stats.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}</div>`;
    top.appendChild(txt);
    box.appendChild(top);
    const mods = el('div', 'cc-mods');
    mods.innerHTML = '<b>Chaos upgrades this card can roll:</b>' + def.modifiers.map((m) => `<div class="${m.rarity}"><b>${m.name}</b> (${m.rarity}): ${m.description}</div>`).join('');
    box.appendChild(mods);
    const row = el('div', 'cc-row');
    row.style.marginTop = '12px';
    if (!inDeck) row.appendChild(button('Use', 'green', () => { this.swapCard = id; this.closeSheet(); this.buildCards(); }));
    row.appendChild(button('Close', 'small', () => this.closeSheet()));
    box.appendChild(row);
    this.openSheet(box, `${def.name} info`);
  }

  // ------------------------------------------------------------ Shop

  private buildShop() {
    const p = this.pages.get('shop')!;
    p.innerHTML = '';
    const art = (id: CardId) => cardArt(id) ?? '';
    p.insertAdjacentHTML('beforeend', `${ribbon('Daily Deals')}<div class="cc-subline">New deals every day · ${soon()}</div>`);
    const deals = el('div', 'cc-deals');
    deals.innerHTML = `
      <div class="cc-deal free"><div class="t">Pouch of Coins</div><div class="pic">${ICON.bag}<b>500</b></div><div class="price">FREE!</div></div>
      <div class="cc-deal"><div class="t">Scrap Bot<small class="common">Common</small></div><div class="pic card"><img src="${art('scrapBot')}" alt=""><b>x10</b></div><div class="cc-prog"><span class="ar">${ICON.up}</span><div class="bar"><i style="width:0%"></i><b>0/2</b></div></div><div class="price">100 ${ICON.coin}</div></div>
      <div class="cc-deal"><div class="t">Mech Titan<small class="rare">Rare</small></div><div class="pic card"><img src="${art('mechTitan')}" alt=""><b>x2</b></div><div class="cc-prog"><span class="ar">${ICON.up}</span><div class="bar"><i style="width:0%"></i><b>0/2</b></div></div><div class="price">250 ${ICON.coin}</div></div>`;
    p.appendChild(deals);
    p.insertAdjacentHTML('beforeend', `${ribbon('Special Offer!')}<div class="cc-subline">Ends in: 6d 15h · ${soon()}</div>`);
    const offer = el('div', 'cc-offerpanel');
    offer.innerHTML = `<div class="items">
      <div class="it gold">${ICON.coin}<b>2000</b></div><div class="it gold">${ICON.gem}<b>50</b></div>
      ${(['raptorRider', 'gooMonster', 'hacker', 'laserDrone'] as CardId[]).map((c) => `<div class="it"><img src="${art(c)}" alt=""><b>x20</b></div>`).join('')}
      </div><div class="buy">${soon('Shop opens in Phase 3')}</div>`;
    p.appendChild(offer);
  }

  // ------------------------------------------------------------ Friends (social)

  private buildFriends() {
    const p = this.pages.get('friends')!;
    p.innerHTML = '';
    const board = el('div', 'cc-board');
    board.innerHTML = `<div class="b">${ICON.shield}<span>2v2</span></div><div class="b">${ICON.swords}<span>Clubs</span></div><div class="b">${ICON.chat}<span>Chat</span></div>`;
    p.appendChild(board);
    const panel = el('div', 'cc-social');
    // reference layout: title bar with small tool buttons, a darker inset list, action buttons at the bottom
    panel.innerHTML = `<div class="hd"><span>Friends</span>${soon()}<span class="tools"><i aria-hidden="true">${ICON.up}</i></span></div>
      <div class="inset">
      <div class="sec">Online</div><div class="empty">Invite friends to battle them here.</div>
      <div class="sec">Leaderboard</div>
      ${BOT_FRIENDS.map(([n, t], i) => `<div class="row"><span class="av">${ICON.user}</span><div class="who"><b>${n} Bot</b><small>${i === 0 ? 'Practice partner' : 'Bot'}</small></div><div class="tro">${ICON.trophy}<b>${t}</b></div></div>`).join('')}
      <div class="row me"><span class="av">${ICON.user}</span><div class="who"><b>${this.s.name}</b><small>You</small></div><div class="tro">${ICON.trophy}<b>${this.s.trophies}</b></div></div>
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
    const p = this.pages.get('events')!;
    p.innerHTML = '';
    p.insertAdjacentHTML('beforeend', `${ribbon('Events')}<div class="cc-subline">Special challenges with wild rules · ${soon()}</div>`);
    for (const [t, d, c] of [['Double Chaos', 'Chaos upgrades every 20 seconds', 'purple'], ['Swarm Party', 'Every deck gets the Alien Swarm', 'green'], ['Titan Clash', 'Start with 10 elixir', 'blue']]) {
      p.insertAdjacentHTML('beforeend', `<div class="cc-ticket ${c} locked"><div class="main"><div class="t">${t}</div><div class="d">${d}</div></div><div class="stub">${ICON.lock}</div></div>`);
    }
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
    // Trophy road vs bot with difficulty
    const tr = el('div', 'cc-ticket blue');
    tr.innerHTML = `<div class="main"><div class="t">Battle vs Bot</div><div class="d">${ICON.trophy}<b>${this.s.trophies}</b> · win +30, lose -20</div></div><div class="stub">${ICON.trophy}</div>`;
    const diff = el('div', 'cc-diff');
    diff.setAttribute('role', 'group');
    diff.setAttribute('aria-label', 'Bot difficulty');
    for (const lvl of ['easy', 'normal', 'hard'] as Difficulty[]) {
      const b = el('button', '', lvl[0].toUpperCase() + lvl.slice(1));
      b.type = 'button';
      b.dataset.difficulty = lvl;
      b.setAttribute('aria-pressed', String(lvl === this.s.difficulty));
      b.addEventListener('click', () => {
        this.cb.click();
        this.s.difficulty = lvl;
        this.cb.settingsChanged(this.s);
        for (const x of diff.children) x.setAttribute('aria-pressed', String(x === b));
        this.buildBattle();
      });
      diff.appendChild(b);
    }
    tr.querySelector('.main')!.appendChild(diff);
    list.appendChild(tr);
    for (const [t, d] of [['1v1 Friends', 'Challenge a friend'], ['2v2 Friends', 'Team up with a friend']]) {
      const b = el('div', 'cc-ticket purple locked');
      b.innerHTML = `<div class="main"><div class="t">${t}</div><div class="d">${d} · ${soon()}</div></div><div class="stub">${ICON.friends}</div>`;
      b.setAttribute('aria-label', `${t} (coming soon)`);
      list.appendChild(b);
    }
    list.insertAdjacentHTML('beforeend', '<div class="cc-divider"><span>Competitive Modes</span></div>');
    list.insertAdjacentHTML('beforeend', `<div class="cc-ticket dark locked"><div class="main center"><div class="t">Ranked</div><div class="d">Unlocks at 1000 trophies</div></div><div class="stub">${ICON.lock}</div></div>`);
    m.appendChild(list);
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
    box.appendChild(el('div', 'cc-setting', `<span>Arena</span><span style="font-size:14px">${ARENAS.sunny.name} · <span style="opacity:.6">${ARENAS.neon.name} (locked)</span></span>`));
    box.appendChild(el('p', '', '<small>Auto picks Low graphics on phones and older devices (simpler models, no glow, smoother).</small>'));
    const row = el('div', 'cc-row');
    row.appendChild(button('Done', 'green', () => this.closeSheet()));
    box.appendChild(row);
    this.openSheet(box, 'Settings');
  }

  // ------------------------------------------------------------ results

  showResults(result: MatchResult, sim: Simulation, me: Team, names: [string, string], trophyDelta: number, onAgain: () => void, onMenu: () => void) {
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
    d.append(el('div', 'cc-trophy outline', `${ICON.trophy.replace('<svg', '<svg width="28" height="28" style="vertical-align:-5px"')} ${trophyDelta >= 0 ? '+' : ''}${trophyDelta}`));
    const p = sim.players[me];
    const mods = Object.values(p.mods).flat().length;
    d.append(el('div', 'stat', `Cards played: ${p.cardsPlayed} · Elixir spent: ${p.energySpent} · Chaos upgrades: ${mods} · Time: ${Math.floor(result.tick / 20 / 60)}:${String(Math.floor(result.tick / 20) % 60).padStart(2, '0')}`));
    const row = el('div', 'cc-row');
    row.append(button('Play again', 'sun', onAgain), button('OK', 'green', onMenu));
    d.append(row);
    this.show('results');
  }
}
