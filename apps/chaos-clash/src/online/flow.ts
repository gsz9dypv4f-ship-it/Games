import type { HistoryEntry } from '../matchHistory';
// Online 1v1 with a friend: the screens around a match (waiting for a friend,
// joining, "Ana vs Ben 3-2-1", results with Rematch) and the glue between the
// connection, the lockstep client and the battle.
import { friendlyNames } from './names';
import { LockstepClient, type EventRoomConfig, type MatchStart, type NetResult, type ReplayVerdict, type SeatInfo, type ServerMsg, type TeamPing } from '@games/chaos-online';
import { EVENT_DEFINITIONS, formatRoomCode, inviteLink, seatTeam, type Team, type ChaosEventRules } from '@games/chaos-core';
import type { Match } from '../game/match';
import { ICON } from '../ui/icons';
import { Connection, relayUrl, savedSession, type ConnState, type Me } from './connection';
import { el, esc } from '../ui/dom';
import { decorateBattleResults } from '../game/battleMoments';
import { drawDraft, setDraftClock } from '../ui/chaosEvents';

export interface OnlineContext {
  parent: HTMLElement;
  me(): Me;
  /** build the battle (main.ts owns the renderer / HUD wiring) */
  prepareBattleArt?(start:MatchStart):void;
  startBattle(start: MatchStart, lock: LockstepClient, conn: Connection, onEnd: () => void): Match;
  /** tear the battle down (back to the menu screens underneath) */
  endBattle(): void;
  /** show / hide the normal menus under the online screens */
  showMenus(): void;
  sound(n: 'click' | 'win' | 'deny' | 'offer' | 'pick'): void;
  toast(text: string): void;
  /** online 1v1: the server counted the battle (your new trophies) */
  onTrophies?(change: number, trophies: number): void;
  onTournamentBack?(weekly: boolean, room?: string): void;
  onHistory?(owner: string, entry: HistoryEntry): void;
}


export const ONLINE_OFF_TEXT = 'Online not switched on yet';

/** TEST HOOK: ?inputdelay=N (ticks) against a local test server, so slow headless browsers keep up */
function testMinDelay(): number {
  const n = Number(new URLSearchParams(location.search).get('inputdelay'));
  return n > 0 && /^ws:\/\/(localhost|127\.0\.0\.1)/.test(relayUrl() ?? '') ? Math.min(Math.round(n), 38) : 3;
}

type Screen = 'off' | 'waiting' | 'lobby' | 'joining' | 'draft' | 'versus' | 'battle' | 'results' | 'error';

const PING_TEXT: Record<TeamPing, string> = { left: 'Go left!', right: 'Go right!', defend: 'Defend!', push: 'Push!' };

export class OnlineFlow {
  private root = el('div', 'cc-online');
  conn: Connection | null = null;
  lock: LockstepClient | null = null;
  match: Match | null = null;
  start: MatchStart | null = null;
  screen: Screen = 'off';
  private earlyFrames: Array<Extract<ServerMsg, { type: 'frame' }>> = [];
  private ticker = 0;
  private result: { r: NetResult; verified: boolean | null; replays: ReplayVerdict[] | null } | null = null;
  /** 1v1: the trophy change the server counted for the last match */
  private trophies: { match: number; change: number } | null = null;
  private voided = false;
  private presentedWin?: MatchStart;
  private presentedTrophies?: MatchStart;
  private event?: EventRoomConfig;
  private tournament = false;
  private draft?: Extract<ServerMsg,{type:'eventDraft'}>;
  private draftDeadline=0;
  private rematchWant: boolean[] = [false, false];
  /** 2v2: the room's seats (lobby) and my seat */
  seats: SeatInfo[] | null = null;
  private mySeat = 0;
  /** invite friends from the lobby (main wires it to the friends list) */
  inviteFriends: ((code: string) => void) | null = null;
  private opponentGone = false;
  private peerDeadline = 0;
  private countdownTimer = 0;
  private code = '';
  private historyOwner: string | undefined;
  private onCode: ((code: string) => void) | null = null;

  constructor(private ctx: OnlineContext) {
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Online battle');
    ctx.parent.appendChild(this.root);
  }

  static available() { return relayUrl() !== null; }

