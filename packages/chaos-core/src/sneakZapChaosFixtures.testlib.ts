// Test-only activation. Not imported by the relay, game, or prize catalogue.
import { CARDS, registerCard, type ModEffect } from './balance';
import { CHAOS, type ChaosDef } from './chaos';
import { sneak,zap } from './expansionNextFixtures.testlib';
import { nextExpansionUpgrades } from './expansionNextChaos';

const cards={sneakquake:sneak,zeppelinZapper:zap} as const;
type Key=keyof typeof cards;
type Effects=readonly [ModEffect,ModEffect,ModEffect,ModEffect];
const upgrades:Record<Key,Effects>={
 sneakquake:[{sneakCompass:true},{sneakTrench:true},{sneakShards:true},{sneakReverse:true}],
 zeppelinZapper:[{zapCable:true},{zapKeel:true},{zapMast:true},{zapBlue:true}],
};
export function activateSneakZapFixture(key:Key) {
 const id=cards[key],rows=nextExpansionUpgrades(key),effects=upgrades[key];
 const def=(i:0|1|2|3):ChaosDef=>{
  const {id:m,name,icon,rules,tier}=rows[i]!;
  return {key:m,name,icon,tier,description:rules,effect:effects[i]};
 };
 const defs:[ChaosDef,ChaosDef,ChaosDef,ChaosDef]=[def(0),def(1),def(2),def(3)];
 CHAOS[id]=defs;
 registerCard({...CARDS[id],modifiers:defs.map(v=>({id:v.key,card:id,name:v.name,description:v.description,icon:v.icon,rarity:v.tier,effect:v.effect}))});
 return defs.map(v=>v.key);
}
