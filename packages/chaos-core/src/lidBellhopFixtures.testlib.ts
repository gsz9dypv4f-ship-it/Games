// Test-only activation. No production app, progression, all-cards, or relay import.
import { CARDS, registerCard, type CardId, type ModEffect } from './balance';
import { CHAOS, type ChaosDef } from './chaos';
import { lids, bell } from './expansionNextFixtures.testlib';
import { nextExpansionUpgrades } from './expansionNextChaos';

export const lidBellhopCards={lidLarcenists:lids,bellhopBehemoth:bell} as const;
export type LidBellhopKey=keyof typeof lidBellhopCards;
type Effects=readonly [ModEffect,ModEffect,ModEffect,ModEffect];
const effects:Record<LidBellhopKey,Effects>={
 lidLarcenists:[{lidLatch:true},{lidSlide:true},{lidScramble:true},{lidParade:true}],
 bellhopBehemoth:[{bellStride:true},{bellRoom:true},{bellLobby:true},{bellGrand:true}],
};
export function activateLidBellhopFixture(key:LidBellhopKey){
 const card:CardId=lidBellhopCards[key];
 const design=nextExpansionUpgrades(key);
 const option=(i:0|1|2|3):ChaosDef=>{
  const {id,name,icon,rules,tier}=design[i]!;
  return {key:id,name,description:rules,icon,tier,effect:effects[key][i]};
 };
 const defs:[ChaosDef,ChaosDef,ChaosDef,ChaosDef]=[option(0),option(1),option(2),option(3)];
 CHAOS[card]=defs;
 registerCard({...CARDS[card],modifiers:defs.map(v=>({id:v.key,card,name:v.name,description:v.description,icon:v.icon,rarity:v.tier,effect:v.effect}))});
 return defs.map(d=>d.key);
}