  // ------------------------------------------------------------------ entry points

  /** `onCode`: told the new room's code once the server has made it (to invite a friend into it).
   *  `size` 4 = a 2v2 room (a lobby the host starts; bots fill empty seats). */
  create(equal: boolean, onCode?: (code: string) => void, size: 2 | 4 = 2) {
    if (!this.connect()) return;
    this.onCode = onCode ?? null;
    this.conn!.create(equal, size);
    this.show(size === 4 ? 'lobby' : 'waiting');
  }

  createEvent(rules:ChaosEventRules,bot:boolean) {
    if(!this.connect()) return;
    this.event={rules,bot};
    this.conn!.createEvent(rules,bot);
    this.show(bot?'joining':'waiting');
  }

  /** `team` (2v2 invites): which team to join (0 = the host's) */
  join(code: string, team?: 0 | 1) {
    if (!this.connect()) return;
    this.code = code;
    this.conn!.join(code, team);
    this.show('joining');
  }

  joinPublic(code: string, release: () => void) {
    if (!this.connect()) { release(); return; }
    this.releasePairing = release;
    this.code = code;
    this.conn!.join(code);
    this.show('joining');
  }

  private endPublicSearch() {
    const release = this.releasePairing;
    this.releasePairing = undefined;
    release?.();
  }

  joinTournament(ticket: string) {
    if (!this.connect()) return;
    this.tournament = true;
    this.code = ticket;
    this.conn!.joinTournament(ticket);
    this.show('joining');
  }

  /** 2v2: a quick ping to my teammate */
  teamPing(id: TeamPing) { this.conn?.send({ type: 'team', id }); }

  /** after a page reload in the middle of a match */
  resumeSaved(): boolean {
    const s = savedSession();
    const url = relayUrl();
    if (!s || !url || s.url !== url) return false;
    if (!this.connect()) return false;
    this.code = s.code;
    this.tournament = s.tournament === true;
    this.conn!.rejoin(s.code, s.token, this.tournament);
    this.show('joining');
    return true;
  }

  private connect(): boolean {
    const url = relayUrl();
    if (!url) { this.ctx.toast(ONLINE_OFF_TEXT); return false; }
    this.reset();
    const me = this.ctx.me();
    this.historyOwner = me.account?.key ? me.account.id : undefined;
    this.conn = new Connection(url, me);
    this.conn.on((m) => this.onMessage(m));
    this.conn.onState((s) => this.onState(s));
    clearInterval(this.ticker);
    this.ticker = window.setInterval(() => this.tick(), 250);
    return true;
  }

  private publicPair = false;
  private releasePairing?: () => void;

  private reset() {
    this.endPublicSearch();
    this.publicPair = false;
    this.conn?.leave();
    this.conn = null;
    this.historyOwner = undefined;
    this.lock = null;
    this.start = null;
    this.result = null;
    this.event=undefined;this.draft=undefined;this.code='';
    this.tournament = false;
    this.voided = false;
    this.rematchWant = [false, false];
    this.opponentGone = false;
    this.earlyFrames = [];
    this.seats = null;
    clearInterval(this.countdownTimer);
  }

  /** leave everything and go back to the menu */
  leave() {
    clearInterval(this.ticker);
    this.reset();
    if (this.match) { this.match = null; this.ctx.endBattle(); }
    this.screen = 'off';
    this.root.hidden = true;
    this.ctx.showMenus();
  }

  // ------------------------------------------------------------------ messages

