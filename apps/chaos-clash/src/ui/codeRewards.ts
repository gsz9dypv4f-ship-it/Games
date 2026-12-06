import type { Sfx } from '../audio';
// The "Code redeemed!" popup: lists exactly what a secret code gave, one line at a time
// (coins, gems, chests, cards with their copies, unlocks saved for later), then on
// "Collect!" the coins and gems fly to the top bar and any chest that had no free slot
// opens straight away.
import { CARDS, CHESTS, pendingName, type Granted } from '@games/chaos-core';
import { button, el } from './dom';
import { chestSvg, flyCurrency, openChestSequence } from './economyUi';
import { cardEl } from './hud';
import { infoOnTap } from './cardInfo';
import { ICON } from './icons';

const fmt = (n: number) => n.toLocaleString('en-US');

export function showCodeRewards(parent: HTMLElement, g: Granted, sound: (n: Sfx) => void, done: () => void) {
  // a code that's just one chest to open now (the instant Chaos Chest): straight to the chest opening
  if (g.chestsOpened.length === 1 && !g.coins && !g.gems && !g.cards.length && !g.chestsToSlots.length && !g.pending.length) {
    sound('win');
    openChestSequence(parent, g.chestsOpened[0].kind, g.chestsOpened[0].reward, sound, done);
    return;
  }
  const root = el('div', 'cc-coderewards');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Code redeemed');
  const box = el('div', 'box');
  box.append(el('h2', '', 'Code redeemed!'));
  const list = el('div', 'list');
  const line = (html: string, cls = '') => { const d = el('div', `item ${cls}`, html); d.style.animationDelay = `${0.15 + list.children.length * 0.12}s`; list.appendChild(d); return d; };
  const coinLine = g.coins ? line(`<span class="ic">${ICON.coin}</span><b>+${fmt(g.coins)}</b> coins`, 'coin') : null;
  const gemLine = g.gems ? line(`<span class="ic">${ICON.gem}</span><b>+${fmt(g.gems)}</b> gems`, 'gem') : null;
  const slotted = new Map<string, number>();
  for (const k of g.chestsToSlots) slotted.set(k, (slotted.get(k) ?? 0) + 1);
  for (const [k, n] of slotted) line(`<span class="ic chest">${chestSvg(k as never)}</span><b>${n} × ${CHESTS[k as keyof typeof CHESTS].name}</b><small>added to your chest slots</small>`);
  if (g.chestsOpened.length) line(`<span class="ic chest">${chestSvg(g.chestsOpened[0].kind)}</span><b>${g.chestsOpened.length} × ${CHESTS[g.chestsOpened[0].kind].name}</b><small>${g.chestsToSlots.length ? 'no free slot: opening now!' : 'opening now!'}</small>`);
  if (g.cards.length) {
    const many = g.cards.length > 3;
    const row = line(many ? `<b>${g.cards.length} new cards unlocked</b>` : '', 'cards');
    const grid = el('div', `grid${many ? ' many' : ''}`);
    for (const c of g.cards) {
      const w = el('div', 'cardw');
      w.appendChild(cardEl(c.card));
      infoOnTap(w, c.card);
      w.appendChild(el('span', 'cnt', c.isNew ? (c.count ? `NEW + ×${fmt(c.count)}` : 'NEW') : `×${fmt(c.count)}`));
      if (!many) w.appendChild(el('span', 'nm', CARDS[c.card].name));
      grid.appendChild(w);
    }
    row.appendChild(grid);
  }
  for (const id of g.pending) line(`<span class="ic">${ICON.star}</span><b>${pendingName(id)} is coming soon</b><small>your unlock is saved and arrives with the update</small>`, 'pending');
  box.appendChild(list);
  const row = el('div', 'cc-row');
  const collect = button('Collect!', 'sun', () => {
    sound('pick');
    if (coinLine) flyCurrency(parent, coinLine, 'coin', 10);
    if (gemLine) flyCurrency(parent, gemLine, 'gem', 10);
    root.classList.add('out');
    setTimeout(() => {
      root.remove();
      // chests that had no free slot open right away, one after another
      const next = (i: number) => {
        const c = g.chestsOpened[i];
        if (!c) { done(); return; }
        openChestSequence(parent, c.kind, c.reward, sound, () => next(i + 1));
      };
      next(0);
    }, 280);
  });
  row.appendChild(collect);
  box.appendChild(row);
  root.appendChild(box);
  parent.appendChild(root);
  sound('win');
  // focus after this key press / tap has finished, so the Enter that submitted a code can't also collect
  setTimeout(() => collect.focus(), 250);
}
