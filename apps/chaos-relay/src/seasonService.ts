/** Private Directory adapter. Call only after account authentication; no claim accepts a result or amount. */
import { SEASON_LENGTH, seasonAt, type Profile } from '@games/chaos-core';
import type { SeasonLedger } from './seasonLedger';
import { applySeasonPrize, type SeasonPrize } from './seasonPrizes';

type Body = { action?: unknown; season?: unknown; milestone?: unknown };
type View = NonNullable<ReturnType<SeasonLedger['read']>>;
export type SeasonServiceResult = { status:200; body:View & { award?:SeasonPrize } }
  | { status:400|409; body:{ error:string; message:string } };
export type SeasonProfileStore = {
  load(owner:string): Profile|null;
  /** Same Directory database as the ledger. Write the economy version in the active transaction. */
  save(owner:string,profile:Profile): boolean;
  onClaim?(owner:string,season:number,milestone:number):void;
};

export function seasonRequest(
  ledger: SeasonLedger, inventory:SeasonProfileStore, authenticatedOwner:string, body:Body, now:number,
):SeasonServiceResult {
  const status=ledger.read(authenticatedOwner,now);
  if (!status) return {status:409,body:{error:'season_unavailable',message:'The next Season Pass is not open yet.'}};
  if (body.action==='read') return {status:200,body:status};
  if (body.action!=='claim' || typeof body.season!=='number' || typeof body.milestone!=='number'
    || !Number.isSafeInteger(body.season) || !Number.isSafeInteger(body.milestone)) {
    return {status:400,body:{error:'bad_request',message:'Pick a Season Pass milestone first.'}};
  }
  const epoch=status.window.startsAt-status.window.id*SEASON_LENGTH;
  const target=seasonAt(epoch+body.season*SEASON_LENGTH,epoch);
  const milestone=body.milestone;
  let grant:SeasonPrize|null=null;
  const claimed=target && ledger.claim(authenticatedOwner,target.id,milestone,now,()=>{
    const profile=inventory.load(authenticatedOwner);
    if (!profile) return false;
    // A rejected ledger transaction must not mutate a cached profile owned by its caller.
    const fresh=structuredClone(profile);
    grant=applySeasonPrize(fresh,target,milestone);
    if (!grant || !inventory.save(authenticatedOwner,fresh)) return false;
    inventory.onClaim?.(authenticatedOwner,target.id,milestone);
    return true;
  });
  if (!claimed || !grant) {
    return {status:409,body:{error:'season_claim',message:'This milestone is locked, unavailable, or already claimed.'}};
  }
  return {status:200,body:{...ledger.read(authenticatedOwner,now)!,award:grant}};
}
