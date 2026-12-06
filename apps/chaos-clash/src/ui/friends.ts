// The Friends panel (Friends tab): requests, online / in battle / offline friends, sent
// requests; "Add Friends!" by name#tag; a friend's profile with Invite / Remove / Block;
// and the invite popup that appears when a friend asks you to battle.
import { CARDS, parseFullName, type CardId } from '@games/chaos-core';
import { hasName, type PublicProfile } from '../online/account';
import type { Friend, Invite, Social } from '../online/social';
import { button, el } from './dom';
import { toast } from './economyUi';
import { ICON } from './icons';
import { cardArt } from './art';
import { openNameSheet, openProfile } from './identity';
import type { Menus } from './menus';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const PLUS = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" fill="#fff" stroke="#17203a" stroke-width="2" stroke-linejoin="round"/></svg>';
const PRESENCE: Record<Friend['presence'], string> = { online: 'Online', battle: 'In battle', offline: 'Offline' };

const nameHtml = (f: PublicProfile) => `<b>${esc(f.name)}<span class="tag">#${f.tag}</span></b>`;

function row(f: PublicProfile, sub: string, cls = ''): HTMLElement {
  const r = el('div', `row ${cls}`);
  const portrait = f.fav && Object.hasOwn(CARDS, f.fav) ? cardArt(f.fav as CardId) : null;
  r.innerHTML = `<span class="av">${portrait ? `<img src="${portrait}" alt="" loading="lazy">` : ICON.user}</span><div class="who">${nameHtml(f)}<small>${sub}</small></div><div class="tro">${ICON.trophy}<b>${f.trophies}</b></div>`;
  return r;
}

