// Shared identity and unlock data, with no rule initializers or runtime imports.
export const NEXT_EXPANSION = [
  ['checkoutChaos','Checkout Chaos','rare','spell',2,1,'Checkout conveyors move small ground troops into a marked lane pocket.'],
  ['bumperworks','Bumperworks','epic','building',3,2,'Spring bumpers throw a melee attacker towards midfield, clipping another ground enemy along the way.'],
  ['mutinyMoon','Mutiny Moon','legendary','unit',5,9,'Three orbiting moonlets set a rhythm; the third drops into a marked enemy pocket.'],
  ['sneakquake','Sneakquake','epic','unit',4,6,'Burrows once, then erupts beside the nearest rear troop on the same bank.'],
  ['lidLarcenists','Lid Larcenists','common','unit',2,3,'Three raccoons slide into battle behind single-hit bin-lid shields.'],
  ['stampSlam','Stamp Slam','rare','spell',3,1,'Three stamped impacts march along the selected lane.'],
  ['bellhopBehemoth','Bellhop Behemoth','epic','unit',5,8,'An uninterrupted stride loads a gong impact that bumps small enemies.'],
  ['whistleworks','Whistleworks','rare','building',2,5,'Wind-up whistles fire two puffs and a final airburst down a marked corridor.'],
  ['jetRinkCourier','Jet-Rink Courier','common','unit',3,2,'Stores momentum from a straight skate; on a tight turn it can spend it on one hit.'],
  ['magmaMail','Magma Mail','legendary','spell',3,7,'A marked delivery detonates on arrival; the hot ground slows surviving troops.'],
  ['theGrandBrass','The Grand Brass','mythic','unit',7,10,'Finale plays three widening, staggered waves, with an interrupt on the second.'],
  ['zeppelinZapper','Zeppelin Zapper','epic','unit',5,4,'The sky skiff stores a charge and arcs it once to a nearby second target.'],
] as const;
export type NextExpansionId = typeof NEXT_EXPANSION[number][0];
