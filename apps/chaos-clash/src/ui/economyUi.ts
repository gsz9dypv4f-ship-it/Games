import { emoteById } from './emotes';
import { arenaRoadArt, rewardRoadArt, roadPicture } from './roadArt';
// Economy screens: chest pictures, the chest-opening sequence, the trophy road,
// daily quests + achievements, toasts and tab badges. Rules come from
// @games/chaos-core (economy.ts); this file only draws them.
import {
  ACHIEVEMENTS, achievementProgress, ARENAS, CARDS, CHESTS, COSMETICS, msToReset, questDef, questProgress, RARITY, TROPHY_ROAD,
  type ChestKind, type ChestReward, type Profile, type RoadReward,
} from '@games/chaos-core';
import { cardEl } from './hud';
import { infoOnTap } from './cardInfo';
import { el } from './dom';
import { CHEV, ICON } from './icons';
import { astraHero } from './astraArt';
import { chestUrl, COIN, GEM } from './kit';
import type { Sfx } from '../audio';

// ------------------------------------------------------------------ chest art

const chestOpenSounds: Record<ChestKind, Sfx> = {
  wooden: 'chestOpenWooden', silver: 'chestOpenSilver', gold: 'chestOpenGold',
  legendary: 'chestOpenLegendary', chaos: 'chestOpenChaos',
};

/** 3D chest pictures (render/icons3d.ts), once rendered: closed + the lid opening frame by frame.
 *  Only the chest-opening stage uses them; everywhere else shows Astra's chest art. */
const chest3d: Partial<Record<ChestKind, { closed: string; open: string[] }>> = {};
export function useChests3d(c: Partial<Record<ChestKind, { closed: string; open: string[] }>>) { Object.assign(chest3d, c); }
export const chestFrames = (kind: ChestKind) => chest3d[kind]?.open ?? null;
const chestPic = (kind: ChestKind, url: string) => `<svg viewBox="0 0 64 60" class="cc-chest-svg ${kind} c3d" aria-hidden="true"><image href="${url}" x="-2" y="-3" width="68" height="64"/></svg>`;

/** Astra's chest art (props/chests) as a small picture: chest slots, shop, rewards, road */
export function chestSvg(kind: ChestKind, open = false): string {
  return `<svg viewBox="0 0 64 60" class="cc-chest-svg ${kind} art" aria-hidden="true"><image href="${chestUrl(kind, open)}" x="-4" y="-6" width="72" height="72"/></svg>`;
}

/** the chest on the opening stage: the 3D chest once rendered, else Astra's picture */
const chestStage = (kind: ChestKind) => (chest3d[kind] ? chestPic(kind, chest3d[kind]!.closed) : chestSvg(kind));

export const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : m > 0 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
};

// ------------------------------------------------------------------ small helpers

export function toast(parent: HTMLElement, html: string, cls = '') {
  const t = el('div', `cc-toast ${cls}`, html);
  t.setAttribute('role', 'status');
  parent.appendChild(t);
  setTimeout(() => t.classList.add('out'), 1900);
  setTimeout(() => t.remove(), 2400);
}

export function setBadge(target: HTMLElement, n: number) {
  let b = target.querySelector(':scope > .cc-badge') as HTMLElement | null;
  if (n <= 0) { b?.remove(); return; }
  if (!b) { b = el('span', 'cc-badge'); target.appendChild(b); }
  b.textContent = n > 9 ? '9+' : String(n);
}