/** fill the Friends panel (rebuilt whenever the list changes) */
export function buildFriendsPanel(m: Menus, social: Social | null, invite: (f: Friend, mode: '1v1' | '2v2') => void): HTMLElement {
  const panel = el('div', 'cc-social');
  const list = social?.list;
  const count = list ? list.friends.length : 0;
  panel.innerHTML = `<div class="hd"><span>Friends${count ? ` <small>${count}</small>` : ''}</span></div>`;
  const inset = el('div', 'inset');
  panel.appendChild(inset);
  const sec = (t: string) => inset.appendChild(el('div', 'sec', t));
  const empty = (t: string) => inset.appendChild(el('div', 'empty', t));

  if (!social || !m.cb.online?.available()) {
    empty('Friends need the online server, which is not switched on yet.');
  } else if (!hasName(m.p)) {
    empty('Pick a name first: friends find you by your name#tag.');
    const b = button('Choose a name', 'small blue', () => { m.cb.click(); openNameSheet(m); });
    b.classList.add('cc-social-cta');
    inset.appendChild(b);
  } else if (!social.loaded) {
    const pending = empty('Loading your friends…');
    pending.setAttribute('role', 'status');
  } else {
    if (list!.incoming.length) {
      sec('Friend requests');
      for (const f of list!.incoming) {
        const r = row(f, 'Wants to be friends', 'req');
        const yes = button('Accept', 'tiny green', async () => { m.cb.click(); const x = await social.op('accept', f.id); toast(m.overlayParent, x.message, x.ok ? 'good' : undefined); });
        const no = button('No', 'tiny red', async () => { m.cb.click(); await social.op('decline', f.id); });
        yes.setAttribute('aria-label', `Accept ${f.name}#${f.tag}`);
        no.setAttribute('aria-label', `Decline ${f.name}#${f.tag}`);
        r.querySelector('.tro')!.replaceWith(el('div', 'acts'));
        r.querySelector('.acts')!.append(yes, no);
        inset.appendChild(r);
      }
    }
    const on = list!.friends.filter((f) => f.presence !== 'offline');
    const off = list!.friends.filter((f) => f.presence === 'offline');
    const friendRow = (f: Friend) => {
      const r = row(f, `<i class="dot ${f.presence}"></i>${PRESENCE[f.presence]}`, `friend ${f.presence}`);
      r.setAttribute('role', 'button');
      r.setAttribute('aria-label', `${f.name}#${f.tag}, ${PRESENCE[f.presence]}`);
      r.tabIndex = 0;
      const enter = () => { m.cb.click(); openFriend(m, social, f, invite); };
      r.addEventListener('click', enter);
      r.addEventListener('keydown', e => {
        if (e.target !== r || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault(); enter();
      });
      if (f.presence === 'online') {
        const b = button(`${ICON.swords}`, 'tiny green cc-invitebtn', () => { m.cb.click(); invite(f, '1v1'); });
        b.addEventListener('click', (e) => e.stopPropagation());
        b.setAttribute('aria-label', `Invite ${f.name}#${f.tag} to battle`);
        r.appendChild(b);
      }
      inset.appendChild(r);
    };
    sec('Online');
    if (on.length) on.forEach(friendRow); else empty(list!.friends.length ? 'No friends online right now.' : 'Add friends by their name#tag to battle them here.');
    if (off.length) { sec('Offline'); off.forEach(friendRow); }
    if (list!.outgoing.length) {
      sec('Waiting for an answer');
      for (const f of list!.outgoing) {
        const r = row(f, 'Request sent', 'sent');
        const x = button('Cancel', 'tiny', async () => { m.cb.click(); await social.op('remove', f.id); });
        x.setAttribute('aria-label', `Cancel request to ${f.name}#${f.tag}`);
        r.querySelector('.tro')!.replaceWith(x);
        inset.appendChild(r);
      }
    }
    if (list!.blocked.length) {
      sec('Blocked');
      for (const f of list!.blocked) {
        const r = row(f, 'Blocked', 'blocked');
        const x = button('Unblock', 'tiny', async () => { m.cb.click(); await social.op('unblock', f.id); });
        x.setAttribute('aria-label', `Unblock ${f.name}#${f.tag}`);
        r.querySelector('.tro')!.replaceWith(x);
        inset.appendChild(r);
      }
    }
  }
  const me = el('div', 'row me');
  me.innerHTML = `<span class="av">${ICON.user}</span><div class="who"><b>${esc(m.p.name)}${m.p.account?.tag ? `<span class="tag">#${m.p.account.tag}</span>` : ''}</b><small>You</small></div><div class="tro">${ICON.trophy}<b>${m.p.trophies}</b></div>`;
  inset.appendChild(me);

  const btns = el('div', 'cc-social-btns one');
  const add = button(`<span class="plus" aria-hidden="true">${PLUS}</span>Add Friends`, 'small blue', () => {
    m.cb.click();
    if (!hasName(m.p)) { openNameSheet(m); return; }
    openAddFriend(m, social!);
  });
  add.setAttribute('aria-label', 'Add Friends');
  add.disabled = !social || !m.cb.online?.available();
  if (hasName(m.p)) btns.append(add);
  panel.appendChild(btns);
  return panel;
}

/** "Add a friend": type their name#tag */
export function openAddFriend(m: Menus, social: Social) {
  const box = el('div', 'box cc-namebox aw-secondary-sheet');
  box.appendChild(el('h2', '', 'Add a friend'));
  box.appendChild(el('p', 'cc-namehelp', `Type your friend's name and tag, like <b>Milo#4821</b>. Yours is <b>${esc(m.p.name)}#${m.p.account?.tag ?? ''}</b>.`));
  const inp = el('input') as HTMLInputElement;
  inp.type = 'text';
  inp.spellcheck = false;
  inp.setAttribute('autocapitalize', 'off');
  inp.setAttribute('aria-label', 'Friend name and tag');
  inp.placeholder = 'Name#1234';
  const msg = el('div', 'cc-namemsg');
  msg.setAttribute('role', 'status');
  const send = button('Send request', 'green', async () => {
    const nt = parseFullName(inp.value);
    if (!nt) { m.snd('deny'); msg.className = 'cc-namemsg bad'; msg.textContent = 'Use name#tag, e.g. Milo#4821.'; return; }
    send.disabled = true;
    const r = await social.op('add', `${nt.name}#${nt.tag}`);
    send.disabled = false;
    msg.className = `cc-namemsg ${r.ok ? '' : 'bad'}`;
    msg.textContent = r.message;
    if (r.ok) { m.snd('pick'); inp.value = ''; toast(m.overlayParent, r.message, 'good'); } else m.snd('deny');
  });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send.click(); } });
  const row = el('div', 'cc-row');
  row.append(button('Close', 'small', () => { m.cb.click(); m.closeSheet(); }), send);
  box.append(inp, msg, row);
  m.openSheet(box, 'Add a friend');
  setTimeout(() => inp.focus(), 250);
}

