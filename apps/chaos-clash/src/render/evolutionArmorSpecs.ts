// Only checksum-reviewed stock attachments can request one of these authored packs.
export const EVOLUTION_ARMOR = {
  woollyMammoth:{ name:'permafrost-stampede', meshPrefix:'permafrost', parts:[['head',216],['hull',616]] },
  streetBrawler:{ name:'corner-breaker', meshPrefix:'corner-breaker', parts:[['forearm.L',120],['hand.L',56]] },
  cyberYeti:{ name:'thermal-clap', meshPrefix:'thermal-clap', parts:[['head',88],['arm.L',64],['arm.R',64]] },
} as const;

export type ArmorCard = keyof typeof EVOLUTION_ARMOR;
export type ArmorSpec = typeof EVOLUTION_ARMOR[ArmorCard];
export type ArmorBindings = {card:ArmorCard; bones: readonly number[]};

export function armorBindings(card:ArmorCard, bones:readonly {name:string}[]): ArmorBindings | undefined {
  const clean=(name:string)=>name.replace(/\./g,'');
  const byPart=EVOLUTION_ARMOR[card].parts.map(([name])=>bones.findIndex(b=>clean(b.name)===clean(name)));
  return byPart.some(i=>i<0)||new Set(byPart).size!==byPart.length?undefined:{card,bones:byPart};
}