const rewardHtml = (r: RoadReward): { icon: string; text: string } => {
  if (r.type === 'coins') return { icon: ICON.coin, text: `${r.amount} coins` };
  if (r.type === 'gems') return { icon: ICON.gem, text: `${r.amount} gems` };
  if (r.type === 'chest') return { icon: chestSvg(r.chest), text: CHESTS[r.chest].name };
  if (r.type === 'arena') return { icon: ICON.flag, text: `${ARENAS[r.arena].name} unlocked` };
  const c = COSMETICS.find((x) => x.id === r.id)!;
  if (c.kind === 'emote') return { icon: emoteById(c.id).svg, text: `Emote: ${c.name}` };
  if (c.kind === 'badge') return { icon: `<svg viewBox="0 0 24 24"><path d="M12 2 21 6v7c0 4-5 8-9 10-4-2-9-6-9-10V6Z" fill="${c.colors[0]}" stroke="#17203a" stroke-width="1.8"/><path d="m8 12 4-5 4 5-4 5z" fill="${c.colors[1]}"/></svg>`, text: `Badge: ${c.name}` };
  return { icon: c.kind === 'towerSkin' ? `<svg viewBox="0 0 24 24"><path d="M6 21h12l-1-9H7z" fill="${c.colors[0]}" stroke="#17203a" stroke-width="1.8"/><path d="M8 12V5h2v2h4V5h2v7" fill="${c.colors[1]}" stroke="#17203a" stroke-width="1.8" stroke-linejoin="round"/></svg>` : `<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2" fill="${c.colors[0]}" stroke="#17203a" stroke-width="1.8"/><path d="M12 7l2 4-2 4-2-4z" fill="${c.colors[1]}"/></svg>`, text: `${c.kind === 'towerSkin' ? 'Tower skin' : 'Card back'}: ${c.name}` };
};

// ------------------------------------------------------------------ chest opening

/**
 * Full-screen chest opening: the chest drops in and bounces, tap to open (lid
 * pops, flash), then coins, gems and each card stack fly out one by one with a
 * rarity reveal; ends on a summary of everything.
 */
