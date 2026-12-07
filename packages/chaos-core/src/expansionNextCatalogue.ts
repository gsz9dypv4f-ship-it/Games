// Shared preview candidate data. The browser and relay read the same immutable
// roster. This checkout is private until media, replay and online checks pass.
import type { AbilityDef, CardDef, ModDef, ModEffect, SpellStats, UnitStats } from './balance';
import { nextExpansionUpgrades } from './expansionNextChaos';
import { NEXT_EXPANSION, type NextExpansionId } from './expansionNextIdentity';

const units = {
  bumperworks: {hp:2250,damage:224,speed:0,hitSpeed:.85,range:2.75,sight:4.4,radius:.7,targets:'ground',lifetime:36},
  whistleworks: {hp:1490,damage:206,speed:0,hitSpeed:.85,range:6.4,sight:6.4,radius:.7,targets:'air',lifetime:35},
  sneakquake: {hp:1110,damage:152,hitSpeed:1.15,speed:1.38,range:.65,sight:5.9,radius:.65,targets:'ground'},
  mutinyMoon: {hp:690,damage:100,hitSpeed:1.48,speed:1.03,range:2.9,sight:5.75,radius:.66,flying:true,targets:'both',projectile:'bolt'},
  lidLarcenists: {hp:140,damage:47,hitSpeed:.95,speed:1.52,range:.42,sight:5,radius:.30,targets:'ground',count:3},
  bellhopBehemoth: {hp:1820,damage:181,hitSpeed:1.55,speed:1.04,range:.8,sight:6,radius:.89,targets:'ground'},
  jetRinkCourier: {hp:775,damage:112,hitSpeed:.96,speed:1.57,range:.78,sight:6,radius:.43,targets:'ground'},
  theGrandBrass: {hp:3290,damage:167,hitSpeed:1.6,speed:.97,range:1.06,sight:6,radius:.82,targets:'ground'},
  zeppelinZapper: {hp:631,damage:88,hitSpeed:1.63,speed:1.02,range:3.8,sight:6.2,radius:.71,targets:'both',flying:true,projectile:'laser'},
} as const satisfies Partial<Record<NextExpansionId,UnitStats>>;
const spells = {
  checkoutChaos: {radius:3.8,damage:0,towerFactor:0,delay:.85},
  stampSlam: {radius:1.19,damage:180,towerFactor:1/3,delay:.5},
  magmaMail: {radius:3.22,damage:805,towerFactor:.25,delay:1.2},
} as const satisfies Partial<Record<NextExpansionId,SpellStats>>;
const abilities: Partial<Record<NextExpansionId,AbilityDef>> = {
  theGrandBrass: {name:'Finale',description:'Play three widening waves. The second briefly interrupts troops; the last hits hardest.',cost:2,cooldown:16,effect:{kind:'finale',towerFactor:.23}},
};
type Four = readonly [ModEffect,ModEffect,ModEffect,ModEffect];
const effects: Record<NextExpansionId,Four> = {
  checkoutChaos:[{checkoutWarningCut:4},{checkoutLaneAdd:.55},{checkoutBump:true},{checkoutBatch:true}],
  stampSlam:[{stampInkAdd:.18},{stampRush:true},{stampCarbon:true},{stampFinal:true}],
  bumperworks:[{bumperRecover:10},{bumperCushion:160},{bumperThrowAdd:.65},{bumperExtra:true}],
  whistleworks:[{whistleFresh:3},{whistleWidthAdd:.15},{whistleEcho:true},{whistleChoir:true}],
  sneakquake:[{sneakCompass:true},{sneakTrench:true},{sneakShards:true},{sneakReverse:true}],
  mutinyMoon:[{moonChart:true},{moonRecover:3},{moonRise:true},{moonEclipse:true}],
  lidLarcenists:[{lidLatch:true},{lidSlide:true},{lidScramble:true},{lidParade:true}],
  bellhopBehemoth:[{bellStride:true},{bellRoom:true},{bellLobby:true},{bellGrand:true}],
  jetRinkCourier:[{jetWax:true},{jetLaces:true},{jetRail:true},{jetNoBrakes:true}],
  theGrandBrass:[{brassMute:true},{brassPickup:true},{brassChair:true},{brassOvation:true}],
  magmaMail:[{magmaPriority:true},{magmaSeal:true},{magmaReceipt:true},{magmaOversize:true}],
  zeppelinZapper:[{zapCable:true},{zapKeel:true},{zapMast:true},{zapBlue:true}],
};
export function expansionModifiers(card:NextExpansionId):ModDef[] {
  return nextExpansionUpgrades(card).map(({id,name,icon,rules,tier},i)=>({
    id,card,name,icon,description:rules,rarity:tier,effect:effects[card][i]!,
  }));
}
export const NEXT_CARD_IDS: readonly NextExpansionId[] = NEXT_EXPANSION.map(([id])=>id);
export const NEXT_ARENA_CARDS = NEXT_EXPANSION.map(([id,,,,,arena])=>[id,arena-1] as const);
export const NEXT_CARD_CATALOGUE = Object.fromEntries(NEXT_EXPANSION.map(([id,name,rarity,kind,cost,_arena,description])=>[
  id,{id,name,rarity,kind,cost,description,icon:'',art:'cards/'+id+'.webp',
    ...(id in units?{unit:units[id as keyof typeof units]}:{spell:spells[id as keyof typeof spells]}),
    ...(abilities[id]?{ability:abilities[id]}:{})} satisfies Omit<CardDef,'modifiers'>,
])) as Record<NextExpansionId,Omit<CardDef,'modifiers'>>;
