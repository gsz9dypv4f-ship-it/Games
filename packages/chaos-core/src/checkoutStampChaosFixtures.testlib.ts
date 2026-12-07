// Imported only by unit-test files. These IDs do not enter the shipped roster or rewards.
import { CARDS, registerCard, type ModEffect } from './balance';
import { CHAOS, type ChaosDef } from './chaos';
import { checkout, stamp } from './expansionNextFixtures.testlib';
import { nextExpansionUpgrades } from './expansionNextChaos';

const cards={checkoutChaos:checkout,stampSlam:stamp} as const;
type PrivateSpell=keyof typeof cards;
type Effects=readonly [ModEffect,ModEffect,ModEffect,ModEffect];
const effects:Record<PrivateSpell,Effects>={
  checkoutChaos:[{checkoutWarningCut:4},{checkoutLaneAdd:.55},{checkoutBump:true},{checkoutBatch:true}],
  stampSlam:[{stampInkAdd:.18},{stampRush:true},{stampCarbon:true},{stampFinal:true}],
};
export function activateCheckoutStampFixture(key:PrivateSpell) {
  const id=cards[key], rows=nextExpansionUpgrades(key), fx=effects[key];
  const make=(i:0|1|2|3):ChaosDef=>{
    const {id:mod,name,icon,tier,rules}=rows[i]!;
    return {key:mod,name,icon,tier,description:rules,effect:fx[i]};
  };
  const defs:[ChaosDef,ChaosDef,ChaosDef,ChaosDef]=[make(0),make(1),make(2),make(3)];
  CHAOS[id]=defs;
  registerCard({...CARDS[id],modifiers:defs.map(v=>({
    id:v.key,card:id,name:v.name,description:v.description,icon:v.icon,rarity:v.tier,effect:v.effect,
  }))});
  return defs.map(d=>d.key);
}