export function openChestSequence(parent: HTMLElement, kind: ChestKind | null, reward: ChestReward, sound: (n: Sfx) => void, done: () => void, title?: string) {
  const root = el('div', `cc-chestopen ${kind ?? 'cards'}`);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', kind ? `${CHESTS[kind].name} opening` : `${title ?? 'Rewards'}`);
  const stage = el('div', 'stage');
  const chest = el('div', 'chest drop', kind ? chestStage(kind) : '');
  // Astra's rewards targets: eyebrow pill, title + subtitle, the chest / reveal, a "N more" pill,
  // a gold action button and a tap hint (the whole screen still advances on tap)
  const hint = el('div', 'hint', kind ? 'Tap to open' : '');
  const eyebrow = el('div', 'eyebrow', kind ? 'REWARD WORKSHOP' : (title ?? 'REWARDS').toUpperCase());
  const titleEl = el('div', 'title', kind ? CHESTS[kind].name : title ?? '');
  const subEl = el('div', 'subt', kind ? 'Your rewards are inside' : '');
  const counter = el('div', 'left');
  const act = el('button', 'cc-btn sun act', 'Open chest');
  act.type = 'button';
  stage.append(eyebrow, titleEl, subEl, chest, counter, act, hint);
  const setHead = (t: string, sub: string) => { titleEl.textContent = t; subEl.textContent = sub; };
  // Ultra: a spotlight with slowly turning god rays behind the chest
  root.append(el('div', 'rays'), el('div', 'spot'));
  root.appendChild(stage);
  /** a burst of sparks flying out from the chest (CSS only) */
  const burst = (n: number, colors: string[], power = 1) => {
    const b = chest.getBoundingClientRect(), r = root.getBoundingClientRect();
    const cx = b.left + b.width / 2 - r.left, cy = b.top + b.height * 0.35 - r.top;
    for (let k = 0; k < n; k++) {
      const sp = el('div', 'spark');
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5, d = (90 + Math.random() * 170) * power;
      sp.style.left = `${cx}px`; sp.style.top = `${cy}px`;
      sp.style.setProperty('--dx', `${Math.cos(a) * d}px`); sp.style.setProperty('--dy', `${Math.sin(a) * d}px`);
      sp.style.setProperty('--c', colors[k % colors.length]);
      sp.style.animationDelay = `${Math.random() * 0.08}s`;
      root.appendChild(sp);
      setTimeout(() => sp.remove(), 1100);
    }
  };
  const RCOL: Record<string, string[]> = { common: ['#9fd8ff', '#ffffff'], rare: ['#ffb347', '#ffe08a'], epic: ['#d27bff', '#ffffff'], legendary: ['#6ffff0', '#ffe066'], mythic: ['#ff7ae8', '#ffe066'], god: ['#ffe066', '#ffffff'] };
  parent.appendChild(root);
  type Item = { html: string; cls: string; label: string; sub?: string; rarity?: string };
  const items: Item[] = [];
  if (reward.coins) items.push({ html: `<div class="big"><img src="${COIN}" alt=""></div>`, cls: 'coins', label: `+${reward.coins}`, sub: 'Coins' });
  if (reward.gems) items.push({ html: `<div class="big"><img src="${GEM}" alt=""></div>`, cls: 'gems', label: `+${reward.gems}`, sub: 'Gems' });
  for (const s of reward.cards) {
    const d = CARDS[s.card];
    items.push({ html: `<div class="rframe r-${s.rarity}"><span class="tab">${RARITY[s.rarity].name.toUpperCase()}</span><span class="cost">${d.cost}</span><span class="win"><img src="${astraHero(s.card)}" alt=""></span><span class="nm">${d.name}</span><b class="x">x${s.count}</b>${s.isNew ? '<i class="new">NEW</i>' : ''}</div>`,
      cls: `card r-${s.rarity}${s.isNew ? ' new' : ''}`, label: '', sub: `${RARITY[s.rarity].name}${s.isNew ? ' · NEW!' : ''}`, rarity: s.rarity });
  }
  let i = -1;
  let opened = false;
  const showSummary = () => {
    delete root.dataset.newCard;
    stage.innerHTML = '';
    root.classList.add('summary');
    stage.append(eyebrow, titleEl, subEl);
    setHead('You got!', 'All rewards added to your collection');
    const cur = el('div', 'cur');
    if (reward.coins) cur.appendChild(el('div', 'it coins', `<img src="${COIN}" alt=""><span><b>${reward.coins}</b><small>Coins</small></span>`));
    if (reward.gems) cur.appendChild(el('div', 'it gems', `<img src="${GEM}" alt=""><span><b>${reward.gems}</b><small>Gems</small></span>`));
    if (cur.children.length) stage.appendChild(cur);
    const grid = el('div', 'sum');
    for (const s of reward.cards) {
      const c = el('div', `it card r-${s.rarity}`);
      c.innerHTML = cardEl(s.card).outerHTML + `<b>x${s.count}</b>${s.isNew ? '<i>NEW</i>' : ''}<small>${CARDS[s.card].name}</small>`;
      infoOnTap(c, s.card);
      grid.appendChild(c);
    }
    stage.appendChild(grid);
    const ok = el('button', 'cc-btn sun act', 'OK');
    ok.type = 'button';
    ok.addEventListener('click', (e) => { e.stopPropagation(); sound('click'); root.classList.add('out'); setTimeout(() => { root.remove(); done(); }, 220); });
    stage.appendChild(ok);
    ok.focus();
  };
  const next = () => {
    i++;
    if (i >= items.length) { showSummary(); return; }
    const it = items[i];
    root.dataset.rarity = it.rarity ?? it.cls;
    burst(it.rarity === 'legendary' || it.rarity === 'mythic' || it.rarity === 'god' ? 28 : 12, RCOL[it.rarity ?? ''] ?? ['#ffe066', '#ffffff'], it.rarity === 'legendary' || it.rarity === 'mythic' || it.rarity === 'god' ? 1.3 : 0.8);
    chest.classList.remove('bump'); void chest.offsetWidth; chest.classList.add('bump');
    const card = el('div', `reveal ${it.cls}`, `<div class="glow"></div>${it.html}${it.label ? `<div class="lb">${it.label}</div>` : ''}`);
    stage.querySelector('.reveal')?.remove();
    counter.before(card);
    const isCard = it.cls.startsWith('card');
    const isNewCard = isCard && it.cls.includes('new');
    root.dataset.newCard = String(isNewCard);
    stage.querySelector('.new-unlock-mark')?.remove();
    setHead(isCard ? (isNewCard ? 'Card unlocked!' : 'Card reward') : it.sub ?? '', isCard ? (isNewCard ? 'Ready to try in your battle deck' : 'Copies added to your collection') : 'Added to your wallet');
    if (isNewCard) subEl.after(el('span', 'new-unlock-mark', '✦ COLLECTION UNLOCK'));
    const more = items.length - i - 1;
    counter.textContent = more > 0 ? `${more} more reward${more > 1 ? 's' : ''}` : '';
    act.innerHTML = `Next reward ${CHEV.right}`;
    hint.textContent = 'Tap to continue';
    if (it.cls === 'coins') sound('revealCoin');
    else if (it.cls === 'gems') sound('revealGem');
    else if (it.rarity === 'legendary' || it.rarity === 'mythic' || it.rarity === 'god') sound('revealJackpot');
    else if (it.rarity === 'epic') sound('revealEpic');
    else sound('revealCard');
  };
  root.addEventListener('click', () => {
    if (!opened) {
      opened = true;
      root.classList.add('opened');
      const frames = kind ? chestFrames(kind) : null;
      if (kind && frames) {
        // the real chest's lid swings open, then the light bursts out
        frames.forEach((f, k) => setTimeout(() => { chest.innerHTML = chestPic(kind, f); }, k * 38));
      } else if (kind) chest.innerHTML = chestSvg(kind, true);
      chest.classList.remove('drop');
      chest.classList.add('pop');
      if (kind) eyebrow.textContent = CHESTS[kind].name.toUpperCase();
      stage.appendChild(el('div', 'flash'));
      burst(30, ['#fff6c8', '#ffe066', '#ffffff', '#9fe8ff'], 1.4);
      sound(kind ? chestOpenSounds[kind] : 'chestOpen');
      setTimeout(next, 380);
      return;
    }
    if (i < items.length) next();
  });
  if (kind) setTimeout(() => sound('chestArrival'), 260);
  // no chest (shop card deals): go straight to the reveals
  if (!kind) { opened = true; root.classList.add('opened'); chest.remove(); setTimeout(next, 250); }
}

