// Test-only registry; neither production apps nor the relay import this module.
import { CARDS, registerCard, type ModEffect } from './balance';
import { CHAOS, type ChaosDef } from './chaos';
import { jet, brass } from './expansionNextFixtures.testlib';
import { nextExpansionUpgrades } from './expansionNextChaos';
const cards={jetRinkCourier:jet,theGrandBrass:brass} as const;
type Key=keyof typeof cards;
type Set=readonly [ModEffect,ModEffect,ModEffect,ModEffect];
const payload:Record<Key,Set>={
 jetRinkCourier:[{jetWax:true},{jetLaces:true},{jetRail:true},{jetNoBrakes:true}],
 theGrandBrass:[{brassMute:true},{brassPickup:true},{brassChair:true},{brassOvation:true}],
};
export function activateJetBrassFixture(key:Key) {
 const card=cards[key],rows=nextExpansionUpgrades(key),fx=payload[key];
 const mk=(i:0|1|2|3):ChaosDef=>{
  const {id,name,tier,icon,rules}=rows[i]!;
  return {key:id,name,tier,icon,description:rules,effect:fx[i]};
 };
 const all:[ChaosDef,ChaosDef,ChaosDef,ChaosDef]=[mk(0),mk(1),mk(2),mk(3)];
 CHAOS[card]=all;
 registerCard({...CARDS[card],modifiers:all.map(c=>({id:c.key,card,name:c.name,description:c.description,icon:c.icon,rarity:c.tier,effect:c.effect}))});
 return all.map(v=>v.key);
}
