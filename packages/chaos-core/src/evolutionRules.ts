/** Draft evolution tuning. No renderer or released sim is coupled to these prototypes yet. */
import type { CardId } from './balance';

export type EvolutionId = 'scrapBot'|'streetBrawler'|'cyberYeti'|'woollyMammoth'|'freezePulse'|'stormWyrm';
type Tuning = { key:string; name:string; colour:string; copies:1|2; effect:string };
export const EVOLUTIONS = {
  scrapBot: { key:'salvageShield',name:'Salvage Shield',colour:'#ffc568',copies:2,effect:'Starts with a short-lived scrap shell; it breaks on sustained hits.' },
  streetBrawler: { key:'cornerBreaker',name:'Corner Breaker',colour:'#ff9f70',copies:2,effect:'The first strike clips nearby enemies, never a second tower.' },
  cyberYeti: { key:'whiteoutGuard',name:'Whiteout Guard',colour:'#8df9ff',copies:2,effect:'Landing an early hit leaves a short, small frost patch.' },
  woollyMammoth: { key:'permafrostStampede',name:'Permafrost Stampede',colour:'#e3c1ff',copies:1,effect:'The first stomp sends a broad slowing wave through nearby troops.' },
  freezePulse: { key:'doubleChill',name:'Double Chill',colour:'#b7f9ff',copies:2,effect:'A brief second chill slows enemies instead of freezing them again.' },
  stormWyrm: { key:'thunderWake',name:'Thunder Wake',colour:'#ffe888',copies:1,effect:'Tempest Dive leaves a momentary arc that hits nearby troops.' },
} satisfies Record<EvolutionId,Tuning>;
export const EVOLUTION_IDS=Object.freeze(Object.keys(EVOLUTIONS) as EvolutionId[]);

export function isEvolutionId(value:unknown): value is EvolutionId {
  return typeof value==='string' && Object.hasOwn(EVOLUTIONS,value);
}

export const SHARDS_TO_UNLOCK=6;
export type OwnedEvolution = { unlocked: readonly EvolutionId[]; equipped?: EvolutionId };
export type EvolutionMeter = { equipped?:EvolutionId; charge:number };
type Turn = { state:EvolutionMeter; evolve:boolean };

/** Use the account's server-loaded unlocks with the effective deck, not with a room hello or a stale deck. */
export function evolutionForDeck(owned:OwnedEvolution,deck:readonly CardId[],competitive:boolean):EvolutionId|undefined {
  const equipped=owned.equipped;
  return competitive && isEvolutionId(equipped) && owned.unlocked.includes(equipped) && deck.includes(equipped) ? equipped : undefined;
}

/** No clocks or randomness. Queue on a *confirmed* deploy, not on attempts, previews, or retries. */
export function evolutionOnDeploy(state:EvolutionMeter,card:CardId,accepted:boolean):Turn {
  const id=state.equipped;
  if (!id || !accepted || card!==id) return {state,evolve:false};
  const limit=EVOLUTIONS[id].copies;
  if (state.charge >= limit) return {state:{equipped:id,charge:0},evolve:true};
  return {state:{equipped:id,charge:state.charge+1},evolve:false};
}

/** A fresh seat for every match, including rematches. An absent slot cannot change play or RNG. */
export function emptyEvolutionMeter(equipped?:EvolutionId):EvolutionMeter {
  return equipped ? {equipped,charge:0} : {charge:0};
}
