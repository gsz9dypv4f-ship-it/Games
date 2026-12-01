// The results screen after a battle against the bot (crowns, rewards, play again).
import { ARENAS, CHESTS, type BattleRewards, type MatchResult, type Simulation, type Team } from '@games/chaos-core';
import { chestSvg } from './economyUi';
import { button, el } from './dom';
import { ICON } from './icons';
import type { Menus } from './menus';

export function showResults(m: Menus, result: MatchResult, sim: Simulation, me: Team, names: [string, string], rw: BattleRewards, onAgain: () => void, onMenu: () => void) {
  const d = m.results;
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
  m.show('results');
}
