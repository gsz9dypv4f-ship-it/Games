import { EVENT_DEFINITIONS, type ChaosEventRules, type ChestReward, type Profile } from '@games/chaos-core';
import { api, apiBase, isError } from '../online/account';
import { button, el } from './dom';
import './tournamentPanel.css';

export type TournamentMode = 'regular' | 'weekly';
export type TournamentEntry = { mode: TournamentMode; period: number; wins: number; losses: number; claimed: number[] };
export type TournamentTicket = {
  mode: TournamentMode; room: string; period: number; issued: number; expires: number;
  event?: ChaosEventRules;
};
export type TournamentView = {
  period: number; endsAt?: number; event?: ChaosEventRules; entry: TournamentEntry | null;
  active?: TournamentTicket | null;
  catchUp?: { period: number; tier: number; prize: string }[];
};
type ApplyAction = { action: 'enter' | 'start' } | { action: 'claim'; tier: number; period?: number };
const prizes = [[3, 'Silver'], [6, 'Gold'], [9, 'Legendary'], [12, 'Chaos']] as const;
const closeTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const closeSheetHidden = (root: HTMLElement) => !root.isConnected || Boolean(root.closest('[hidden]'));
const modeText = { regular: 'Standard', weekly: 'Weekly Chaos' };

export function tournamentAction(entry: TournamentEntry | null) {
  if (!entry) return { action: 'enter' as const, label: 'Enter free' };
  const tier = prizes.find(([wins]) => wins <= entry.wins && !entry.claimed.includes(wins));
  if (tier) return { action: 'claim' as const, label: `Claim ${tier[1]} Chest`, tier: tier[0] };
  if (entry.wins >= 12 || entry.losses >= 3) return { action: 'done' as const, label: 'Run complete' };
  return { action: 'start' as const, label: 'Play next round' };
}

type Hooks = {
  play(ticket: TournamentTicket): void;
  claim(reward: ChestReward): Promise<void>;
  track?(mode: TournamentMode): void;
};
export class TournamentPanel {
  readonly root = el('div', 'box cc-aw-tournament');
  private readonly title = el('h2', 'cc-aw-tour-title', 'Tournaments');
  private readonly progress = el('section', 'cc-aw-tour-progress');
  private readonly status = el('p', 'cc-aw-tour-status');
  private readonly controls = el('div', 'cc-aw-tour-controls');
  private readonly choices = new Map<TournamentMode, HTMLButtonElement>();
  private mode: TournamentMode;
  private loading = false;
  private view: TournamentView | null = null;
  private serial = 0;
  private waitingForRoom?: string;
  private relayConfirmed = false;

  constructor(private readonly profile: Profile, private readonly hooks: Hooks, close: () => void, mode: TournamentMode = 'regular', settlingRoom?: string) {
    this.mode = mode;
    this.waitingForRoom = settlingRoom;
    const top = el('header', 'cc-aw-tour-head');
    const leave = button('Close', 'small aw-quiet', close);
    top.append(this.title, leave);
    const tabs = el('div', 'cc-aw-tour-modes');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Tournament type');
    for (const id of Object.keys(modeText) as TournamentMode[]) {
      const choice = button(modeText[id], 'small aw-quiet', () => { if (id !== this.mode && !this.loading) void this.load(id); });
      this.choices.set(id, choice);
      tabs.append(choice);
    }
    this.progress.setAttribute('aria-label', 'Tournament progress');
    this.status.setAttribute('role', 'status');
    this.root.append(top, tabs, this.progress, this.status, this.controls);
  }

