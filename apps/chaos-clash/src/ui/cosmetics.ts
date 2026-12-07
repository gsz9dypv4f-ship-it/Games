import { ARENAS, COSMETICS, cosmeticById, type Cosmetic, type CosmeticArena } from '@games/chaos-core';
import { equipLook } from '../progressOps';
import { el } from './dom';
import type { Menus } from './menus';
import './cosmetics.css';

const paths = {
  crown: 'M12 20l6 4 6-10 6 10 6-4-2 15H14z',
  bolt: 'M26 11 14 28h9l-2 10 13-17h-9z',
  star: 'M24 11l3.7 7.8 8.6 1.1-6.2 6.2 1.2 8.6L24 30.5l-7.3 4.2 1.2-8.6-6.2-6.2 8.6-1.1z',
  gem: 'M13 20l6-6h10l6 6-11 16z',
  tower: 'M15 14h5v5h8v-5h5v10l-3 4 2 7H16l2-7-3-4z',
  reactor: 'M24 13 34 19v12l-10 6-10-6V19z M20 24h8',
} as const;
const mark = (id: string) => id.includes('reactor') || id === 'back.circuit' ? 'reactor' : id.includes('crystal') || id === 'badge.rival' ? 'gem' : id.includes('star') || id === 'badge.ace' ? 'star' : id === 'badge.chaos' ? 'crown' : id === 'back.lab' || id === 'back.bolt' ? 'bolt' : id.startsWith('skin.') ? 'tower' : 'crown';

function face(c: Cosmetic) {
  const form = c.kind === 'cardBack' ? 'M12 5h24l4 5v28l-4 5H12l-4-5V10z'
    : c.kind === 'badge' ? 'M24 3 42 11v13c0 8-8 15-18 21C14 39 6 32 6 24V11z' : 'M12 5h24l8 8v22l-8 8H12l-8-8V13z';
  const motif = c.kind === 'towerSkin' ? paths.tower : paths[mark(c.id)];
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${form}" fill="${c.colors[0]}" stroke="#182d63" stroke-width="3" stroke-linejoin="round"/><path d="M12 14l4-4h14" stroke="white" stroke-width="2.6" opacity=".8" stroke-linecap="round" fill="none"/><path d="${motif}" fill="${c.colors[1]}" stroke="#182d63" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/><path d="M37 28v8l-3 3h-7" stroke="#182d63" stroke-width="1.7" opacity=".45" fill="none" stroke-linecap="round"/></svg>`;
}

export function cardBackArt(id: string): string | undefined {
  const c = cosmeticById(id);
  if (!c || c.kind !== 'cardBack' || id === 'back.classic') return undefined;
  // Constant catalogue artwork; never turn a raw profile value into SVG/CSS.
  return 'url("data:image/svg+xml,' + encodeURIComponent(face(c).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')) + '")';
}

export function badgeArt(id: string | undefined): { icon: string; name: string } | undefined {
  const c = cosmeticById(id);
  if (!c || c.kind !== 'badge' || c.id === 'badge.none') return undefined;
  return { icon: face(c), name: c.name };
}

export function cosmeticsControls(m: Menus) {
  const block = el('div', 'cc-looks');
  const subtitle = el('small', '', 'Earn looks from Trophy Road and the Season Pass. Tower trim keeps team colours.');
  const tabs = el('label', 'cc-look-area', 'Tower arena');
  const arena = el('select');
  arena.setAttribute('aria-label', 'Tower arena');
  const general = el('option', '', 'All arenas');
  general.value = '';
  arena.append(general);
  for (const a of ARENAS) {
    const opt = el('option', '', a.name);
    opt.value = a.id;
    arena.append(opt);
  }
  tabs.append(arena);
  const groups = el('div', 'cc-look-groups');
  const status = el('small', 'cc-look-status');
  status.setAttribute('role', 'status');
  const draw = () => {
    groups.replaceChildren();
    const where = arena.value as CosmeticArena | '';
    const selection = m.p.cosmetics;
    for (const [kind, name] of [['towerSkin', 'Tower skins'], ['cardBack', 'Card backs'], ['badge', 'Profile badge']] as const) {
      const group = el('div', 'cc-look-group');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', name);
      const grid = el('div', 'cc-look-grid');
      for (const c of COSMETICS.filter((c) => c.kind === kind && (!c.arena || c.arena === where))) {
        const current = kind === 'towerSkin' && where ? selection.arenaSkins[where] ?? selection.towerSkin : selection[kind];
        const earned = selection.owned.includes(c.id);
        const b = el('button', 'cc-look-choice');
        b.type = 'button';
        b.dataset.cosmetic = c.id;
        b.setAttribute('aria-pressed', String(earned && current === c.id));
        b.setAttribute('aria-disabled', String(!earned));
        const icon = el('span', 'cc-look-icon');
        icon.innerHTML = face(c);
        const trophies = c.verifiedTrophies?.toLocaleString('en-GB');
        const unlock = c.seasonEdition !== undefined ? 'Season Pass exclusive' : c.chestKinds?.length ? `Open ${c.chestKinds.join(' or ')} chest at ${trophies} verified`
          : c.achievement ? `Achievement · ${trophies} verified`
            : trophies === undefined ? 'Trophy Road' : `Trophy Road · ${trophies} verified`;
        const hint = !earned ? unlock : current === c.id ? 'Equipped' : 'Equip';
        b.append(icon, el('span', 'cc-look-name', c.name), el('small', 'cc-look-hint', hint));
        b.addEventListener('click', () => {
          if (!earned) { status.textContent = `${c.name}: ${hint}.`; return; }
          const r = equipLook(c.id, kind === 'towerSkin' && where ? where : undefined);
          status.textContent = r.ok ? `${c.name} equipped.` : r.reason;
          if (r.ok) { m.cb.click(); m.save(); draw(); [...groups.querySelectorAll('button')].find((next) => next.dataset.cosmetic === c.id)?.focus({ preventScroll: true }); }
        });
        grid.append(b);
      }
      group.append(el('h3', '', name), grid);
      groups.append(group);
    }
  };
  arena.addEventListener('change', draw);
  draw();
  block.append(subtitle, tabs, groups, status);
  return block;
}