/** coins (or gems) fly from a point to the top bar counter */
export function flyCurrency(parent: HTMLElement, from: HTMLElement, kind: 'coin' | 'gem', n = 8) {
  const target = parent.querySelector(kind === 'coin' ? '.cc-mpill.coin .ic' : '.cc-mpill.gem .ic') as HTMLElement | null;
  if (!target) return;
  const pr = parent.getBoundingClientRect(), a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const c = el('div', 'cc-fly', kind === 'coin' ? ICON.coin : ICON.gem);
    const sx = a.left + a.width / 2 - pr.left + (Math.random() - 0.5) * 40, sy = a.top + a.height / 2 - pr.top + (Math.random() - 0.5) * 30;
    c.style.left = `${sx}px`; c.style.top = `${sy}px`;
    c.style.setProperty('--dx', `${b.left + b.width / 2 - pr.left - sx}px`);
    c.style.setProperty('--dy', `${b.top + b.height / 2 - pr.top - sy}px`);
    c.style.animationDelay = `${i * 0.05}s`;
    parent.appendChild(c);
    setTimeout(() => c.remove(), 1100 + i * 50);
  }
  setTimeout(() => { target.parentElement?.classList.remove('bump'); void target.parentElement?.offsetWidth; target.parentElement?.classList.add('bump'); }, 650);
}

