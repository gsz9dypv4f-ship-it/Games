// Test-only activation. Runtime apps, relay and rewards do not import this module.
import { CARDS, registerCard, type ModEffect } from './balance';
import { CHAOS, type ChaosDef } from './chaos';
import { magma, moon } from './expansionNextFixtures.testlib';
import { nextExpansionUpgrades } from './expansionNextChaos';

const cards={magmaMail:magma,mutinyMoon:moon} as const;
type Key=keyof typeof cards;
type Upgrades=readonly [ModEffect,ModEffect,ModEffect,ModEffect];
const implementations:Record<Key,Upgrades>={
 magmaMail:[{magmaPriority:true},{magmaSeal:true},{magmaReceipt:true},{magmaOversize:true}],
 mutinyMoon:[{moonChart:true},{moonRecover:3},{moonRise:true},{moonEclipse:true}],
};
export function activateMagmaMoonFixture(key:Key) {
 const id=cards[key], design=nextExpansionUpgrades(key), payload=implementations[key];
 const def=(i:0|1|2|3):ChaosDef=>{
  const {id:m,name,icon,rules,tier}=design[i]!;
  return {key:m,name,icon,tier,description:rules,effect:payload[i]};
 };
 const defs:[ChaosDef,ChaosDef,ChaosDef,ChaosDef]=[def(0),def(1),def(2),def(3)];
 CHAOS[id]=defs;
 registerCard({...CARDS[id],modifiers:defs.map(v=>({id:v.key,card:id,name:v.name,description:v.description,icon:v.icon,rarity:v.tier,effect:v.effect}))});
 return defs.map(v=>v.key);
}