  async load(mode: TournamentMode = this.mode, notice = '') {
    this.mode = mode;
    this.view = null;
    this.setPending(true, notice || 'Checking tournament…');
    const request = ++this.serial;
    if (!this.relayConfirmed) {
      const url = apiBase();
      if (url) {
        try {
          const reply = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3500) });
          if (reply.ok) this.relayConfirmed = (await reply.json()).features?.tournaments === true;
        } catch { /* keep the prior relay usable for modes it supports */ }
      }
      if (request !== this.serial || closeSheetHidden(this.root)) return;
      if (!this.relayConfirmed) { this.setPending(false, 'Tournaments are not available on this relay yet.'); return; }
    }
    // After a battle the Room's durable result can take a moment to reach the Directory.
    let response = await api<TournamentView>(this.profile, 'tournament', { mode, action: 'read' });
    for (const delay of [300, 700, 1400]) {
      if (request !== this.serial || closeSheetHidden(this.root)) return;
      if (!this.waitingForRoom || isError(response) || response.active?.room !== this.waitingForRoom) break;
      this.status.textContent = 'Recording your round…';
      await new Promise(resolve => setTimeout(resolve, delay));
      response = await api<TournamentView>(this.profile, 'tournament', { mode, action: 'read' });
    }
    if (request !== this.serial || closeSheetHidden(this.root)) return;
    if (isError(response)) { this.setPending(false, response.message); return; }
    this.view = response;
    if (response.active?.room !== this.waitingForRoom) this.waitingForRoom = undefined;
    this.setPending(false, this.waitingForRoom ? 'Your result is still being recorded.' : notice);
  }

  private setPending(pending: boolean, status = '') {
    this.loading = pending;
    this.root.setAttribute('aria-busy', String(pending));
    this.status.textContent = status;
    this.refresh();
  }

  private refresh() {
    const { view, loading } = this;
    for (const [id, choice] of this.choices) {
      choice.disabled = loading;
      choice.setAttribute('aria-pressed', String(id === this.mode));
    }
    this.progress.replaceChildren();
    this.controls.replaceChildren();
    const subtitle = el('p', 'cc-aw-tour-sub');
    subtitle.textContent = view?.event ? EVENT_DEFINITIONS[view.event.id].name : 'Win 12 before 3 losses.';
    this.progress.append(subtitle);
    if (view?.endsAt) {
      const closes = el('p', 'cc-aw-tour-deadline');
      closes.textContent = 'Ends ' + closeTime.format(view.endsAt) + ' UTC';
      this.progress.append(closes);
    }
    const data = view?.entry ?? null, meter = el('progress', 'cc-aw-tour-meter');
    meter.max = 12;
    meter.value = data?.wins ?? 0;
    meter.setAttribute('aria-label', 'Tournament wins');
    const count = el('p', 'cc-aw-tour-tally');
    count.textContent = `${data?.wins ?? 0}/12 wins · ${data?.losses ?? 0}/3 losses`;
    const list = el('ol', 'cc-aw-tour-prizes');
    for (const [wins, name] of prizes) {
      const item = el('li');
      const title = el('strong');
      title.textContent = `${name} Chest`;
      const detail = el('small');
      const claimed = data?.claimed.includes(wins);
      detail.textContent = claimed ? 'Claimed' : `${wins} wins`;
      item.dataset.state = claimed ? 'claimed' : (data?.wins ?? 0) >= wins ? 'ready' : 'locked';
      item.append(title, detail);
      list.append(item);
    }
    this.progress.append(count, meter, list);
    const prior = view?.catchUp?.[0];
    const next = view
      ? view.active?.room && view.active.room === this.waitingForRoom
        ? { action: 'refresh' as const, label: 'Refresh score' }
        : view.active ? { action: 'start' as const, label: 'Resume round' }
        : prior ? { action: 'claim' as const, label: 'Claim previous reward', tier: prior.tier, period: prior.period }
        : tournamentAction(data)
      : { action: 'refresh' as const, label: 'Try again' };
    const primary = button(next.label, 'green aw-primary', () => {
      if (next.action === 'refresh') void this.load();
      else if (next.action !== 'done') void this.apply(next);
    });
    primary.disabled = loading || next.action === 'done';
    this.controls.append(primary);
  }

  private async apply(action: ApplyAction) {
    if (this.loading || !this.view) return;
    const { mode, view } = this;
    this.setPending(true, action.action === 'claim' ? 'Checking reward…' : 'Getting your run ready…');
    if (action.action === 'start') {
      if (view.active) {
        this.hooks.track?.(mode);
        this.hooks.play(view.active);
        return;
      }
      const response = await api<{ ticket: TournamentTicket }>(this.profile, 'tournament',
        { action: 'start', mode, deck: this.profile.deck.slice() });
      if (closeSheetHidden(this.root)) return;
      if (isError(response)) { this.setPending(false, response.message); return; }
      this.setPending(false);
      this.hooks.track?.(mode);
      this.hooks.play(response.ticket);
      return;
    }
    if (action.action === 'claim') {
      const response = await api<{ entry: TournamentEntry; reward: ChestReward }>(this.profile, 'tournament',
        { action: 'claim', mode, period: action.period ?? view.period, tier: action.tier });
      if (!isError(response)) await this.hooks.claim(response.reward).catch(() => undefined);
      if (closeSheetHidden(this.root)) return;
      if (isError(response)) { this.setPending(false, response.message); return; }
      void this.load(mode, 'Reward added to your account.');
      return;
    }
    const response = await api<TournamentView>(this.profile, 'tournament', { action: 'enter', mode });
    if (closeSheetHidden(this.root)) return;
    if (isError(response)) { this.setPending(false, response.message); return; }
    this.view = response;
    this.setPending(false);
  }
}
