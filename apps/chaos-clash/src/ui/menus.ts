// Main menu (bottom tab bar: Shop, Cards, Battle, Events, Friends), the
// card info / settings sheets and the results screen.
import { CARD_IDS, CARDS, type CardId, type Difficulty, type MatchResult, type Simulation, type Team } from '@games/chaos-core';
import { ARENAS } from '../render/world';
import { levelFor, type Settings } from '../settings';
import { cardEl, el } from './hud';
import { ICON } from './icons';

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
  { id: 'events', label: 'Events', icon: ICON.events },
  { id: 'friends', label: 'Friends', icon: ICON.friends },
] as const;
type TabId = (typeof TABS)[number]['id'];

function button(html: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `cc-btn ${cls}`, html);
  b.type = 'button';
  b.addEventListener('click', onClick);
  b.addEventListener('pointerdown', () => { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); });
  return b;
}

export class Menus {
  readonly menu = el('div', 'cc-menu');
  readonly results = el('div', 'cc-results');
  private sheet = el('div', 'cc-sheet');
  private track = el('div', 'cc-track');
  private tabButtons = new Map<TabId, HTMLButtonElement>();
  private pages = new Map<TabId, HTMLDivElement>();
  private tab: TabId = 'battle';
  private trophyEls: HTMLElement[] = [];
  private swapCard: CardId | null = null;
  current: string | null = null;