  private onMessage(m: ServerMsg) {
    // a player who never set a name is "You" on their own screen: show them as "Friend" here
    if (m.type === 'start' || m.type === 'resume') m.names = friendlyNames(m.names, m.you);
    switch (m.type) {
      case 'room':
        this.publicPair = m.publicPair === true;
        this.code = m.code;
        this.mySeat = m.you;
        this.event=m.event;
        if (m.size === 4) { this.seats = m.seats ?? null; if (this.screen === 'joining' || this.screen === 'waiting' || this.screen === 'lobby') this.show('lobby'); }
        if (this.onCode) { const f = this.onCode; this.onCode = null; f(m.code); }
        if (this.screen === 'waiting') this.show('waiting');
        break;
      case 'eventDraft':
        this.draft=m;
        this.draftDeadline=performance.now()+m.ms;
        this.show('draft');
        break;
      case 'lobby':
        this.seats = m.seats;
        this.mySeat = m.you;
        if (this.screen === 'lobby') this.show('lobby');
        break;
      case 'seat':
        if (this.start) this.start.names[m.seat] = m.bot ? `${m.name} (bot)` : m.name;
        this.ctx.toast(m.bot ? `${m.name} left: a bot is playing for them` : `${m.name} is back`);
        break;
      case 'team':
        if (this.start) this.match?.hud.teamPing(this.start.names[m.from] ?? 'Teammate', PING_TEXT[m.id] ?? m.id);
        this.ctx.sound('offer');
        break;
      case 'start':
        this.releasePairing = undefined;
        this.beginCountdown(m, m.startIn);
        break;
      case 'resume': {
        this.releasePairing = undefined;
        // reconnected (or reloaded): rebuild the match from the server's moves
        this.start = m;
        if (m.ended) { this.lock = LockstepClient.resume(m.match, m.options, m.you, (x) => this.conn?.send(x), m); this.result = { r: m.ended, verified: null, replays: null }; this.endBattle(); break; }
        if (this.match && this.lock && this.lock.match === m.match) {
          // same page, the battle is still on screen: feed it what it missed and carry on
          this.lock.rejoined(m);
          break;
        }
        this.lock = LockstepClient.resume(m.match, m.options, m.you, (x) => this.conn?.send(x), m);
        this.startBattle();
        break;
      }
      case 'frame':
        if (this.lock && this.lock.match === m.m) this.lock.onFrame(m);
        else this.earlyFrames.push(m);
        break;
      case 'emote':
        this.match?.hud.showEmote(m.from, m.id);
        break;
      case 'peer':
        if (!m.connected) {
          this.peerDeadline = Date.now() + (m.reconnectWithin ?? 0);
          if (this.screen === 'results') this.opponentGone = true;
        } else { this.peerDeadline = 0; this.opponentGone = false; }
        if (this.screen === 'results') this.show('results');
        break;
      case 'void':
        console.warn('VOID', m.tick, JSON.stringify(this.lock?.checkpoints.slice(-4)), this.lock?.sim.tick);
        if (this.start && m.m === this.start.match) { this.voided = true; this.endBattle(); }
        break;
      case 'result':
        if (!this.start || m.match !== this.start.match) break;
        this.result = { r: m.result, verified: m.verified, replays: m.replays };
        const owner = this.historyOwner;
        if (owner && !this.voided && this.lock) {
          const team = seatTeam(this.start.you);
          this.ctx.onHistory?.(owner, {
            id: 'online:'+this.code+':'+m.match+':'+this.start.options.seed,
            when: Date.now(), opponent: this.teamNames(team === 0 ? 1 : 0),
            result: m.result.winner === null ? 'draw' : m.result.winner === team ? 'win' : 'loss',
            source: 'online', verified: m.verified === true, team,
            replay: m.replays[this.start.you] === 'ok' && this.lock.sim.result ? this.lock.replayText() : undefined,
          });
        }
        if (this.screen === 'battle') this.endBattle(); // e.g. the opponent left
        else if (this.screen === 'results') this.show('results');
        break;
      case 'rematch':
        this.rematchWant = m.want;
        if (this.screen === 'results') this.show('results');
        if (this.start && m.want.some((w, i) => w && i !== this.start!.you) && !m.want[this.start.you]) this.ctx.sound('offer');
        break;
      case 'trophies':
        this.trophies = { match: m.match, change: m.change };
        this.ctx.onTrophies?.(m.change, m.trophies);
        if (this.screen === 'results') this.show('results');
        break;
      case 'error':
        this.errorScreen(m.message, m.code);
        break;
      case 'closed':
        if (m.reason === 'expired') this.errorScreen(this.publicPair
          ? 'That match could not start. Search for another player.'
          : 'Nobody joined within 10 minutes, so the room closed. Make a new one.', 'expired');
        else if (m.reason === 'opponent_left') { this.opponentGone = true; if (this.screen === 'results') this.show('results'); else if(this.screen==='draft') this.errorScreen('Your friend left the draft. Create a new event room.','closed'); }
        break;
    }
  }

