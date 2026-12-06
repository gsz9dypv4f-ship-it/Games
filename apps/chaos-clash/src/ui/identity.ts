import { openHistory } from './historyScreen';
// "Choose your name" (name#tag) and the profile popup (yours or another player's).
import { CARDS, CARD_IDS, cleanName, NAME_MAX, nameProblem, type CardId } from '@games/chaos-core';
import { apiBase, ensureAccount, favouriteCard, fullNameOf, hasName, setName, syncMe, type PublicProfile } from '../online/account';
import { cardArt } from './art';
import { badgeArt } from './cosmetics';
import { button, el } from './dom';
import { toast } from './economyUi';
import { ICON } from './icons';
import type { Menus } from './menus';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dateText = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** the name sheet. `first`: shown by itself on launch (has a "Later" button). */
export function openNameSheet(m: Menus, first = false, done?: () => void) {
  const p = m.p;
  ensureAccount(p);
  const box = el('div', 'box cc-namebox aw-secondary-sheet');
  const named = hasName(p);
  box.appendChild(el('h2', '', named ? 'Change name' : 'Choose your name'));
  box.appendChild(el('p', 'cc-namehelp', named
    ? `You're <b>${esc(fullNameOf(p))}</b>. You can change your name once a week; a new #tag may be picked for you.`
    : 'This is how friends find you and how you show on the leaderboard. A #tag is added, e.g. <b>Milo#4821</b>.'));
  const inp = el('input') as HTMLInputElement;
  inp.type = 'text';
  inp.maxLength = NAME_MAX + 4;
  inp.setAttribute('autocomplete', 'nickname');
  inp.spellcheck = false;
  inp.setAttribute('autocapitalize', 'words');
  inp.setAttribute('aria-label', 'Your name');
  inp.placeholder = '3 to 16 letters';
  inp.value = named || (p.name && p.name !== 'You') ? p.name : '';
  const msg = el('div', 'cc-namemsg');
  msg.setAttribute('role', 'status');
  const blocked = named && p.account?.nextRename && p.account.nextRename > Date.now();
  if (blocked) msg.textContent = `You can change it again on ${dateText(p.account!.nextRename!)}.`;
  const check = () => {
    const problem = inp.value.trim() ? nameProblem(inp.value) : null;
    msg.className = `cc-namemsg ${problem ? 'bad' : ''}`;
    if (problem || !blocked) msg.textContent = problem ?? '';
    save.disabled = !inp.value.trim() || !!problem || !!blocked;
  };
  const save = button(named ? 'Change' : 'Save', 'green', async () => {
    const problem = nameProblem(inp.value);
    if (problem) { m.snd('deny'); check(); return; }
    save.disabled = true;
    msg.className = 'cc-namemsg';
    msg.textContent = 'Checking…';
    const r = await setName(p, cleanName(inp.value));
    m.save();
    if (!r.ok) { m.snd('deny'); msg.className = 'cc-namemsg bad'; msg.textContent = r.message; save.disabled = false; return; }
    m.snd('win');
    toast(m.overlayParent, `You're ${fullNameOf(p)}!`, 'good');
    m.closeSheet();
    m.refreshAll();
    done?.();
  });
  inp.addEventListener('input', check);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
  const row = el('div', 'cc-row');
  const later = button(first ? 'Later' : 'Close', 'small', () => { m.cb.click(); m.closeSheet(); done?.(); });
  row.append(later, save);
  box.append(inp, msg, row);
  if (!apiBase()) { msg.className = 'cc-namemsg bad'; msg.textContent = 'Names need the online server, which is not switched on yet.'; }
  m.openSheet(box, named ? 'Change name' : 'Choose your name');
  check();
  if (!apiBase()) save.disabled = true;
  setTimeout(() => inp.focus(), 250);
}

/** the profile popup: name#tag, trophies, best, level, favourite card, wins */
export function openProfile(m: Menus, who: PublicProfile | 'me', extra?: (box: HTMLElement) => void) {
  const p = m.p;
  const d: Omit<PublicProfile, 'id'> = who === 'me'
    ? { name: p.name, tag: p.account?.tag ?? '', trophies: p.trophies, best: p.bestTrophies, level: p.level, fav: favouriteCard(p), wins: p.stats.wins ?? 0, badge: p.cosmetics.badge }
    : who;
  const box = el('div', 'box cc-profilebox aw-secondary-sheet');
  const badge = badgeArt(d.badge);
  const fav = d.fav && d.fav in CARDS ? (d.fav as CardId) : null;
  box.innerHTML = `<h2>Player profile</h2><div class="pf-head"><span class="pf-lvl"><small>Level</small><b>${d.level}</b></span>
      <div class="pf-name"><b>${esc(d.name)}</b>${d.tag ? `<span class="tag">#${d.tag}</span>` : ''}${badge ? `<small class="cc-earned-badge">${badge.icon}${badge.name}</small>` : ''}</div></div>
    <div class="pf-stats">
      <div class="st"><span>Trophies</span><b>${ICON.trophy}${d.trophies.toLocaleString('en-GB')}</b></div>
      <div class="st"><span>Best</span><b>${ICON.trophy}${d.best.toLocaleString('en-GB')}</b></div>
      <div class="st"><span>Wins</span><b>${d.wins.toLocaleString('en-GB')}</b></div>
      <div class="st fav"><span>Favourite card</span><b>${fav ? `${cardArt(fav) ? `<img alt="" src="${cardArt(fav)}">` : ''}${esc(CARDS[fav].name)}` : '—'}</b></div>
    </div>`;
  const row = el('div', 'cc-row');
  if (who === 'me') {
    if (!d.tag) box.querySelector('.pf-name')!.insertAdjacentHTML('beforeend', '<small class="noname">No name picked yet</small>');
    const available = CARD_IDS.filter(id => CARDS[id].rarity !== 'god');
    box.append(el('p', 'history-collection', 'Collection: '+available.filter(id => !!p.cards[id]).length+' / '+available.length+' regular cards'));
    row.appendChild(button('Match history','small green',()=>openHistory(m,()=>openProfile(m,'me',extra))));
    row.appendChild(button(d.tag ? 'Change name' : 'Choose a name', 'small blue', () => { m.cb.click(); openNameSheet(m); }));
  }
  box.appendChild(row);
  extra?.(row);
  row.appendChild(button('Close', 'small', () => { m.cb.click(); m.closeSheet(); }));
  m.openSheet(box, `Profile of ${d.name}`);
}

/** after a battle: share my latest trophies / wins, and ask a new player for a name once */
export function identityAfterBattle(m: Menus, ask: boolean) {
  if (!apiBase()) return;
  void syncMe(m.p).then(() => m.save());
  const a = ensureAccount(m.p);
  if (!ask || a.tag || a.asked || m.p.tutorial === 'battle') return;
  a.asked = true;
  m.save();
  setTimeout(() => openNameSheet(m, true), 600);
}

/** on launch: refresh my name#tag from the server, and (once, for existing players too) ask for a name */
export async function identityOnLaunch(m: Menus, ask: boolean) {
  if (!apiBase()) return;
  ensureAccount(m.p);
  m.save();
  await syncMe(m.p);
  m.save();
  m.refreshAll();
  const a = m.p.account!;
  if (!ask || a.tag || a.asked || m.p.tutorial === 'battle') return;
  a.asked = true;
  m.save();
  openNameSheet(m, true);
}
