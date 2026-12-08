// Card info page: a spinning 3D model of the card, its rarity and cost, stats now and at
// the next level, what it targets, its Chaos upgrades, the Mythic ability, where it's found,
// and the Upgrade / Use buttons. Opened by tapping a card anywhere (deck, collection, shop,
// chest rewards).
import { chaosIcon, TIER_COLOR } from './chaosIcons';
import { ARENAS, CARDS, CHESTS, SPECIAL_DROPS, cardProgress, levelMult, RARITY, upgradeCost, type ChestKind, type CardId, type Profile } from '@games/chaos-core';
import { upgradeCard } from '../progressOps';
import { button, el } from './dom';
import { kitIcon } from './kit';
import { ICON } from './icons';
import { cardArt } from './art';
import { createMasteryPanel, type MasteryPanelModel } from './masteryPanel';

export interface CardInfoHost {
  p: Profile;
  overlayParent: HTMLElement;
  snd(n: 'click' | 'deny' | 'win' | 'pick'): void;
  save(): void;
  openSheet(box: HTMLElement, label: string): void;
  closeSheet(): void;
  refreshAll(): void;
  toast(msg: string, kind?: 'good'): void;
  /** frames of the card's 3D model turning a full circle (null: no 3D here) */
  spin?(id: CardId): Promise<string[]>;
  /** "Use": put this card in the deck (only offered from the Cards tab) */
  use?(id: CardId): void;
  /** Populated only by an enabled, authenticated mastery service. */
  mastery?(id: CardId): MasteryPanelModel | undefined | Promise<MasteryPanelModel | undefined>;
}

const spinCache = new Map<CardId, Promise<string[]>>();

let handler: ((id: CardId) => void) | null = null;
/** the menus register how to open a card's page; reward screens and the shop call showInfo */
export function setCardInfoHandler(fn: (id: CardId) => void) { handler = fn; }
/** open a card's info page from anywhere (no-op before the menus exist) */
export function showInfo(id: CardId) { handler?.(id); }
/** make a card element open its info page on tap (stops the tap reaching what's behind) */
export function infoOnTap(elm: HTMLElement, id: CardId) {
  elm.classList.add('ci-tappable');
  elm.setAttribute('role', 'button');
  elm.setAttribute('aria-label', `${CARDS[id].name} info`);
  elm.addEventListener('click', (e) => { e.stopPropagation(); showInfo(id); });
}

const speedName = (s: number) => (s <= 0 ? '' : s < 0.8 ? 'Slow' : s < 1.1 ? 'Medium' : s < 1.6 ? 'Fast' : 'Very fast');
const rangeName = (r: number) => (r <= 1.6 ? 'Melee' : `${r} tiles`);

/** Acquisition text follows the current roster, not equipment or arena locks. */
export function foundIn(id: CardId): string {
  const special = SPECIAL_DROPS.find((drop) => drop.card === id);
  if (special) {
    const kinds = (Object.keys(special.chance) as ChestKind[]).filter((k) => (special.chance[k] ?? 0) > 0);
    if (kinds.length) {
      const odds = kinds.map((k) => `${CHESTS[k].name} (${((special.chance[k] ?? 0) * 100).toFixed(1)}%)`).join(' or ');
      return `${odds} · any arena · eligible codes`;
    }
  }
  if (CARDS[id].rarity === 'god') return 'Rare Chaos Chest drops or eligible codes';
  const a = ARENAS.find((x) => x.cards.includes(id));
  return a ? `Chests in any arena · Featured in ${a.name}` : 'Chests in any arena';
}

