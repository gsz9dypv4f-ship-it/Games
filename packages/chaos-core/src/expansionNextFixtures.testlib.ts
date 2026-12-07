// This module is imported only by Vitest fixtures, never by the application/relay.
import { registerCard, type CardId } from "./balance";
export const checkout='checkoutChaos' as CardId;
export const stamp='stampSlam' as CardId;
for (const [id,name,cost,radius,damage,towerFactor,delay] of [
  [checkout,'Checkout Chaos',3,3.8,0,0,.85],[stamp,'Stamp Slam',3,1.02,105,1/3,.5],
] as const) {
  // Deliberately only in Vitest's isolated fixture module. Application and relay builds do not register these cards.
  registerCard({id,name,cost,kind:'spell',rarity:'rare',description:'Private test candidate',icon:'',dev:true,spell:{radius,damage,towerFactor,delay},modifiers:[]});
}
export const bumper='bumperworks' as CardId;
export const whistle='whistleworks' as CardId;
// A/B variants are test-only and use the same deck/seed schedule.
const draftVariant=process.env.NEXT_TUNE_VARIANT??'validated';
const bumperCheap=draftVariant==='cost3';
const releaseTrial=draftVariant==='rebound3'||draftVariant==='validated';
const bumperBumper=draftVariant==='impact3'||releaseTrial;
const whistleBuff=draftVariant==='whistle'||draftVariant==='validated';
for(const id of [bumper,whistle])registerCard({
  id,name:id,cost:id===bumper&&!bumperCheap&&!bumperBumper?4:3,kind:'building',rarity:'epic',description:'Private test candidate',icon:'',dev:true,
  unit:{hp:id===bumper?(releaseTrial?1800:bumperBumper?1750:bumperCheap?1480:1720):(whistleBuff?1320:1260),damage:id===bumper?(releaseTrial?175:bumperBumper?168:bumperCheap?146:158):(whistleBuff?181:173),speed:0,hitSpeed:.85,range:id===bumper?(bumperBumper?2.55:bumperCheap?2.25:2.16):6.4,sight:id===bumper?4.4:6.4,radius:.7,
    targets:id===bumper?'ground':'air',lifetime:id===bumper?(releaseTrial?36:!bumperCheap&&!bumperBumper?39:35):35},modifiers:[],
});
export const brass='theGrandBrass' as CardId;
registerCard({id:brass,name:'The Grand Brass',cost:7,kind:'unit',rarity:'mythic',icon:'',description:'Private Mythic fixture',dev:true,
  ability:{name:'Finale',description:'Three stepped sonic waves',cost:2,cooldown:16,effect:{kind:'finale',towerFactor:.23}},
  unit:{hp:2980,damage:155,hitSpeed:1.6,speed:.97,range:1.06,sight:6,radius:.82,targets:'ground'},modifiers:[],
});
export const sneak='sneakquake' as CardId;
export const moon='mutinyMoon' as CardId;
registerCard({id:sneak,name:'Sneakquake',cost:4,kind:'unit',rarity:'epic',description:'Private fixture',icon:'',dev:true,
  unit:{hp:1030,damage:144,hitSpeed:1.15,speed:1.38,range:.65,sight:5.9,radius:.65,targets:'ground'},modifiers:[]});
registerCard({id:moon,name:'Mutiny Moon',cost:5,kind:'unit',rarity:'legendary',description:'Private fixture',icon:'',dev:true,
  unit:{hp:690,damage:100,hitSpeed:1.48,speed:1.03,range:2.9,sight:5.75,radius:.66,flying:true,targets:'both',projectile:'bolt'},modifiers:[]});
export const lids='lidLarcenists' as CardId;
export const bell='bellhopBehemoth' as CardId;
export const jet='jetRinkCourier' as CardId;
export const magma='magmaMail' as CardId;
export const zap='zeppelinZapper' as CardId;
for(const [id,name,rarity,cost,unit] of [
 [lids,'Lid Larcenists','common',2,{hp:140,damage:47,hitSpeed:.95,speed:1.52,range:.42,sight:5,radius:.30,targets:'ground',count:3}],
 [bell,'Bellhop Behemoth','epic',5,{hp:1820,damage:181,hitSpeed:1.55,speed:1.04,range:.8,sight:6,radius:.89,targets:'ground'}],
 [jet,'Jet-Rink Courier','common',3,{hp:720,damage:105,hitSpeed:.96,speed:1.57,range:.78,sight:6,radius:.43,targets:'ground'}],
 [zap,'Zeppelin Zapper','epic',5,{hp:1130,damage:167,hitSpeed:1.33,speed:1.02,range:3.8,sight:6.2,radius:.71,targets:'both',flying:true,projectile:'laser'}],
] as const)registerCard({id,name,cost,kind:'unit',rarity,description:'Private fixture',icon:'',dev:true,unit,modifiers:[]});
registerCard({id:magma,name:'Magma Mail',cost:4,kind:'spell',rarity:'legendary',description:'Private fixture',icon:'',dev:true,
 spell:{radius:3.22,damage:805,towerFactor:.34,delay:1.2},modifiers:[]});