/** a friend's profile, with Invite (1v1 / 2v2), Remove and Block */
function openFriend(m: Menus, social: Social, f: Friend, invite: (f: Friend, mode: '1v1' | '2v2') => void) {
  openProfile(m, f, (row) => {
    row.parentElement!.querySelector('.pf-name')!.insertAdjacentHTML('beforeend', `<small class="pres"><i class="dot ${f.presence}"></i>${PRESENCE[f.presence]}</small>`);
    const one = button('Invite 1v1', 'small green', () => { m.cb.click(); m.closeSheet(); invite(f, '1v1'); });
    const two = button('Invite 2v2', 'small green', () => { m.cb.click(); m.closeSheet(); invite(f, '2v2'); });
    one.disabled = two.disabled = f.presence !== 'online';
    two.disabled ||= !m.has2v2;
    const rm = button('Remove', 'small', async () => {
      if (!confirm(`Remove ${f.name}#${f.tag} from your friends?`)) return;
      const r = await social.op('remove', f.id); m.closeSheet(); toast(m.overlayParent, r.message);
    });
    const block = button('Block', 'small red', async () => {
      if (!confirm(`Block ${f.name}#${f.tag}? They won't be able to send you requests or invites.`)) return;
      const r = await social.op('block', f.id); m.closeSheet(); toast(m.overlayParent, r.message);
    });
    row.append(one, two, rm, block);
  });
}

/** "Milo#4821 invites you to a 1v1 battle!" (Join / Not now); goes away by itself after a minute */
export function showInvite(m: Menus, inv: Invite, join: () => void) {
  document.querySelector('.cc-invitepop')?.remove();
  const pop = el('div', 'cc-invitepop');
  pop.setAttribute('role', 'alertdialog');
  pop.setAttribute('aria-label', 'Battle invite');
  const as = inv.mode === '2v2' ? (inv.team === 1 ? ' as an opponent' : ' as a teammate') : '';
  pop.innerHTML = `<div class="ip-icon">${ICON.swords}</div><div class="ip-text"><b>${esc(inv.from.name)}<span class="tag">#${inv.from.tag}</span></b><span>invites you to a <b>${inv.mode}</b> battle${as}!</span></div>`;
  const acts = el('div', 'ip-acts');
  const close = () => { pop.classList.add('out'); setTimeout(() => pop.remove(), 250); };
  acts.append(
    button('Not now', 'small', () => { m.cb.click(); close(); }),
    button('Join', 'small green', () => { m.cb.click(); close(); join(); }),
  );
  pop.appendChild(acts);
  m.overlayParent.appendChild(pop);
  m.snd('offer');
  setTimeout(close, 60_000);
}

/** 2v2 lobby: invite online friends, as a teammate or as an opponent */
export function openInvitePicker(m: Menus, social: Social, code: string) {
  const box = el('div', 'box cc-namebox cc-invitepick');
  box.appendChild(el('h2', '', 'Invite to 2v2'));
  const online = social.list.friends.filter((f) => f.presence === 'online');
  box.appendChild(el('p', 'cc-namehelp', online.length ? 'Pick a team for each friend. Empty seats are played by bots.' : 'None of your friends are online right now. Share the room code instead.'));
  const list = el('div', 'cc-social');
  const inset = el('div', 'inset');
  list.appendChild(inset);
  for (const f of online) {
    const r = row(f, `<i class="dot online"></i>Online`, 'friend online');
    const acts = el('div', 'acts');
    const send = (team: 0 | 1, b: HTMLButtonElement) => async () => {
      m.cb.click();
      b.disabled = true;
      const res = await social.invite(f.id, '2v2', code, team);
      toast(m.overlayParent, res.message, res.ok ? 'good' : undefined);
      if (!res.ok) b.disabled = false;
    };
    const mate = button('Teammate', 'tiny green', () => undefined);
    const opp = button('Opponent', 'tiny red', () => undefined);
    mate.addEventListener('click', send(0, mate));
    opp.addEventListener('click', send(1, opp));
    mate.setAttribute('aria-label', `Invite ${f.name}#${f.tag} as teammate`);
    opp.setAttribute('aria-label', `Invite ${f.name}#${f.tag} as opponent`);
    acts.append(mate, opp);
    r.querySelector('.tro')!.replaceWith(acts);
    inset.appendChild(r);
  }
  if (online.length) box.appendChild(list);
  const rr = el('div', 'cc-row');
  rr.appendChild(button('Done', 'small', () => { m.cb.click(); m.closeSheet(); }));
  box.appendChild(rr);
  m.openSheet(box, 'Invite to 2v2');
  m.sheetOnTop(true);
}
