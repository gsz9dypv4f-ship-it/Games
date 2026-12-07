/** Design and tuning inputs for four upgrade choices per frontier card. */
import type { NextExpansionId } from './expansionNextIdentity';
import type { Tier, ChaosIcon } from './chaos';

type Option = readonly [key:string, name:string, icon:ChaosIcon, rules:string];
type Options = readonly [Option,Option,Option,Option];
const tiers:readonly Tier[]=['rare','epic','legendary','unstoppable'];
const byCard:Record<NextExpansionId,Options> = {
  checkoutChaos:[
    ['scanner','Faster Scanner','speed','Scan 4 ticks sooner; at least 12 ticks of warning.'],
    ['bagging','Bagging Area','zone','Sweep zone reaches 0.55 tiles wider without crossing lanes.'],
    ['trolley','Trolley Joust','knock','A moved cart can clip one small ground troop for 80 damage.'],
    ['closing','Closing Time','multi','Sort up to 6 small ground troops in this lane and bank.'],
  ],
  bumperworks:[
    ['spring','Clock Spring','speed','Bumper is ready 10 ticks sooner after a real attack.'],
    ['cushion','Corner Cushion','shield','Gain 160 shielding on your first successful rebound.'],
    ['recoil','Recoil Rails','knock','Push distance grows up to 0.65 tiles, but can’t jump water or towers.'],
    ['gutter','Perfect Gutter','chain','A melee rebound can clip a second small ground troop.'],
  ],
  mutinyMoon:[
    ['chart','Star Chart','zone','Moonfall reaches 0.25 tiles farther against ground troops only.'],
    ['night','Long Night','speed','Recover 3 ticks faster after the third-shot moonfall lands.'],
    ['moonrise','Moonrise Volley','multi','First two ground shots mark one delayed chip hit each.'],
    ['umbra','Final Eclipse','blast','A delayed rim clips up to 2 ground troops the crash missed.'],
  ],
  sneakquake:[
    ['compass','Burrow Compass','zone','Search 0.5 tiles farther for one safe rear troop.'],
    ['trench','Soft Trench','speed','Emerge after 14 ticks of warning, then sprint briefly.'],
    ['shards','Shale Shower','blast','The outer rim chips one small troop missed by the eruption.'],
    ['reverse','Reverse Fault','knock','Shove up to 2 small troops without crossing water or towers.'],
  ],
  lidLarcenists:[
    ['latch','Reinforced Latch','shield','Each lid absorbs up to 25 more damage from its single guarded hit.'],
    ['slide','Downhill Slide','speed','Slide up to 0.75 tiles farther without crossing the bank.'],
    ['scramble','Triple Scramble','split','A lid pop slows one nearby small troop on this bank for 6 ticks.'],
    ['parade','Midnight Bin Parade','multi','Deploy a weaker fourth raccoon; its lid cannot spread the slow.'],
  ],
  stampSlam:[
    ['ink','Fresh Ink','zone','Each mark has a wider troop-only rim in its lane and bank.'],
    ['rapid','Rush Processing','speed','Later stamps land 2 ticks earlier; first warns for 10 ticks.'],
    ['carbon','Carbon Copy','echo','The last stamp marks a weak troop-only afterprint 8 ticks later.'],
    ['bottom','Bottom Line','blast','The last stamp gains a wider rim against ground troops only.'],
  ],
  bellhopBehemoth:[
    ['stride','Express Service','speed','A clean run arms the gong 0.55 tiles sooner.'],
    ['room','Room Service','reflect','First frontal gong guards against up to 90 damage for 14 ticks.'],
    ['lobby','Lobby Bell','stun','A landed gong stuns one nearby same-bank troop for 5 ticks.'],
    ['grand','Grand Check-In','knock','A landed gong shoves up to 2 small ground troops on this bank.'],
  ],
  whistleworks:[
    ['valve','Fresh Valve','speed','Each warning puff recovers 3 ticks faster; finish is unchanged.'],
    ['throat','Brass Throat','zone','Widen the corridor 0.3 tiles total.'],
    ['after','Steam Encore','echo','A finishing chord echoes a weaker hit to one other flyer.'],
    ['choir','Boiler Choir','multi','Build to a stronger chord with three stronger warning puffs.'],
  ],
  jetRinkCourier:[
    ['wax','Fresh Wax','speed','Reach full momentum 0.4 tiles earlier.'],
    ['lace','Locking Laces','shield','Block up to 48 damage once while skating a long straight.'],
    ['rail','Ricochet Rail','knock','A stored-turn hit skids a small troop sideways on this bank.'],
    ['rink','No Brakes','leap','First stored-turn hit hits harder and clips one nearby troop.'],
  ],
  magmaMail:[
    ['route','Priority Route','speed','Delivery is 3 ticks faster, with at least 18 ticks of warning.'],
    ['hot','Heatproof Seal','trail','A 16-tick trail slows up to 3 small troops outside the blast.'],
    ['receipt','Signed Receipt','blast','Inner delivery hit deals 11% more damage to ground troops.'],
    ['parcel','Oversize Parcel','nuke','Outer blast grows by 0.42 tiles against ground troops only.'],
  ],
  theGrandBrass:[
    ['mute','Harmonic Mute','zone','First wave reaches 0.35 tiles farther against troops only.'],
    ['pickup','Crescendo Pickup','speed','Recover sooner after Finale without changing its beat timings.'],
    ['chair','First Chair','stun','Second wave interrupts the closest surviving troop for 7 ticks.'],
    ['ovation','Standing Ovation','blast','The last note reaches farther against troops, not towers.'],
  ],
  zeppelinZapper:[
    ['cable','Braid Cable','chain','The secondary arc can reach a troop 0.4 tiles farther away.'],
    ['keel','Storm Keel','shield','A landed arc grants 72 shielding for 25 ticks; does not stack.'],
    ['mast','Galvanised Mast','stun','The accepted secondary troop is briefly interrupted for 4 ticks.'],
    ['blue','Blue Flash','blast','The single secondary arc deals 65% shot damage to that troop.'],
  ],
};
export function nextExpansionUpgrades(card:NextExpansionId) {
  return byCard[card].map(([key,name,icon,rules],i)=>({
    id:card+':'+key,name,icon,rules,tier:tiers[i]!,
  }));
}