// ------------------------------------------------------------------ trophy road

/** Full-screen trophy road: a path from 0 up to the top milestone, newest at the bottom, scrolled to you. */
export function buildRoad(box: HTMLElement, p: Profile, claim: (index: number, node: HTMLElement) => void, verifiedTrophies?: number) {
  box.innerHTML = '';
  const list = el('div', 'cc-roadlist has-road-art');
  const top = Math.max(...TROPHY_ROAD.map((m) => m.trophies));
  // highest first (the road climbs up the screen)
  const nodes = TROPHY_ROAD.map((m, i) => ({ m, i })).sort((a, b) => b.m.trophies - a.m.trophies);
  const nextIdx = [...nodes].reverse().find(({ m }) => m.trophies > p.trophies)?.i ?? -1;
  let hereDone = false;
  for (const { m, i } of nodes) {
    const needsVerified = m.reward.type === 'cosmetic' && verifiedTrophies !== undefined;
    const reached = (m.verified ? (verifiedTrophies ?? 0) : p.bestTrophies) >= m.trophies && (!needsVerified || verifiedTrophies >= m.trophies);
    const claimed = p.road.claimed.includes(i);
    const r = rewardHtml(m.reward);
    const tile = rewardRoadArt(m.reward);
    const banner = m.reward.type === 'arena' ? arenaRoadArt(m.reward.arena, 'road-banner') : null;
    const arena = m.reward.type === 'arena' ? ARENAS[m.reward.arena] : null;
    // the "you are here" marker sits between the last milestone above and the first one below the player
    if (!hereDone && m.trophies <= p.trophies) { list.appendChild(el('div', 'here', `<b>${p.trophies}</b>`)); hereDone = true; }
    const node = el('div', `node ${reached ? 'reached' : 'locked'}${claimed ? ' claimed' : ''}${arena ? ' arena' : ''}${i === nextIdx ? ' next' : ''}`);
    node.dataset.index = String(i);
    const state = claimed ? 'Claimed' : reached ? 'Milestone reached' : i === nextIdx ? 'Next reward' : 'Future milestone';
    node.innerHTML = `<div class="tro"><b>${m.trophies}</b></div>
      <div class="rw">${arena ? `<div class="ar"><small>ARENA ${String(m.reward.type === 'arena' ? m.reward.arena + 1 : 0).padStart(2, '0')}</small><span>${arena.name}</span></div><div class="cards">${arena.cards.map((c) => `<span title="${CARDS[c].name}">${cardEl(c).outerHTML}</span>`).join('')}</div>` : `<span class="ic">${r.icon}</span><span class="tx"><b>${r.text}</b><small>${state}</small></span>`}</div>`;
    if (banner) node.append(roadPicture(banner, 'banner'));
    else if (tile) {
      const img = roadPicture(tile, 'reward');
      const slot = node.querySelector('.ic')!;
      img.addEventListener('load', () => { slot.replaceChildren(img); }, { once: true });
      img.src = tile;
    }
    const act = el('div', 'act');
    if (claimed) act.innerHTML = '<span class="done" aria-label="Claimed">✓</span>';
    else if (reached) {
      const b = el('button', 'cc-btn small green', 'Claim');
      b.type = 'button';
      b.setAttribute('aria-label', `Claim ${r.text}`);
      b.addEventListener('click', () => claim(i, node));
      act.appendChild(b);
    } else act.innerHTML = `<span class="lock"${needsVerified ? ` title="Needs ${m.trophies} verified trophies"` : ''}>${ICON.lock}<small>${needsVerified ? 'Verified trophies' : 'Locked'}</small></span>`;
    node.appendChild(act);
    list.appendChild(node);
  }
  const starterBanner = arenaRoadArt(0, 'road-banner');
  if (starterBanner) {
    const starter = el('section', 'cc-road-starter');
    starter.setAttribute('aria-label', 'Starter arena: Sunny Park');
    starter.append(el('div', 'ar outline', ARENAS[0].name), roadPicture(starterBanner, 'banner'));
    list.append(starter);
  }
  // the path: a vertical track filled up to the player's trophies
  const frac = Math.min(1, p.trophies / top);
  box.append(el('div', 'cc-roadtrack', `<i style="height:${(frac * 100).toFixed(1)}%"></i>`), list);
}

