// Fixtures only. Neither these cards nor their upgrade ids are in the shipped roster.
import { CARDS, registerCard, type CardId, type ModEffect } from './balance';
import { CHAOS, type ChaosDef } from './chaos';
import { bumper, whistle } from './expansionNextFixtures.testlib';
import { nextExpansionUpgrades } from './expansionNextChaos';

export const defensiveUpgradeCards = { bumperworks:bumper, whistleworks:whistle } as const;
type DefensiveId = keyof typeof defensiveUpgradeCards;
type Effects = readonly [ModEffect,ModEffect,ModEffect,ModEffect];
const effects:Record<DefensiveId,Effects> = {
  bumperworks:[{bumperRecover:10},{bumperCushion:160},{bumperThrowAdd:.65},{bumperExtra:true}],
  whistleworks:[{whistleFresh:3},{whistleWidthAdd:.15},{whistleEcho:true},{whistleChoir:true}],
};

export function activateDefensiveUpgradeFixture(card:DefensiveId) {
  const id:CardId=defensiveUpgradeCards[card];
  const sheet=nextExpansionUpgrades(card), payload=effects[card];
  const def=(i:0|1|2|3):ChaosDef=>{
    const {name,icon,rules,tier,id:mod}=sheet[i]!;
    return {key:mod,name,description:rules,icon,tier,effect:payload[i]};
  };
  const defs=[def(0),def(1),def(2),def(3)] as [ChaosDef,ChaosDef,ChaosDef,ChaosDef];
  CHAOS[id]=defs; // opts a dev-only registered card into modern (not migrated) tier names
  registerCard({...CARDS[id],modifiers:defs.map(v=>({
    id:v.key,card:id,name:v.name,description:v.description,icon:v.icon,rarity:v.tier,effect:v.effect,
  }))});
  return defs.map(v=>v.key);
}
