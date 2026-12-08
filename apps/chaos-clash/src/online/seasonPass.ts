import { type Profile } from '@games/chaos-core';
import { api, isError } from './account';
import { progressSync } from './progressSync';
import type { SeasonView } from '../ui/seasonPanel';

export function seasonPassApi(profile:Profile) {
  return {
    async read():Promise<SeasonView> {
      const reply=await api<SeasonView>(profile,'season-pass',{action:'read'});
      if(isError(reply))throw Error(reply.message);
      return reply;
    },
    async claim(season:number,milestone:number):Promise<SeasonView>{
      const reply=await api<SeasonView>(profile,'season-pass',{action:'claim',season,milestone});
      if(isError(reply))throw Error(reply.message);
      // Rewards are already committed server-side. Sync all pending local ops before
      // replacing inventory so a claim cannot stomp offline progress notifications.
      progressSync.soon(40);
      return reply;
    },
  };
}
