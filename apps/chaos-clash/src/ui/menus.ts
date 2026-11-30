// Menu screens: main menu, difficulty, deck builder, settings, results.
import { CARD_IDS, CARDS, type CardId, type Difficulty, type MatchResult, type Simulation, type Team } from '@games/chaos-core';
import type { Settings } from '../settings';
import { cardEl } from './hud';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

function button(label: string, cls: string, onClick: () => void, extra?: string): HTMLButtonElement {
  const b = el('button', `cc-btn ${cls}`, label + (extra ?? ''));
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

export interface MenuCallbacks {
  start(difficulty: Difficulty): void;
  settingsChanged(s: Settings): void;
  click(): void;
}

export class Menus {
  readonly main = el('div', 'cc-screen');
  readonly difficulty = el('div', 'cc-screen');
  readonly deck = el('div', 'cc-screen');
  readonly settings = el('div', 'cc-screen');
  readonly results = el('div', 'cc-screen cc-result');
  private all: HTMLDivElement[];

  constructor(parent: HTMLElement, private s: Settings, private cb: MenuCallbacks) {
    this.all = [this.main, this.difficulty, this.deck, this.settings, this.results];
    for (const sc of this.all) { sc.hidden = true; parent.appendChild(sc); }
    this.buildMain();
    this.buildDifficulty();
    this.buildSettings();
  }

  show(which: 'main' | 'difficulty' | 'deck' | 'settings' | 'results' | null) {
    for (const sc of this.all) sc.hidden = true;
    if (which === 'deck') this.buildDeck();
    if (which) this[which].hidden = false;
    this.current = which;
  }
  current: string | null = null;

  private buildMain() {
    const m = this.main;
    m.innerHTML = '';
    m.append(el('h1', 'cc-title', 'CHAOS<br>CLASH'), el('p', 'cc-sub', 'Neon rooftop battles. Every 45 seconds, chaos upgrades your cards.'));
    m.append(
      button('▶ Play vs Bot', 'primary', () => { this.cb.click(); this.show('difficulty'); }),
      button('🃏 Deck', '', () => { this.cb.click(); this.show('deck'); }),
      button('⚙ Settings', '', () => { this.cb.click(); this.show('settings'); }),
    );
    const soon = el('div', 'cc-row');
    const b1 = button('1v1 Friends', 'small', () => undefined, '<span class="cc-soon">COMING SOON</span>');
    const b2 = button('2v2 Friends', 'small', () => undefined, '<span class="cc-soon">COMING SOON</span>');
    b1.disabled = b2.disabled = true;
    soon.append(b1, b2);
    m.append(soon);
  }

  private buildDifficulty() {
    const d = this.difficulty;
    d.append(el('h2', '', 'Choose your opponent'));
    const info: Record<Difficulty, string> = {
      easy: 'Slow reactions, plays loosely. Good for learning.',
      normal: 'Defends, builds pushes, uses spells on groups.',
      hard: 'Fast, patient defence, punishes mistakes. Same rules as you.',
    };
    for (const lvl of ['easy', 'normal', 'hard'] as Difficulty[]) {
      const b = button(lvl === 'easy' ? '🙂 Easy' : lvl === 'normal' ? '😠 Normal' : '💀 Hard', lvl === this.s.difficulty ? 'primary' : '', () => {
        this.cb.click();
        this.s.difficulty = lvl;
        this.cb.settingsChanged(this.s);
        this.cb.start(lvl);
      });
      b.dataset.difficulty = lvl;
      d.append(b, el('p', 'cc-sub', info[lvl]));
    }
    d.append(button('← Back', 'small', () => { this.cb.click(); this.show('main'); }));
  }

  private buildDeck() {
    const d = this.deck;
    d.innerHTML = '';
    d.style.justifyContent = 'flex-start';
    const selected = new Set<CardId>(this.s.deck);
    const head = el('h2', '', '');
    const info = el('div', 'cc-cardinfo cc-panel', 'Tap a card to add or remove it. Your deck needs exactly 8 cards.');
    const grid = el('div', 'cc-deckgrid');
    const save = button('Save deck', 'primary', () => {
      if (selected.size !== 8) return;
      this.cb.click();
      this.s.deck = CARD_IDS.filter((c) => selected.has(c));
      this.cb.settingsChanged(this.s);
      this.show('main');
    });
    const refresh = () => {
      head.textContent = `Your deck: ${selected.size}/8`;
      save.disabled = selected.size !== 8;
      for (const c of grid.querySelectorAll<HTMLDivElement>('.cc-card')) c.classList.toggle('in', selected.has(c.dataset.card as CardId));
    };
    for (const id of CARD_IDS) {
      const c = cardEl(id);
      c.addEventListener('click', () => {
        this.cb.click();
        if (selected.has(id)) selected.delete(id);
        else if (selected.size < 8) selected.add(id);
        const def = CARDS[id];
        const u = def.unit;
        const stats = u ? `HP ${u.hp} · dmg ${u.damage}${u.count ? ` ×${u.count}` : ''} · ${u.speed ? `speed ${u.speed}` : `lasts ${u.lifetime}s`} · hits ${u.buildingsOnly ? 'buildings only' : u.targets}` : `radius ${def.spell!.radius}${def.spell!.damage ? ` · dmg ${def.spell!.damage}` : ''}`;
        info.innerHTML = `<b>${def.icon} ${def.name}</b> (${def.cost} energy) - ${def.description}<br><small>${stats}</small><br>` +
          def.modifiers.map((m) => `<span class="r-${m.rarity}">● ${m.name}</span>: ${m.description}`).join('<br>');
        refresh();
      });
      grid.appendChild(c);
    }
    refresh();
    const row = el('div', 'cc-row');
    row.append(button('← Back', 'small', () => { this.cb.click(); this.show('main'); }), save);
    d.append(head, grid, info, row);
  }

  private buildSettings() {
    const d = this.settings;
    d.innerHTML = '';
    d.append(el('h2', '', 'Settings'));
    const panel = el('div', 'cc-panel');
    const seg = (label: string, options: Array<[string, string]>, get: () => string, set: (v: string) => void) => {
      const row = el('div', 'cc-setting', `<span>${label}</span>`);
      const g = el('div', 'cc-seg');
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
      panel.appendChild(row);
    };
    seg('Sound', [['on', 'On'], ['off', 'Off']], () => (this.s.sound ? 'on' : 'off'), (v) => { this.s.sound = v === 'on'; });
    seg('Music', [['on', 'On'], ['off', 'Off']], () => (this.s.music ? 'on' : 'off'), (v) => { this.s.music = v === 'on'; });
    seg('Quality', [['auto', 'Auto'], ['low', 'Low'], ['high', 'High']], () => this.s.quality, (v) => { this.s.quality = v as Settings['quality']; });
    panel.appendChild(el('p', 'cc-sub', 'Auto picks Low on phones and older devices. Low = fewer effects, smoother.'));
    d.append(panel, button('← Back', 'small', () => { this.cb.click(); this.show('main'); }));
  }

  showResults(result: MatchResult, sim: Simulation, me: Team, onAgain: () => void, onMenu: () => void) {
    const d = this.results;
    d.innerHTML = '';
    const win = result.winner === me, draw = result.winner === null;
    d.append(el('h2', win ? 'win' : draw ? 'draw' : 'lose', win ? 'VICTORY' : draw ? 'DRAW' : 'DEFEAT'));
    const why = { 'main tower': 'Main tower destroyed!', 'more towers': 'More towers destroyed at time-up', 'overtime tower': 'First tower in overtime', draw: 'Nobody broke through' }[result.reason];
    d.append(el('p', 'cc-sub', why));
    const stars = (n: number, color: string) => `<div class="big-stars">${[0, 1, 2].map((i) => `<span style="color:${i < n ? color : '#3a355c'};${i < n ? `text-shadow:0 0 14px ${color}` : ''}">★</span>`).join('')}</div>`;
    const vs = el('div', 'vs');
    vs.innerHTML = `<div>You${stars(result.stars[me], '#2f9bff')}</div><div>vs</div><div>Bot${stars(result.stars[me === 0 ? 1 : 0], '#ff2f5f')}</div>`;
    d.append(vs);
    const p = sim.players[me];
    const mods = Object.values(p.mods).flat().length;
    d.append(el('p', 'stat', `Cards played: ${p.cardsPlayed} · Energy spent: ${p.energySpent} · Chaos upgrades: ${mods} · Time: ${Math.floor(result.tick / 20 / 60)}:${String(Math.floor(result.tick / 20) % 60).padStart(2, '0')}`));
    d.append(button('↻ Play again', 'primary', onAgain), button('Main menu', '', onMenu));
    this.show('results');
  }
}