  private onState(s: ConnState) {
    if (s === 'closed' && this.screen !== 'error' && this.screen !== 'off' && this.screen !== 'results') {
      this.errorScreen('Lost the connection to the online server.', 'closed');
    }
  }

  /** every 250 ms: ping, adaptive delay, overlays */
  private tick() {
    const c = this.conn;
    if (!c) return;
    if (this.lock && c.rtt) this.lock.setPing(c.rtt, c.jitter);
    if(this.screen==='draft')setDraftClock(this.root,this.draftDeadline);
    const hud = this.match?.hud;
    if (!hud || this.screen !== 'battle') return;
    hud.setPing(c.rtt || null, (this.lock?.boost ?? 0) >= 2);
    if (c.state === 'reconnecting') hud.setWaiting('Reconnecting...', 'Hold on, getting you back in.');
    else if (this.peerDeadline && !this.is2v2()) hud.setWaiting(`${this.opponentName()} is reconnecting...`, `${Math.max(0, Math.ceil((this.peerDeadline - Date.now()) / 1000))} s, then you win`);
    else if ((this.match?.stalled ?? 0) > 3) hud.setWaiting(`Waiting for ${this.opponentName()}...`, 'Slow connection');
    else hud.setWaiting(null);
  }

  private opponentName() {
    return this.start ? this.start.names[this.start.you === 0 ? 1 : 0] : 'Your friend';
  }

  private is2v2() { return (this.start?.names.length ?? this.seats?.length ?? 2) === 4; }

  /** "Ana & Ben" (2v2) or the player's name */
  private teamNames(team: number): string {
    const s = this.start;
    if (!s) return '';
    return s.names.length === 4 ? s.names.filter((_, i) => seatTeam(i) === team).join(' & ') : s.names[team];
  }

  // ------------------------------------------------------------------ the match

  private beginCountdown(start: MatchStart, ms: number) {
    this.ctx.prepareBattleArt?.(start);
    this.start = start;
    this.result = null;
    this.voided = false;
    this.rematchWant = [false, false];
    this.lock = null;
    this.earlyFrames = this.earlyFrames.filter((f) => f.m === start.match);
    if (this.match) { this.match = null; this.ctx.endBattle(); }
    const end = performance.now() + ms;
    this.show('versus');
    const num = this.root.querySelector<HTMLElement>('.cc-vs .count');
    clearInterval(this.countdownTimer);
    const step = () => {
      const left = end - performance.now();
      if (num) num.textContent = left > 0 ? String(Math.ceil(left / 1000)) : 'Go!';
      if (left <= 0) {
        clearInterval(this.countdownTimer);
        this.lock = new LockstepClient(start.match, start.options, start.you, (x) => this.conn?.send(x));
        this.startBattle();
      }
    };
    step();
    this.countdownTimer = window.setInterval(step, 100);
  }

  private startBattle() {
    const lock = this.lock!;
    lock.minDelay = testMinDelay();
    for (const f of this.earlyFrames.splice(0)) if (f.m === lock.match) lock.onFrame(f);
    lock.setPing(this.conn?.rtt ?? 0, this.conn?.jitter ?? 0);
    this.screen = 'battle';
    this.root.hidden = true;
    this.match = this.ctx.startBattle(this.start!, lock, this.conn!, () => this.endBattle());
    if (this.is2v2()) this.match.hud.enableTeamPings(Object.entries(PING_TEXT), (id) => this.teamPing(id as TeamPing));
  }

  /** the battle is over (its own result, a forfeit, or void): send the replay, show results */
  private endBattle() {
    const lock = this.lock;
    if (lock?.sim.result && this.conn && !this.voided) this.conn.send({ type: 'replay', match: lock.match, data: lock.replayText() });
    if (this.match) { this.match = null; this.ctx.endBattle(); }
    if (!this.result && lock?.sim.result) this.result = { r: { ...lock.sim.result }, verified: null, replays: null };
    this.show('results');
  }

  // ------------------------------------------------------------------ screens

