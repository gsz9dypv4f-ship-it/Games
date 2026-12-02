// The global leaderboard (top 100 by verified trophies): a short panel on the Friends tab and
// the full list in a sheet. Your own rank is always shown, even outside the top 100.
import type { TopEntry, TopList } from '../online/ranked';
import { button, el } from './dom';
import { ICON } from './icons';
import type { Menus } from './menus';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NOTE = 'Only battles the server has checked count here. Your own screen shows all your trophies.';

function row(e: Pick<TopEntry, 'name' | 'tag' | 'trophies' | 'level'> & { rank: number | null }, me: boolean): HTMLElement {
  const medal = e.rank && e.rank <= 3 ? ` m${e.rank}` : '';
  const r = el('div', `row lb${me ? ' me' : ''}`);
  r.innerHTML = `<span class="rank${medal}">${e.rank ?? '–'}</span><div class="who"><b>${esc(e.name)}<span class="tag">#${e.tag}</span></b><small>${me ? 'You · ' : ''}Level ${e.level}</small></div><div class="tro">${ICON.trophy}<b>${e.trophies.toLocaleString('en-GB')}</b></div>`;
  return r;
}

const myEntry = (m: Menus, t: TopList) => ({ rank: t.me?.rank ?? null, name: m.p.name, tag: m.p.account?.tag ?? '', trophies: t.me?.trophies ?? 0, level: m.p.level });

export function buildLeaderboardPanel(m: Menus, t: TopList | null): HTMLElement {
  const panel = el('div', 'cc-social cc-leader');
  panel.innerHTML = `<div class="hd"><span>Leaderboard</span><small class="sub">Top 100 · verified trophies</small></div>`;
  const inset = el('div', 'inset');
  panel.appendChild(inset);
  if (!t) { inset.appendChild(el('div', 'empty', m.cb.online?.available() ? 'Loading the leaderboard…' : 'The leaderboard needs the online server.')); return panel; }
  if (!t.top.length) inset.appendChild(el('div', 'empty', 'Nobody on the board yet. Win a battle!'));
  const mine = m.p.account?.id;
  for (const e of t.top.slice(0, 3)) inset.appendChild(row(e, e.id === mine));
  if (m.p.account?.tag && !t.top.slice(0, 3).some((e) => e.id === mine)) inset.appendChild(row(myEntry(m, t), true));
  const all = button('See top 100', 'small blue', () => { m.cb.click(); openTop100(m, t); });
  all.classList.add('cc-social-cta');
  inset.appendChild(all);
  return panel;
}

export function openTop100(m: Menus, t: TopList) {
  const box = el('div', 'box cc-profilebox cc-top100');
  box.appendChild(el('h2', '', 'Top 100'));
  box.appendChild(el('p', 'cc-namehelp', NOTE));
  const list = el('div', 'cc-social lbfull');
  const inset = el('div', 'inset');
  list.appendChild(inset);
  const mine = m.p.account?.id;
  for (const e of t.top) inset.appendChild(row(e, e.id === mine));
  if (m.p.account?.tag && !t.top.some((e) => e.id === mine)) {
    inset.appendChild(el('div', 'sec', 'You'));
    inset.appendChild(row(myEntry(m, t), true));
  }
  box.appendChild(list);
  const r = el('div', 'cc-row');
  r.appendChild(button('Close', 'small', () => { m.cb.click(); m.closeSheet(); }));
  box.appendChild(r);
  m.openSheet(box, 'Top 100');
}
