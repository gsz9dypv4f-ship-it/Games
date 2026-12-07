import { decodeReplay, encodeReplay, MAX_MATCH_TICKS, REPLAY_VERSION, ReplayRunner, supportedReplayVersion, type Simulation, type SimOptions, type Team } from '@games/chaos-core';

export interface HistoryEntry { id: string; when: number; opponent: string; result: 'win' | 'loss' | 'draw'; source: 'local' | 'online'; verified: boolean; team: Team; replay?: string }
const LIMIT = 20;
const REPLAY_BYTES = 170_000;
const prefix = 'chaos-clash.history.v1.';
const keyOf = (account?: string) => prefix + (account ? encodeURIComponent(account) : 'device');
function valid(x: unknown): x is HistoryEntry {
  if (!x || typeof x !== 'object') return false;
  const a = x as HistoryEntry;
  return typeof a.id === 'string' && a.id.length <= 120 && Number.isFinite(a.when) && typeof a.opponent === 'string'
    && ['win','loss','draw'].includes(a.result) && (a.team === 0 || a.team === 1) && ['local','online'].includes(a.source)
    && typeof a.verified === 'boolean' && (a.replay === undefined || (typeof a.replay === 'string' && a.replay.length <= REPLAY_BYTES));
}
export function readHistory(account?: string, storage?: Pick<Storage, 'getItem'>): HistoryEntry[] {
  try {
    const records: unknown = JSON.parse((storage ?? localStorage).getItem(keyOf(account)) ?? '[]');
    return Array.isArray(records) ? records.filter(valid).map(e => ({ ...e, verified: e.source === 'online' && e.verified })).sort((a,b)=>b.when-a.when).slice(0,LIMIT) : [];
  } catch { return []; }
}
/** Presentation-only storage; nothing here is ever submitted for progression or leaderboard points. */
export function recordHistory(account: string | undefined, row: HistoryEntry, storage?: Pick<Storage,'getItem'|'setItem'>) {
  if (row.replay && row.replay.length > REPLAY_BYTES) row = { ...row, replay: undefined };
  if (!valid(row)) return;
  const others = readHistory(account, storage);
  const old = others.find(e => e.id === row.id);
  const entry = { ...row, when: old?.when ?? row.when, verified: row.source === 'online' && row.verified,
    opponent: row.opponent.slice(0,90), replay: row.replay ?? old?.replay };
  const list = [entry, ...others.filter(e => e.id !== row.id)].sort((a,b)=>b.when-a.when).slice(0,LIMIT);
  // On a nearly full device keep the summary instead of losing the whole result.
  for (const rows of [list, list.map(({ replay: _replay, ...summary }) => summary)]) {
    try { (storage ?? localStorage).setItem(keyOf(account), JSON.stringify(rows)); return; } catch { /* Storage is optional. */ }
  }
}

export function localReplay(sim: Simulation, options: SimOptions) {
  return encodeReplay({v:REPLAY_VERSION,options,commands:sim.log.map(x=>({...x})),checkpoints:[{tick:sim.tick,hash:sim.hash()}],result:sim.result,ticks:sim.tick});
}
export function makeReplayRunner(text: string) {
  if (text.length > REPLAY_BYTES) throw Error('Replay is too large.');
  const replay=decodeReplay(text);
  if (!supportedReplayVersion(replay)) throw Error('Recorded with a different game version.');
  if (!Number.isInteger(replay.ticks) || replay.ticks<1 || replay.ticks>MAX_MATCH_TICKS || replay.commands.length>16000)
    throw Error('Invalid replay timeline.');
  return new ReplayRunner(replay);
}