  private errorScreen(message: string, code: string) {
    this.endPublicSearch();
    clearInterval(this.countdownTimer);
    if (this.match) { this.match = null; this.ctx.endBattle(); }
    this.screen = 'error';
    this.root.hidden = false;
    this.root.dataset.screen = 'error';
    this.root.dataset.code = code;
    this.root.innerHTML = `<div class="cc-onl-card"><h2>Can't play online</h2><p class="msg">${esc(message)}</p></div>`;
    this.root.querySelector('.cc-onl-card')!.appendChild(this.button('Back', 'blue', () => this.leave()));
    this.ctx.sound('deny');
  }

  private button(label: string, cls: string, fn: () => void, aria?: string) {
    const b = el('button', `cc-btn ${cls}`, `<span>${label}</span>`);
    b.type = 'button';
    if (aria) b.setAttribute('aria-label', aria);
    b.addEventListener('click', () => { this.ctx.sound('click'); fn(); });
    return b;
  }

  private show(screen: Screen) {
    this.screen = screen;
    this.root.hidden = false;
    this.root.dataset.screen = screen;
    delete this.root.dataset.code;
    const r = this.root;
    r.innerHTML = '';
    const card = el('div', 'cc-onl-card');
    r.appendChild(card);
    if (screen === 'waiting') {
      const code = this.conn?.code ?? '';
      card.innerHTML = `<h2>${this.event?EVENT_DEFINITIONS[this.event.rules.id].name:'Your room'}</h2><p>Send this code to a friend. The battle starts as soon as they join.</p>
        <div class="cc-roomcode big" data-room="${code}" aria-label="Room code ${code ? formatRoomCode(code).split('').join(' ') : 'loading'}">${(code ? formatRoomCode(code) : '······').split('').map((c) => (c === '-' ? '<i>-</i>' : `<b>${c}</b>`)).join('')}</div>
        <div class="cc-onl-wait"><span class="spin" aria-hidden="true"></span>Waiting for a friend...</div>`;
      const row = el('div', 'cc-duelbtns');
      const share = this.button('Share invite', 'green', () => void this.share(code), 'Share invite');
      share.disabled = !code;
      row.append(share, this.button('Cancel', 'red', () => this.leave(), 'Cancel'));
      card.appendChild(row);
    } else if (screen === 'lobby') {
      this.drawLobby(card);
    } else if (screen === 'joining') {
      card.innerHTML = `<h2>${this.tournament ? 'Tournament round' : this.event?.bot ? 'Finding your Bot' : `Joining ${this.code ? formatRoomCode(this.code) : ''}`}</h2><div class="cc-onl-wait"><span class="spin" aria-hidden="true"></span>Connecting...</div>`;
      const row = el('div', 'cc-duelbtns');
      row.append(this.button('Cancel', 'red', () => this.leave(), 'Cancel'));
      card.appendChild(row);
    } else if (screen === 'draft' && this.draft) {
      const round=this.draft.round;
      drawDraft(card,this.draft,choice=>this.conn?.send({type:'draftPick',round,choice}));
      setDraftClock(card,this.draftDeadline);
      card.append(this.button('Leave draft','red',()=>this.leave()));
    } else if (screen === 'versus') {
      const s = this.start!;
      const my = seatTeam(s.you);
      const mine = s.names.length === 4 ? this.teamNames(my) : s.names[s.you], theirs = this.teamNames(my === 0 ? 1 : 0);
      card.classList.add('cc-vs');
      card.innerHTML = `<div class="side me">${ICON.user}<b>${esc(mine)}</b><small>You</small></div><div class="vs">VS</div><div class="side them">${ICON.user}<b>${esc(theirs)}</b><small>${s.options.event ? EVENT_DEFINITIONS[s.options.event.id].name : s.equal ? 'Equal levels' : 'Own levels'}</small></div><div class="count" aria-live="polite">3</div>`;
    } else if (screen === 'results') {
      this.drawResults(card);
    }
  }

