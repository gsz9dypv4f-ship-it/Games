import type { CardId, MasteryTally, Profile } from '@games/chaos-core';
import type { MasteryPanelModel } from '../ui/masteryPanel';
import { api, apiBase, isError } from './account';
import { progressSync } from './progressSync';

let capability: {base:string;expires:number;enabled:Promise<boolean>}|undefined;
async function masteryEnabled(): Promise<boolean> {
  const base=apiBase();
  if(!base)return false;
  if(capability?.base===base&&performance.now()<capability.expires)return capability.enabled;
  const enabled=fetch(base+'/health',{signal:AbortSignal.timeout(4000)}).then(async r=>{
    if(!r.ok)throw Error('Unavailable');
    return (await r.json() as {features?:{cardMastery?:boolean}}).features?.cardMastery===true;
  }).catch(()=>{if(capability?.base===base)capability=undefined;return false;});
  capability={base,expires:performance.now()+60_000,enabled};
  return enabled;
}

export async function cardMasteryModel(profile:Profile,card:CardId):Promise<MasteryPanelModel|undefined>{
  if(!await masteryEnabled())return;
  const request=async(action:'read'|'claim'|'equip',star?:number):Promise<MasteryTally|null>=>{
    const reply=await api<MasteryTally&{card:CardId;coins?:number}>(profile,'card-mastery',{action,card,star});
    if(isError(reply)||reply.card!==card)return null;
    if(reply.coins)progressSync.soon(40);
    return reply;
  };
  const tally=await request('read');
  return tally?{tally,claim:()=>request('claim'),equip:(star)=>request('equip',star)}:undefined;
}
