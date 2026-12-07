// Server-stored progress on the phone's side. Every change to cards, coins, gems or chests
// goes through `act()`: it is applied here at once (so the game works offline, e.g. battles
// against bots on a plane), saved in a queue, and sent to the relay. The relay applies the
// same changes with its own checks and sends back its copy, which replaces ours (changes it
// hasn't seen yet are applied again on top). Rules: @games/chaos-core progress.ts.
import { adoptProgress, applyOp, progressOf, TROPHY_ROAD, type BattleSummary, type OpResult, type Profile, type ProgressOp, type ServerProgress, type TimedOp } from '@games/chaos-core';
import { api, apiBase, isError } from './account';
import { reapplyPreviewUnlocks } from '../dev/previewUnlocks';

const KEY = 'chaos-clash.progress-sync';
/** most changes kept while offline (a battle is a few KB) */
const MAX_QUEUE = 400;

interface Item { op: TimedOp; summary?: BattleSummary; authoritative?: true }
interface State { ops: Item[]; synced: boolean; offset: number; ver: number }
interface SyncReply { progress: ServerProgress; ver: number; applied: number; rejected: Array<{ i: number; reason: string }>; now: number; migrated: boolean; cut: string[]; vtrophies: number; rank: number | null }

export type SyncStatus = 'local' | 'synced' | 'waiting' | 'syncing';
export interface SyncInfo { status: SyncStatus; waiting: number; rejected: number; cut: string[]; migrated: boolean; vtrophiesChange: number; lastSync: number | null }

function loadState(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null;
    if (s && Array.isArray(s.ops)) return { ops: s.ops, synced: !!s.synced, offset: Number(s.offset) || 0, ver: Number(s.ver) || 0 };
  } catch { /* none */ }
  return { ops: [], synced: false, offset: 0, ver: 0 };
}

export class ProgressSync {
  private state = loadState();
  private p: Profile | null = null;
  private save: () => void = () => undefined;
  private busy = false;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSync: number | null = null;
  /** bumped when a save code swaps the player: an answer for the old player is thrown away */
  private gen = 0;
  /** called after each sync (new numbers to show, and what the server refused) */
  onSynced: (info: SyncInfo) => void = () => undefined;

  init(p: Profile, save: () => void) {
    this.p = p;
    this.save = save;
    addEventListener('online', () => this.soon(200));
  }

  /** online play switched on: the server keeps the progress */
  get enabled() { return apiBase() !== null; }
  /** the server's clock (chest timers use it, so a phone with a wrong clock can't open chests early) */
  now() { return Date.now() + this.state.offset; }

  info(extra: Partial<SyncInfo> = {}): SyncInfo {
    const status: SyncStatus = !this.enabled ? 'local' : this.busy ? 'syncing' : this.state.ops.length || !this.state.synced ? 'waiting' : 'synced';
    return { status, waiting: this.state.ops.length, rejected: 0, cut: [], migrated: false, vtrophiesChange: 0, lastSync: this.lastSync, ...extra };
  }

  /** Change the progress. Same result as calling the core function directly; also queued for the server. */
  act(op: ProgressOp, summary?: BattleSummary): OpResult {
    const p = this.p!;
    const t = { ...op, at: this.now(), tz: new Date().getTimezoneOffset() } as TimedOp;
    const r = applyOp(p, t, { summary, verifiedTrophies: p.account?.vtrophies });
    const changed = r.ok && !(op.t === 'quests' && r.value === false) && !(op.t === 'pending' && (r.value as unknown[]).length === 0);
    if (changed && this.enabled) {
      this.state.ops.push(summary ? { op: t, summary } : { op: t });
      if (this.state.ops.length > MAX_QUEUE) this.state.ops.splice(0, this.state.ops.length - MAX_QUEUE);
      this.persist();
      this.soon(op.t === 'quests' ? 3000 : 250);
    }
    return r;
  }

  /** Verified milestones never enter the local profile before the relay accepts them. */
  async confirmRoadReward(index:number):Promise<'confirmed'|'waiting'|'locked'> {
    const p=this.p, milestone=TROPHY_ROAD[index], gen=this.gen;
    if(!p?.account || !milestone?.verified || !this.enabled || p.road.claimed.includes(index)
      || (p.account.vtrophies??0)<milestone.trophies)return 'locked';
    if(!this.state.synced){
      await this.sync();
      if(gen!==this.gen || !this.state.synced)return 'waiting';
    }
    if(!this.state.ops.some(it=>it.op.t==='road' && it.op.i===index)){
      if(this.state.ops.length>=MAX_QUEUE)return 'waiting';
      this.state.ops.push({op:{t:'road',i:index,at:this.now(),tz:new Date().getTimezoneOffset()},authoritative:true});
      this.persist();
    }
    const result=await this.sync();
    if(gen!==this.gen)return 'waiting';
    if(p.road.claimed.includes(index))return 'confirmed';
    if(!result || this.state.ops.some(it=>it.op.t==='road'&&it.op.i===index)){
      this.soon(250);
      return 'waiting';
    }
    return 'locked';
  }

  /** a save code was loaded (maybe another player): start over with that player's server copy */
  reset() {
    this.state = { ops: [], synced: false, offset: this.state.offset, ver: 0 };
    this.gen++;
    this.persist();
    this.soon(50);
  }

  soon(ms = 250) {
    if (!this.enabled || !this.p) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.sync(); }, ms);
  }

  async sync(): Promise<SyncInfo | null> {
    const p = this.p;
    if (!p || !this.enabled) return null;
    if (this.busy) { this.again = true; return null; }
    this.busy = true;
    const sent = this.state.ops.slice(0, 200);
    const t0 = Date.now();
    const vBefore = p.account?.vtrophies ?? 0;
    const gen = this.gen;
    const r = await api<SyncReply>(p, 'sync', { ops: sent.map((x) => x.op), ...(this.state.synced ? {} : { migrate: progressOf(p) }) });
    this.busy = false;
    // a save code was loaded while this was on its way: that answer was for the old player
    if (gen !== this.gen) { this.again = false; this.soon(50); return null; }
    if (isError(r) || !r.progress) {
      // offline (or the server had a problem): keep everything and try again later
      this.soon(30_000);
      const info = this.info();
      this.onSynced(info);
      return info;
    }
    this.state.offset = Math.round(r.now - (t0 + Date.now()) / 2);
    // the server's copy, plus whatever changed here since that request left
    const rest = this.state.ops.slice(r.migrated ? sent.length : r.applied);
    const deckBefore = [...p.deck];
    adoptProgress(p, r.progress);
    reapplyPreviewUnlocks(p, deckBefore);
    if (p.account) { p.account.vtrophies = r.vtrophies; p.account.rank = r.rank; }
    for (const x of rest) if(!x.authoritative)applyOp(p, x.op, { summary: x.summary, verifiedTrophies: r.vtrophies });
    this.state = { ...this.state, ops: rest, synced: true, ver: r.ver };
    this.lastSync = Date.now();
    this.persist();
    this.save();
    const info = this.info({ rejected: r.rejected.length, cut: r.cut, migrated: r.migrated, vtrophiesChange: r.vtrophies - vBefore });
    this.onSynced(info);
    if (rest.length || this.again) { this.again = false; this.soon(50); }
    return info;
  }

  private persist() {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch { /* private mode: lives for this session */ }
  }
}

export const progressSync = new ProgressSync();