  private drawLobby(card: HTMLElement) {
    const code = this.conn?.code || this.code;
    const seats = this.seats ?? [];
    const host = this.mySeat === 0;
    const botSeats = 4 - seats.filter((s) => s?.human).length;
    const seatRow = (i: number) => {
      const q = seats[i];
      const me = i === this.mySeat;
      return `<div class="seat ${q?.human ? (q.connected ? 'on' : 'off') : 'free'}${me ? ' me' : ''}" data-seat="${i}">${ICON.user}<b>${q?.human ? esc(q.name ?? '') : 'Bot'}</b><small>${me ? 'You' : q?.human ? (q.connected ? 'Ready' : 'Reconnecting') : 'Fills in at start'}</small></div>`;
    };
    card.classList.add('cc-lobby');
    if (this.publicPair) {
      card.innerHTML = '<h2>Public 2v2</h2><p role="status">Waiting for both players to connect. The match starts automatically.</p>';
      card.append(this.button('Leave', 'red', () => this.leave(), 'Leave room'));
      return;
    }
    card.innerHTML = `<h2>2v2 Team Battle</h2><p>${host ? 'Start with bots now, or invite friends to either team.' : 'The host can start at any time. Bots fill the open seats.'}</p>
      <div class="cc-roomcode" data-room="${code}" aria-label="Room code ${code ? formatRoomCode(code).split('').join(' ') : 'loading'}">${(code ? formatRoomCode(code) : '······').split('').map((c) => (c === '-' ? '<i>-</i>' : `<b>${c}</b>`)).join('')}</div>
      <div class="teams"><div class="team blue"><span class="tl">Your team</span>${seatRow(seatTeam(this.mySeat) === 0 ? 0 : 1)}${seatRow(seatTeam(this.mySeat) === 0 ? 2 : 3)}</div>
      <div class="vs">VS</div><div class="team red"><span class="tl">Opponents</span>${seatRow(seatTeam(this.mySeat) === 0 ? 1 : 0)}${seatRow(seatTeam(this.mySeat) === 0 ? 3 : 2)}</div></div>`;
    const row2 = el('div', 'cc-duelbtns');
    if (host) {
      const label = botSeats === 0 ? 'Start 2v2' : `Start with ${botSeats} bot${botSeats === 1 ? '' : 's'}`;
      const start = this.button(label, 'sun', () => this.conn?.send({ type: 'begin' }), botSeats ? label.replace('Start', 'Start 2v2') : label);
      start.disabled = !code || !seats[0]?.connected;
      row2.append(start);
    } else card.insertAdjacentHTML('beforeend', '<div class="cc-onl-wait"><span class="spin" aria-hidden="true"></span>Waiting for the host to start...</div>');
    row2.append(this.button('Leave', 'red', () => this.leave(), 'Leave room'));
    card.appendChild(row2);
    const row = el('div', 'cc-duelbtns');
    if (this.inviteFriends && code) row.append(this.button('Invite friends', 'blue', () => this.inviteFriends?.(code), 'Invite friends'));
    const share = this.button('Share code', 'blue', () => void this.share(code), 'Share code');
    share.disabled = !code;
    row.append(share);
    card.appendChild(row);
  }