export function openCardInfo(h: CardInfoHost, id: CardId, opts: { inDeck?: boolean } = {}) {
  const p = h.p, def = CARDS[id];
  const owned = !!p.cards[id];
  const pr = cardProgress(p, id);
  const lv = owned ? pr.level : 1;
  const hasNext = owned && !pr.max;
  const m = levelMult(lv), mNext = levelMult(lv + 1);
  const u = def.unit, sp = def.spell;
  const box = el('div', `box cc-cardinfo r-${def.rarity}`);
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  const dismiss = () => { alive = false; h.closeSheet(); previous?.focus({ preventScroll: true }); };
  box.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); dismiss(); } });

  // ---- header: name, rarity, cost, level ----
  const head = el('div', 'ci-head');
  head.innerHTML = `<div class="ci-cost" aria-label="Costs ${def.cost} elixir">${ICON.drop}<b>${def.cost}</b></div>
    <div class="ci-title"><h2>${def.name}</h2><div class="cc-rarity r-${def.rarity}">${RARITY[def.rarity].name}${def.kind === 'spell' ? ' spell' : def.kind === 'building' ? ' building' : ''}</div></div>
    <div class="ci-level">${owned ? `<small>Level</small><b>${lv}</b>` : '<small>Not</small><b class="nf">found</b>'}</div>`;
  const x = el('button', 'cc-xbtn', kitIcon('close'));
  x.type = 'button';
  x.setAttribute('aria-label', 'Exit card info');
  x.addEventListener('click', dismiss);
  head.appendChild(x);
  box.appendChild(head);

  // ---- the model, turning (drag to spin it yourself) ----
  const stage = el('div', 'ci-stage');
  const img = el('img') as HTMLImageElement;
  img.alt = `${def.name} model`;
  img.draggable = false;
  const art = cardArt(id);
  if (art) img.src = art;
  stage.append(el('div', 'ci-glow'), img, el('div', 'ci-floor'));
  box.appendChild(stage);
  let frames: string[] = [];
  let f = 0, dragX: number | null = null, lastT = 0, alive = true;
  if (h.spin) {
    stage.classList.add('loading');
    let pr2 = spinCache.get(id);
    if (!pr2) { pr2 = h.spin(id).catch(() => []); spinCache.set(id, pr2); }
    void pr2.then((fr) => {
      if (!alive || !fr.length) return;
      frames = fr;
      // decode all frames first so the flipbook never flickers
      for (const src of fr) { const i = new Image(); i.src = src; }
      img.src = frames[0];
      img.classList.add('spun');
      stage.classList.remove('loading');
      const tick = (t: number) => {
        if (!alive || !img.isConnected) { alive = false; return; }
        if (dragX === null && t - lastT > 55) { lastT = t; f = (f + 1) % frames.length; img.src = frames[f]; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    stage.addEventListener('pointerdown', (e) => { dragX = e.clientX; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', (e) => {
      if (dragX === null || !frames.length) return;
      const steps = Math.trunc((e.clientX - dragX) / 8);
      if (steps) { f = (((f - steps) % frames.length) + frames.length) % frames.length; img.src = frames[f]; dragX = e.clientX; }
    });
    const up = () => { dragX = null; };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
  }

  const description = el('p', 'ci-desc', def.description);
  box.appendChild(description);

  // ---- stats: now, and at the next level ----
  type Row = [string, string, string?];
  const lvl = (v: number) => Math.round(v * m);
  const nxt = (v: number) => (hasNext ? `+${Math.round(v * mNext) - Math.round(v * m)}` : undefined);
  const rows: Row[] = [];
  if (u) {
    rows.push(['Hitpoints', lvl(u.hp).toLocaleString('en-GB'), nxt(u.hp)]);
    if (u.damage) rows.push([u.count && u.count > 1 ? `Damage (×${u.count})` : 'Damage', lvl(u.damage).toLocaleString('en-GB'), nxt(u.damage)]);
    if (u.damage) rows.push(['Damage per second', Math.round(lvl(u.damage) / u.hitSpeed).toLocaleString('en-GB'), hasNext ? `+${Math.round((Math.round(u.damage * mNext) - Math.round(u.damage * m)) / u.hitSpeed)}` : undefined]);
    rows.push(['Hit speed', `${u.hitSpeed}s`]);
    if (u.speed) rows.push(['Speed', speedName(u.speed)]);
    if (u.lifetime) rows.push(['Lifetime', `${u.lifetime}s`]);
    rows.push(['Range', rangeName(u.range)]);
    rows.push(['Targets', u.buildingsOnly ? 'Buildings' : u.targets === 'both' ? 'Air & ground' : u.targets === 'air' ? 'Air' : 'Ground']);
    if (u.flying) rows.push(['Moves', 'Flying']);
  } else if (sp) {
    rows.push(['Radius', `${sp.radius} tiles`]);
    if (sp.damage) rows.push(['Damage', lvl(sp.damage).toLocaleString('en-GB'), nxt(sp.damage)]);
    if (sp.damage && sp.towerFactor < 1) rows.push(['Tower damage', lvl(sp.damage * sp.towerFactor).toLocaleString('en-GB'), nxt(sp.damage * sp.towerFactor)]);
    if (sp.freeze) rows.push(['Freeze', `${sp.freeze}s`]);
    if (sp.stun) rows.push(['Stun', `${sp.stun}s`]);
    if (sp.pull) rows.push(['Pull', `${sp.pull.seconds}s`]);
  }
  const stats = el('div', 'ci-stats');
  stats.innerHTML = rows.map(([k, v, n]) => `<div class="st"><span>${statIcon(k)}${k}</span><b>${v}${n ? ` <i class="up">${n}</i>` : ''}</b></div>`).join('');
  box.appendChild(el('div', 'ci-sec', `${kitIcon('target')}<h3>Stats</h3><span>${owned && hasNext ? `Level ${lv} → Level ${lv + 1}` : owned ? `Level ${lv}` : ''}</span>`));
  box.appendChild(stats);
  if (hasNext) box.appendChild(el('div', 'ci-note', `<i class="up">Green</i> = what Level ${lv + 1} adds`));

  // ---- Mythic ability ----
  if (def.ability) {
    const a = def.ability;
    box.appendChild(el('div', 'ci-ability', `<div class="ah"><b>${a.name}</b><span>${ICON.drop}${a.cost ?? 2} · ${a.cooldown}s cooldown</span></div><p>${a.description}</p>`));
  }

  // ---- Chaos upgrades ----
  const mods = el('div', 'ci-mods');
  mods.innerHTML = `<div class="ci-sec">${kitIcon('spark')}<h3>Chaos upgrades</h3><span>${def.modifiers.length} upgrades</span></div>${def.modifiers.map((md) => `<div class="md ${md.rarity}" style="--tc:${TIER_COLOR[md.rarity].c};--tl:${TIER_COLOR[md.rarity].light};--td:${TIER_COLOR[md.rarity].dark}"><span class="ic">${chaosIcon(md)}</span><div><b>${md.name}</b><small>${TIER_COLOR[md.rarity].label}</small><p>${md.description}</p></div></div>`).join('')}`;
  box.appendChild(mods);

  box.appendChild(el('div', 'ci-found', `<b>Found in</b> ${foundIn(id)}`));

  // ---- buttons ----
  const row = el('div', 'cc-row ci-buttons ci-action-bar');
  const canUse = owned && !opts.inDeck && !!h.use;
  if (hasNext) {
    const cost = upgradeCost(id, lv)!;
    const ub = button(`Upgrade<div class="sub">${pr.count}/${cost.copies} cards · ${cost.coins} ${ICON.coin}</div>`, pr.canUpgrade ? 'green cc-upbtn ci-main-action' : 'small cc-upbtn ci-alt-action', () => {
      const r = upgradeCard(p, id);
      if (!r.ok) { h.snd('deny'); h.toast(r.reason === 'not enough cards' ? `Need ${cost.copies - pr.count} more ${def.name} cards` : r.reason === 'not enough coins' ? `Need ${cost.coins - p.coins} more coins` : r.reason); return; }
      h.save();
      h.snd('win');
      stage.classList.add('upgrading');
      stage.appendChild(el('div', 'cc-upburst', `<b class="outline">Level ${r.level}!</b>`));
      if (r.levelsGained) stage.appendChild(el('div', 'cc-upxp outline', 'Level up!'));
      setTimeout(() => { h.closeSheet(); h.refreshAll(); if (r.levelsGained) h.toast(`Player level ${p.level}!`, 'good'); }, 1300);
    });
    ub.setAttribute('aria-label', `Upgrade ${def.name} to level ${lv + 1}`);
    if (!pr.canUpgrade) ub.classList.add('dim');
    row.appendChild(ub);
  }
  if (canUse) {
    const use = button('Use in deck', pr.canUpgrade ? 'small ci-alt-action' : 'green ci-main-action', () => { h.use!(id); });
    if (pr.canUpgrade) row.appendChild(use); else row.prepend(use);
  }
  if (row.childElementCount) description.after(row);
  const footer=el('div', 'cc-row ci-footer-close');
  box.appendChild(footer).appendChild(button('Close', 'small', dismiss));
  h.openSheet(box, `${def.name} info`);
  if (owned && h.mastery) {
    // Keep card stats and the main action stable while the optional ranked
    // progress loads. Don't insert into a card dialog the player already closed.
    void Promise.resolve(h.mastery(id)).then(model=>{
      if(!model||!box.isConnected)return;
      footer.before(createMasteryPanel(model,pr.max,star=>{stage.dataset.starLevel=String(star);}));
    }).catch(()=>undefined);
  }
  x.focus({ preventScroll: true });
}

/** a card-detail icon (Astra's deck-detail set) for each stat row */
function statIcon(k: string): string {
  const name = /^Hitpoints/.test(k) ? 'hp' : /per second/.test(k) ? 'target' : /^Damage|^Tower damage/.test(k) ? 'flame' : /^Hit speed/.test(k) ? 'cycle'
    : /^Speed|^Moves/.test(k) ? 'swap' : /^Range|^Radius/.test(k) ? 'range' : /^Targets/.test(k) ? 'pin' : /^Freeze/.test(k) ? 'ice' : /^Stun|^Pull/.test(k) ? 'spark' : /^Lifetime/.test(k) ? 'clock' : 'shield';
  return kitIcon(name, 'si');
}
