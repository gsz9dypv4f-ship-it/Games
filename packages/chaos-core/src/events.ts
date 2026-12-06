/** Versioned event rules carried in confirmed match options and replay headers. */
import { CARDS, CARD_IDS, deckProblem, type CardId } from './balance';
import { Rng } from './rng';

export const EVENT_IDS = ['tripleElixir', 'draftChaos', 'mirrorMatch', 'allUnstoppable', 'suddenDeath'] as const;
export type ChaosEventId = typeof EVENT_IDS[number];
export interface ChaosEventRules { id: ChaosEventId; rotation: number; v: 1 }
export const EVENT_DAY_MS = 86_400_000;
export const EVENT_EPOCH = Date.UTC(2026, 0, 1);
export const EVENT_LEVEL = 5;
export const DRAFT_ROUNDS = 4;
export const DRAFT_PICK_MS = 15_000;
export const EVENT_DEFINITIONS = {
  tripleElixir: { name: 'Triple Elixir Mayhem', line: 'Triple elixir from the first tick.' },
  draftChaos: { name: 'Draft Chaos', line: 'Choose one of each pair. The other card goes to the opponent.' },
  mirrorMatch: { name: 'Mirror Match', line: 'Both players share the same deck and starting hand.' },
  allUnstoppable: { name: 'All-UNSTOPPABLE', line: 'Every card starts with its top Chaos upgrade.' },
  suddenDeath: { name: 'Sudden Death', line: 'The first tower to fall decides the battle, including side towers.' },
} satisfies Record<ChaosEventId, { name: string; line: string }>;

const modeFor = (rotation: number): ChaosEventId => EVENT_IDS[rotation % EVENT_IDS.length];
export function eventRotation(now: number) {
  const rotation = Math.max(0, Math.floor((now - EVENT_EPOCH) / EVENT_DAY_MS));
  return {
    rules: { id: modeFor(rotation), rotation, v: 1 } satisfies ChaosEventRules,
    endsAt: EVENT_EPOCH + (rotation + 1) * EVENT_DAY_MS,
    next: modeFor(rotation + 1),
    serverNow: now,
  };
}
export function isChaosEventRules(raw: unknown): raw is ChaosEventRules {
  if (!raw || typeof raw !== 'object') return false;
  const e = raw as Partial<ChaosEventRules>;
  return e.v === 1 && Number.isSafeInteger(e.rotation) && e.rotation! >= 0 && e.id === modeFor(e.rotation!);
}
export function eventDeck(seed: number): CardId[] {
  const rng = new Rng(seed ^ 0x4510ed09);
  const pool = CARD_IDS.filter(c => !CARDS[c].dev && CARDS[c].rarity !== 'god' && CARDS[c].rarity !== 'mythic');
  if (pool.length < 16) throw new Error('Event roster incomplete');
  const cards = rng.shuffle(pool);
  const anchors = new Set([
    cards.find(c => CARDS[c].kind === 'spell')!,
    cards.find(c => CARDS[c].unit?.targets !== undefined && CARDS[c].unit!.targets !== 'ground')!,
    cards.find(c => CARDS[c].kind === 'unit' && CARDS[c].cost >= 4)!,
  ]);
  return [...anchors, ...cards.filter(c => !anchors.has(c))].slice(0, 8);
}
export type DraftPair = [CardId, CardId];
export interface EventDraft {
  seed: number;
  round: number;
  deadline: number;
  choices: [0 | 1 | null, 0 | 1 | null];
  decks: [CardId[], CardId[]];
}
/** Recompute all cards from the rules seed. Distinct across both seats and all rounds. */
export function draftPairs(seed: number, round: number): [DraftPair, DraftPair] {
  if (!Number.isInteger(round) || round < 0 || round >= DRAFT_ROUNDS) throw new Error('Invalid draft round');
  const rng = new Rng(seed ^ 0x56a5e37b);
  const pool = CARD_IDS.filter(c => !CARDS[c].dev && CARDS[c].rarity !== 'god' && CARDS[c].rarity !== 'mythic');
  // The first round shares four early-cycle ground cards, the next offers air defence;
  // the remaining are a blind mix. Each player gets exactly two cards per round.
  const available = rng.shuffle(pool);
  const used = new Set<CardId>();
  const sample = (accept: (c:CardId)=>boolean) => Array.from({length:4},() => {
    const card=available.find(c=>!used.has(c)&&accept(c)) ?? available.find(c=>!used.has(c));
    if(!card) throw new Error('Draft roster incomplete');
    used.add(card);return card;
  });
  const all = [sample(c=>CARDS[c].kind==='unit'&&CARDS[c].cost<=3),sample(c=>!!CARDS[c].unit&&CARDS[c].unit!.targets!=='ground'),sample(c=>CARDS[c].kind==='spell'||CARDS[c].kind==='building'),sample(()=>true)];
  const x=all[round];
  return [[x[0],x[1]],[x[2],x[3]]];
}
export const newEventDraft = (seed: number, now: number): EventDraft => ({seed,round:0,deadline:now+DRAFT_PICK_MS,choices:[null,null],decks:[[],[]]});
export function autoDraftPick(d: EventDraft, seat: 0|1): 0|1 {
  const pair=draftPairs(d.seed,d.round)[seat];
  const blocks=d.decks[seat].filter(c=>CARDS[c].kind!=='unit').length;
  if(blocks>2 && CARDS[pair[0]].kind!==CARDS[pair[1]].kind) return CARDS[pair[0]].kind==='unit'?0:1;
  return (new Rng((d.seed ^ (seat+11)*48271 ^ (d.round+1)*87611)>>>0).int(2)) as 0|1;
}
export function finishDraftRound(d: EventDraft, now: number): EventDraft {
  if(d.round>=DRAFT_ROUNDS) return d;
  const [a,b]=draftPairs(d.seed,d.round), x=d.choices[0] ?? autoDraftPick(d,0), y=d.choices[1] ?? autoDraftPick(d,1);
  const decks:[CardId[],CardId[]]=[[...d.decks[0],a[x],b[1-y]],[...d.decks[1],b[y],a[1-x]]];
  if(d.round+1===DRAFT_ROUNDS && decks.some(deckProblem)) throw new Error('Illegal event draft deck');
  return {seed:d.seed,round:d.round+1,deadline:now+DRAFT_PICK_MS,choices:[null,null],decks};
}
export function eventReward(winner: 0|1|null, seat: 0|1, bot: boolean) {
  return winner===null ? {coins:30,gems:0} : winner===seat ? {coins:bot?55:100,gems:bot?0:2} : {coins:25,gems:0};
}