// ------------------------------------------------------------------ quests

export function buildQuests(page: HTMLElement, p: Profile, now: number, claimQ: (id: string) => void, claimA: (id: string) => void, hideDaily = false) {
  page.innerHTML = '';
  if (!hideDaily) {
    const tz = new Date(now).getTimezoneOffset();
    page.insertAdjacentHTML('beforeend', `<div class="cc-ribbon"><span>Daily Quests</span></div><div class="cc-subline">New quests in <b class="cc-reset">${fmtTime(msToReset(now, tz))}</b></div>`);
    const qs = el('div', 'cc-quests');
    for (const q of p.quests.list) {
      const d = questDef(q.id);
      if (!d) continue;
      const prog = questProgress(p, q);
      const done = prog >= d.goal;
      const row = el('div', `cc-quest${done ? ' done' : ''}${q.claimed ? ' claimed' : ''}`);
      row.innerHTML = `<div class="tx"><b>${d.text}</b><div class="bar"><i style="width:${(prog / d.goal) * 100}%"></i><span>${prog}/${d.goal}</span></div></div>
        <div class="rw">${d.coins ? `<span>${ICON.coin}${d.coins}</span>` : ''}${d.gems ? `<span>${ICON.gem}${d.gems}</span>` : ''}</div>`;
      const act = el('div', 'act');
      if (q.claimed) act.innerHTML = '<span class="done">✓</span>';
      else if (done) { const b = el('button', 'cc-btn small green', 'Claim'); b.type = 'button'; b.setAttribute('aria-label', `Claim ${d.text}`); b.addEventListener('click', () => claimQ(q.id)); act.appendChild(b); }
      row.appendChild(act);
      qs.appendChild(row);
    }
    page.appendChild(qs);
  }
  page.insertAdjacentHTML('beforeend', '<div class="cc-ribbon blue"><span>Achievements</span></div>');
  const as = el('div', 'cc-quests ach');
  // claimable first, then in progress, then claimed
  const order = ACHIEVEMENTS.slice().sort((a, b) => {
    const s = (x: typeof a) => (p.achievements[x.id]?.claimed ? 2 : achievementProgress(p, x) >= x.goal ? 0 : 1);
    return s(a) - s(b);
  });
  for (const a of order) {
    const prog = achievementProgress(p, a);
    const claimed = !!p.achievements[a.id]?.claimed;
    const done = prog >= a.goal;
    const row = el('div', `cc-quest${done ? ' done' : ''}${claimed ? ' claimed' : ''}`);
    row.innerHTML = `<div class="tx"><b>${a.text}</b><div class="bar"><i style="width:${(prog / a.goal) * 100}%"></i><span>${prog}/${a.goal}</span></div></div><div class="rw">${a.gems ? `<span>${ICON.gem}${a.gems}</span>` : `<span>${ICON.trophy}${a.id === 'cosmeticOverload' ? 'Emote' : 'Badge'}</span>`}</div>`;
    const act = el('div', 'act');
    if (claimed) act.innerHTML = '<span class="done">✓</span>';
    else if (done) { const b = el('button', 'cc-btn small green', 'Claim'); b.type = 'button'; b.setAttribute('aria-label', `Claim ${a.text}`); b.addEventListener('click', () => claimA(a.id)); act.appendChild(b); }
    row.appendChild(act);
    as.appendChild(row);
  }
  page.appendChild(as);
}
