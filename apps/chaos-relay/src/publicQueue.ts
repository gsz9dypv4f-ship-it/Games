/** Pure server queue transitions. Call under a short database transaction; do not claim rooms inside it. */
export const SEARCH_TTL = 25_000;
export const READY_TTL = 30_000;
export const JOIN_TTL = 40_000;
export type QueueMember = { owner: string; id: string; joined: number; seen: number; pair?: string };
export type QueuePair = {
  id: string;
  code: string;
  owners: [string, string];
  tickets: [string, string];
  ready: [boolean, boolean];
  until: number;
  stage: 'confirm' | 'claim' | 'issued';
};
export type QueueState = { members: QueueMember[]; pairs: QueuePair[] };
export type Launch = { id: string; code: string; owners: [string, string]; until: number };
export type QueueResponse = { state: 'searching' | 'confirming'; ticket: string } |
  { state: 'matched'; ticket: string; code: string } |
  { state: 'expired' | 'cancelled' };
export type Transition = { state: QueueState; reply: QueueResponse; launch?: Launch };
type Op = { kind: 'enter'; owner: string } | { kind: 'poll' | 'cancel'; owner: string; ticket: string };
type Tokens = { id(): string; code(): string; canPair?(a: string, b: string): boolean };
const MAX_WAITING = 1000;

function removePair(state: QueueState, pair: QueuePair, now: number) {
  state.pairs = state.pairs.filter(p => p.id !== pair.id);
  for (const m of state.members) if (m.pair === pair.id) {
    if (pair.stage === 'issued') m.seen = -Infinity;
    delete m.pair;
  }
  state.members = state.members.filter(m => now - m.seen < SEARCH_TTL);
}
function clean(state: QueueState, now: number) {
  for (const p of state.pairs) {
    const fresh = p.tickets.every(id => state.members.some(m => m.id === id && m.pair === p.id && now - m.seen < SEARCH_TTL));
    if (p.until <= now || (p.stage !== 'issued' && !fresh)) removePair(state, p, now);
  }
  state.members = state.members.filter(m => !!m.pair || now - m.seen < SEARCH_TTL);
}

export function transition(previous: QueueState, op: Op, now: number, tokens: Tokens): Transition {
  const state = structuredClone(previous);
  clean(state, now);
  let member = state.members.find(m => m.owner === op.owner);
  if (op.kind !== 'enter' && (!member || member.id !== op.ticket))
    return { state, reply: { state: 'expired' } };
  if (op.kind === 'cancel') {
    const pair = state.pairs.find(p => p.id === member!.pair);
    state.members = state.members.filter(m => m !== member);
    if (pair) removePair(state, pair, now);
    // Once issued, Room is authoritative for leaving an existing match.
    return { state, reply: { state: 'cancelled' } };
  }
  if (!member) {
    if (state.members.length >= MAX_WAITING) return { state, reply: { state: 'expired' } };
    member = { owner: op.owner, id: tokens.id(), joined: now, seen: now };
    state.members.push(member);
  }
  member.seen = now;
  let pair = state.pairs.find(p => p.id === member.pair);
  if (!pair) {
    const other = state.members.filter(m => m.owner !== member!.owner && !m.pair && (tokens.canPair?.(m.owner, member!.owner) ?? true))
      .sort((a, b) => a.joined - b.joined || a.owner.localeCompare(b.owner))[0];
    if (!other) return { state, reply: { state: 'searching', ticket: member.id } };
    pair = {
      id: tokens.id(), code: tokens.code(), owners: [other.owner, member.owner], tickets: [other.id, member.id],
      ready: [false, false], until: now + READY_TTL, stage: 'confirm',
    };
    other.pair = pair.id;
    member.pair = pair.id;
    state.pairs.push(pair);
  }
  if (pair.stage === 'issued') return { state, reply: { state: 'matched', ticket: member.id, code: pair.code } };
  if (op.kind === 'poll' && pair.stage === 'confirm') {
    const seat = pair.tickets[0] === member.id ? 0 : 1;
    pair.ready[seat] = true;
    if (pair.ready.every(Boolean)) {
      pair.stage = 'claim';
      pair.until = now + JOIN_TTL;
    }
  }
  return {
    state, reply: { state: 'confirming', ticket: member.id },
    // Repeating the same owner-bound Room reservation is idempotent, and recovers dropped replies.
    ...(pair.stage === 'claim' ? { launch: { id: pair.id, code: pair.code, owners: pair.owners, until: pair.until } } : {}),
  };
}

export function reserved(previous: QueueState, launch: Launch, now: number, result: 'accepted' | 'collision' | 'retry', nextCode: () => string): QueueState {
  const state = structuredClone(previous);
  clean(state, now);
  const pair = state.pairs.find(p => p.id === launch.id);
  if (!pair || pair.stage !== 'claim' || pair.code !== launch.code || pair.until !== launch.until) return state;
  if (result === 'accepted') pair.stage = 'issued';
  if (result === 'collision') pair.code = nextCode();
  // Transport uncertainty must retry the same code. It may already be claimed.
  return state;
}