  constructor(parent: HTMLElement, private s: Settings, private cb: MenuCallbacks) {
    this.results.hidden = true;
    this.sheet.hidden = true;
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
      const b = el('button', `cc-tab ${t.id}`, `${t.id === 'battle' ? `<span class="ico">${t.icon}</span>` : t.icon}<span>${t.label}</span>`);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', `${t.label} tab`);
      b.addEventListener('click', () => { this.cb.tab(); this.go(t.id); });
      this.tabButtons.set(t.id, b);
      bar.appendChild(b);
    }
    this.menu.append(pagesBox, bar);
    this.swipe(pagesBox);
    this.buildBattle();
    this.buildCards();
    this.buildSoon('shop', ICON.shop, 'Shop', 'Card packs, skins and emotes will show up here in a later update.');
    this.buildSoon('events', ICON.events, 'Events', 'Special challenges with wild rules are on the way.');
    this.buildFriends();
    this.go('battle', false);
  }

  show(which: 'main' | 'results' | null) {
    this.menu.hidden = which !== 'main';
    this.results.hidden = which !== 'results';
    if (which !== 'main') this.closeSheet();
    if (which === 'main') { this.refreshTrophies(); this.buildCards(); }
    this.current = which;
  }

  /** Whether the menu is showing its Battle tab (3D arena in the background). */
  get onBattleTab() { return this.current === 'main' && this.tab === 'battle'; }

  go(tab: TabId, animate = true) {
    this.tab = tab;
    const i = TABS.findIndex((t) => t.id === tab);
    this.track.style.transition = animate ? '' : 'none';
    this.track.style.transform = `translateX(${-i * 20}%)`;
    for (const [id, b] of this.tabButtons) b.setAttribute('aria-selected', String(id === tab));
    for (const [id, p] of this.pages) p.setAttribute('aria-hidden', String(id !== tab));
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

  // ------------------------------------------------------------ Battle tab

  private topBar(): HTMLDivElement {
    const top = el('div', 'cc-topbar');
    const player = el('div', 'cc-player');
    const lvl = el('div', 'cc-lvl', String(levelFor(this.s.trophies)));
    player.append(lvl, el('div', 't', this.s.name));
    const trophies = el('div', 'cc-pill');
    trophies.setAttribute('aria-label', 'Trophies');
    const n = el('span', '', String(this.s.trophies));
    trophies.innerHTML = ICON.trophy;
    trophies.appendChild(n);
    this.trophyEls.push(n, lvl);
    const gear = el('button', 'cc-iconbtn', ICON.gear);
    gear.type = 'button';
    gear.setAttribute('aria-label', 'Settings');
    gear.addEventListener('click', () => { this.cb.click(); this.openSettings(); });
    top.append(player, trophies, gear);
    return top;
  }

  private refreshTrophies() {
    for (let i = 0; i < this.trophyEls.length; i += 2) {
      this.trophyEls[i].textContent = String(this.s.trophies);
      this.trophyEls[i + 1].textContent = String(levelFor(this.s.trophies));
    }
  }

  private buildBattle() {
    const p = this.pages.get('battle')!;
    p.innerHTML = '';
    this.trophyEls = [];
    p.appendChild(this.topBar());
    const arena = el('div', 'cc-arena-name', `<div class="t outline">${ARENAS.sunny.name}</div><div class="sub">Arena 1 · ${ICON.lock.replace('<svg', '<svg width="12" height="12" style="vertical-align:-1px"')} ${ARENAS.neon.name} unlocks later</div>`);
    const diff = el('div', 'cc-diff');
    diff.setAttribute('role', 'group');
    diff.setAttribute('aria-label', 'Bot difficulty');
    const battle = button('Battle<div style="font-family:var(--body);font-size:13px;margin-top:-2px">vs Bot</div>', 'sun cc-battlebtn', () => { this.cb.click(); this.cb.start(this.s.difficulty); });
    battle.setAttribute('aria-label', 'Battle vs Bot');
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
      });
      diff.appendChild(b);
    }
    const friends = el('div', 'cc-friends');
    for (const label of ['1v1 Friends', '2v2 Friends']) {
      const b = button(`${label}<span class="cc-soon">SOON</span>`, 'small', () => undefined);
      b.disabled = true;
      b.setAttribute('aria-label', `${label} (coming soon)`);
      friends.appendChild(b);
    }
    const chests = el('div', 'cc-chests');
    chests.setAttribute('aria-label', 'Chest slots (coming in a later update)');
    for (let i = 0; i < 4; i++) chests.appendChild(el('div', 'cc-chest', `${ICON.chest}<span>Chest slot</span>`));
    p.append(arena, diff, battle, friends, chests);
  }

  // ------------------------------------------------------------ Cards tab

  private buildCards() {
    const p = this.pages.get('cards')!;
    p.innerHTML = '';
    p.appendChild(el('div', 't outline', '<span style="font-size:28px">Cards</span>'));
    const avg = (this.s.deck.reduce((a, c) => a + CARDS[c].cost, 0) / 8).toFixed(1);
    const deckBox = el('div', 'cc-section');
    deckBox.innerHTML = `<h3>Battle deck <small>Average elixir: ${avg}</small></h3>`;
    const deckGrid = el('div', 'cc-grid4 cc-deck');
    for (const id of this.s.deck) {
      const c = cardEl(id);
      c.classList.add('in-deck');
      if (this.swapCard) c.classList.add('wiggle');
      c.addEventListener('click', () => {
        this.cb.click();
        if (this.swapCard) {
          this.s.deck = this.s.deck.map((d) => (d === id ? this.swapCard! : d));
          this.swapCard = null;
          this.cb.settingsChanged(this.s);
          this.buildCards();
        } else this.cardInfo(id, true);
      });
      deckGrid.appendChild(c);
    }
    deckBox.appendChild(deckGrid);
    const rest = CARD_IDS.filter((c) => !this.s.deck.includes(c));
    const coll = el('div', 'cc-section');
    coll.innerHTML = `<h3>Collection <small>${CARD_IDS.length} cards</small></h3>`;
    const collGrid = el('div', 'cc-grid4 cc-collection');
    for (const id of rest) {
      const c = cardEl(id);
      if (id === this.swapCard) c.classList.add('selected');
      c.addEventListener('click', () => { this.cb.click(); this.cardInfo(id, false); });
      collGrid.appendChild(c);
    }
    coll.appendChild(collGrid);
    if (this.swapCard) {
      const tip = el('div', 'cc-section', `<b>Tap a card in your deck to swap in ${CARDS[this.swapCard].name}.</b>`);
      tip.appendChild(button('Cancel', 'small red', () => { this.swapCard = null; this.buildCards(); }));
      tip.style.display = 'flex'; tip.style.alignItems = 'center'; tip.style.justifyContent = 'space-between'; tip.style.gap = '8px';
      p.append(tip);
    }
    p.append(deckBox, coll);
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

  // ------------------------------------------------------------ other tabs

  private buildSoon(tab: TabId, icon: string, title: string, text: string) {
    const p = this.pages.get(tab)!;
    p.innerHTML = '';
    const s = el('div', 'cc-soonpage', `${icon}<div class="t outline">${title}</div><span class="cc-soon" style="font-size:14px">COMING SOON</span><p>${text}</p>`);
    p.appendChild(s);
  }

  private buildFriends() {
    this.buildSoon('friends', ICON.friends, 'Friends', 'Battle your friends 1v1 or team up 2v2. Coming in a later update.');
    const p = this.pages.get('friends')!.firstElementChild!;
    const row = el('div', 'cc-friends');
    for (const label of ['1v1 Friends', '2v2 Friends']) {
      const b = button(`${label}<span class="cc-soon">SOON</span>`, 'small', () => undefined);
      b.disabled = true;
      row.appendChild(b);
    }
    p.appendChild(row);
  }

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
    const arenaRow = el('div', 'cc-setting', `<span>Arena</span><span style="font-size:14px">${ARENAS.sunny.name} · <span style="opacity:.6">${ARENAS.neon.name} (locked)</span></span>`);
    box.appendChild(arenaRow);
    box.appendChild(el('p', '', '<small>Auto picks Low graphics on phones and older devices (fewer effects, no shadows, smoother).</small>'));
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
    const tro = el('div', 'cc-trophy outline', `${ICON.trophy.replace('<svg', '<svg width="28" height="28" style="vertical-align:-5px"')} ${trophyDelta >= 0 ? '+' : ''}${trophyDelta}`);
    d.append(tro);
    const p = sim.players[me];
    const mods = Object.values(p.mods).flat().length;
    d.append(el('div', 'stat', `Cards played: ${p.cardsPlayed} · Elixir spent: ${p.energySpent} · Chaos upgrades: ${mods} · Time: ${Math.floor(result.tick / 20 / 60)}:${String(Math.floor(result.tick / 20) % 60).padStart(2, '0')}`));
    const row = el('div', 'cc-row');
    row.append(button('Play again', 'sun', onAgain), button('OK', 'green', onMenu));
    d.append(row);
    this.show('results');
  }
}
