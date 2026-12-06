// The results screen after a battle against the bot (crowns, rewards, play again).
// Astra's match-states targets (results-victory / defeat / draw-bright): a medal over the
// title, a framed panel with both team plates and their crowns, a rewards tray, quest chips,
// a stats strip and Play again / OK. Every value stays live text.
import { ARENAS, CHESTS, type BattleRewards, type MatchResult, type Simulation, type Team } from '@games/chaos-core';
import { chestSvg } from './economyUi';
import { button, el } from './dom';
import { kitUrl } from './kit';
import { decorateBattleResults } from '../game/battleMoments';
import './resultsLayout.css';
import type { Menus } from './menus';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function showResults(m: Menus, result: MatchResult, sim: Simulation, me: Team, names: [string, string], rw: BattleRewards, onAgain: () => void, onMenu: () => void) {
  const d = m.results;
  d.innerHTML = '';
  const win = result.winner === me, draw = result.winner === null;
  const kind = win ? 'win' : draw ? 'draw' : 'lose';
  d.className = `cc-results cc-result-summary ${kind}`;
  const why = { 'main tower': 'Main tower destroyed!', 'more towers': 'More crowns when time ran out', 'overtime tower': 'First tower down in overtime', 'first tower': 'First tower down in Sudden Death', draw: 'Same crowns at the end' }[result.reason];
  const head = el('header', 'cc-result-heading');
  const medal = el('div', `cc-resmedal ${kind}`);
  medal.setAttribute('aria-hidden', 'true');
  const heading = el('h2', `outline ${kind}`, win ? 'Victory!' : draw ? 'Draw' : 'Defeat');
  heading.id = 'cc-result-title';
  heading.tabIndex = -1;
  head.append(medal, el('small', 'cc-result-kicker', 'Match complete'), heading, el('div', 'stat', why));
  d.setAttribute('aria-labelledby', heading.id);
  d.append(head);
  const box = el('div', 'cc-resbox');
  const them: Team = me === 0 ? 1 : 0;
  const crowns = (n: number, rival: boolean) => `<div class="big">${[0, 1, 2].map((i) => `<i class="cr${i < n ? ' on' : ''}${rival ? ' rival' : ''}" style="animation-delay:${0.3 + i * 0.25}s"></i>`).join('')}</div><b class="n">${n}</b>`;
  const vs = el('div', 'vs');
  vs.innerHTML = `<div class="side ally"><i class="crest"></i><div class="name">${esc(names[0])}</div>${crowns(result.stars[me], false)}</div><div class="vsb">VS</div><div class="side rival"><i class="crest"></i><div class="name">${esc(names[1])}</div>${crowns(result.stars[them], true)}</div>`;
  box.append(vs);
  // rewards: trophies, XP, chest, quests
  const rew = el('div', 'cc-rewards');
  const slot = (cls: string, icon: string, big: string, label: string, extra = '') => `<div class="r ${cls}">${icon}<b>${big}</b><small>${label}</small>${extra}</div>`;
  rew.innerHTML = `<h4>Rewards</h4><div class="slots">${slot('tro', `<img src="${kitUrl('img/trophy.webp')}" alt="">`, `${rw.trophies >= 0 ? '+' : ''}${rw.trophies}`, 'Trophies')}`
    + slot('xp', '<span class="lvnum">XP</span>', `+${rw.xp}`, 'XP', rw.levelsGained ? '<i>Level up!</i>' : '')
    + (rw.chest ? slot('chest', chestSvg(rw.chest), CHESTS[rw.chest].name, 'Chest') : rw.slotsFull ? slot('chest full', chestSvg('wooden'), 'Slots full!', 'Chest') : slot('chest none', '', '-', 'No chest'))
    + '</div>';
  box.append(rew);
  if (rw.newArena !== null) box.append(el('div', 'cc-newarena outline', `New arena: ${ARENAS[rw.newArena].name}!`));
  const qs = rw.quests.filter((q) => q.progress > 0);
  const details = document.createElement('details');
  details.className = 'cc-result-details';
  details.append(el('summary', '', qs.length ? 'Match stats and quest progress' : 'Match stats'));
  if (qs.length) details.append(el('div', 'cc-resquests', qs.map((q) => `<div class="${q.done ? 'done' : ''}"><span>${q.text}</span><b>${q.progress}/${q.goal}${q.done ? ' ✓' : ''}</b></div>`).join('')));
  const p = sim.players[me];
  const mods = Object.values(p.mods).flat().length;
  const time = `${Math.floor(result.tick / 20 / 60)}:${String(Math.floor(result.tick / 20) % 60).padStart(2, '0')}`;
  const stats = el('div', 'cc-resstats', [[p.cardsPlayed, 'Cards'], [p.energySpent, 'Elixir'], [mods, 'Upgrades'], [time, 'Time']].map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join(''));
  stats.setAttribute('aria-label', `Cards played: ${p.cardsPlayed} · Elixir spent: ${p.energySpent} · Chaos upgrades: ${mods} · Time: ${time}`);
  details.append(stats);
  const row = el('div', 'cc-row cc-result-actions');
  row.append(button('OK', 'green cc-result-primary', onMenu), button('Play again', 'small cc-result-secondary', onAgain));
  box.append(row, details);
  d.append(box);
  m.show('results');
  d.scrollTop = 0;
  heading.focus({ preventScroll: true });
  decorateBattleResults(d, kind, rw.trophies);
}