  private drawResults(card: HTMLElement) {
    const s = this.start;
    const seat = s?.you ?? 0;
    const two = this.is2v2();
    // (winner / crowns are per team)
    const you: Team = seatTeam(seat);
    const them = s ? this.teamNames(you === 0 ? 1 : 0) : 'your friend';
    const res = this.result;
    let title = 'Match over', cls = 'draw';
    if (this.voided) { title = 'Match void'; cls = 'void'; }
    else if (res) {
      if (res.r.winner === null) { title = 'Draw'; cls = 'draw'; }
      else if (res.r.winner === you) { title = 'You won!'; cls = 'win'; }
      else { title = 'You lost'; cls = 'lose'; }
    }
    card.classList.add('cc-onl-results', cls);
    const sub = this.voided ? `The two games went out of sync, so this match doesn't count. Try a rematch.`
      : res?.r.reason === 'opponent left' ? (res.r.winner === you ? `${esc(them)} left the match.` : 'You left the match.')
        : res?.r.winner === null ? `vs ${esc(them)}` : res?.r.winner === you ? `You won vs ${esc(them)}` : `You lost vs ${esc(them)}`;
    const stars = res ? `<div class="crowns"><span class="me">${'<i></i>'.repeat(res.r.stars[you])}${'<i class="off"></i>'.repeat(3 - res.r.stars[you])}</span><b>${res.r.stars[you]} - ${res.r.stars[you === 0 ? 1 : 0]}</b><span class="them">${'<i></i>'.repeat(res.r.stars[you === 0 ? 1 : 0])}${'<i class="off"></i>'.repeat(3 - res.r.stars[you === 0 ? 1 : 0])}</span></div>` : '';
    const lineup = two && s ? `<div class="cc-2v2res"><div class="t blue"><b>${esc(this.teamNames(you))}</b><span>Your team</span></div><div class="t red"><b>${esc(them)}</b><span>Opponents</span></div></div>` : '';
    const check = this.voided ? '' : res?.verified === true ? '<div class="verify ok">Result confirmed by the server</div>'
      : res?.verified === false ? '<div class="verify warn">The server could not double-check this result</div>'
        : '<div class="verify">Checking the result with the server...</div>';
    // 1v1 counts for trophies once the server has confirmed it; 2v2 is friendly
    const tro = this.trophies && this.start && this.trophies.match === this.start.match ? this.trophies.change : null;
    const event=this.start?.options.event;
    const eventNote = '<p class="note">Chaos Event · no rewards or trophy changes.</p>';
    const note = this.tournament ? '<p class="note">Tournament rounds do not change trophies. Check your run for the updated score.</p>' : event ? eventNote : two ? '<p class="note">2v2 battles don\'t change trophies.</p>'
      : tro !== null ? `<p class="note tro ${tro > 0 ? 'up' : tro < 0 ? 'down' : ''}">Trophies: <b>${tro > 0 ? '+' : ''}${tro}</b></p>`
        : this.voided ? '' : '<p class="note">Trophies change once the server confirms the result.</p>';
    card.innerHTML = `<h2>${title}</h2><p class="sub">${sub}</p>${lineup}${stars}${check}${note}`;
    // Server messages redraw this card. Present each real result and awarded delta at most once.
    if (s && res && !this.voided) {
      const celebrate = cls === 'win' && res.r.reason !== 'opponent left' && this.presentedWin !== s;
      const trophies = !two && tro !== null && this.presentedTrophies !== s ? tro : null;
      decorateBattleResults(card, cls === 'win' ? 'win' : cls === 'lose' ? 'lose' : 'draw', trophies, celebrate);
      if (celebrate) this.presentedWin = s;
      if (trophies !== null) this.presentedTrophies = s;
    }

    const row = el('div', 'cc-duelbtns');
    const wantMe = this.rematchWant[seat] ?? false, wantThem = this.rematchWant.some((w, i) => w && i !== seat);
    const label = this.opponentGone ? `${them} left` : wantMe ? `Waiting for ${them}...` : wantThem ? 'Rematch!' : 'Rematch';
    const re = this.button(label, 'green', () => this.conn?.send({ type: 'rematch' }), 'Rematch');
    re.disabled = wantMe || this.opponentGone || !this.conn || this.conn.state === 'closed';
    if (wantThem && !wantMe) re.classList.add('pulse');
    if(!event&&!this.tournament)row.append(re);
    row.append(this.button(this.tournament?'Back to tournament':event?'Back to Events':'Leave', 'blue', () => {
      const tournament = this.tournament;
      const settledRoom = res?.verified === true ? this.code : undefined;
      this.leave();
      if (tournament) this.ctx.onTournamentBack?.(event != null, settledRoom);
    }, this.tournament?'Back to tournament':'Leave'));
    card.appendChild(row);
    if (!event && !this.tournament && wantThem && !wantMe && !this.opponentGone) card.insertAdjacentHTML('beforeend', `<p class="note them-wants">${esc(them)} wants a rematch!</p>`);
  }

  private async share(code: string) {
    const url = inviteLink(location.href, code);
    const text = `Battle me in Chaos Clash! Room code ${formatRoomCode(code)}`;
    try {
      if (navigator.share) { await navigator.share({ title: 'Chaos Clash', text, url }); return; }
    } catch { /* cancelled: fall back to copying */ }
    try { await navigator.clipboard.writeText(`${text}: ${url}`); this.ctx.toast('Invite link copied'); }
    catch { this.ctx.toast(url); }
  }
}
