/** Server-only adapter from an already-authorized season milestone to actual inventory. */
import { arenaIndex, CARDS, chestPool, cosmeticById, grantCards, grantChest, owns, Rng, seasonTrack, type CardId, type ChestReward, type Profile, type SeasonWindow } from '@games/chaos-core';

export type SeasonMilestone = ReturnType<typeof seasonTrack>[number];
export type SeasonPrize = { kind: 'gold'|'gems'; count: number }
  | { kind: 'cards'; cards: ChestReward['cards'] }
  | { kind: 'chest'; reward: ChestReward }
  | { kind: 'emote'|'tower-skin'; id: string };
type CosmeticPrize = Extract<SeasonMilestone['reward'],{kind:'emote'|'tower-skin'}>;
export type SeasonCatalog = (reward: CosmeticPrize) => string | undefined;

const publishedLooks = [
  ['neon-afterdark','neonarcadesalute','skin.season.arcade-crown'],
  ['junkyard-jamboree','junkyardbonk','skin.season.copper-shift'],
  ['alien-bloom','alienblinks','skin.season.spore-night'],
  ['lab-breakout','labboil','skin.season.ionic-leak'],
] as const;

export const publishedSeasonCosmetic: SeasonCatalog = r => {
  const entry=publishedLooks[r.edition];
  if (!entry || entry[0]!==r.theme) return;
  const kind=r.kind==='emote'?'emote':'towerSkin';
  const look=cosmeticById(r.kind==='emote'?entry[1]:entry[2]);
  return look?.kind===kind && look.seasonEdition===r.edition ? look.id : undefined;
};

/** Invoked inside the same Directory storage transaction as the milestone claim. The caller must
 * persist the fresh profile and discard it if the transaction rolls back. Never accepts client
 * reward type/quantity or unlock IDs. Cosmetic grants wait for a registered published edition. */
export function applySeasonPrize(profile: Profile, season: SeasonWindow, milestone: number, catalog: SeasonCatalog = publishedSeasonCosmetic): SeasonPrize | null {
  const tier = seasonTrack(season.theme,season.id).find(t=>t.crowns===milestone);
  if (!tier || profile.tutorial !== 'done') return null;
  const r=tier.reward;
  switch (r.kind) {
    case 'gold': profile.coins+=r.count; return {kind:r.kind,count:r.count};
    case 'gems': profile.gems+=r.count; return {kind:r.kind,count:r.count};
    case 'chest': return {kind:r.kind,reward:grantChest(profile,r.chest,arenaIndex(profile.trophies))};
    case 'cards': {
      const rng = new Rng((profile.seed ^ Math.imul(season.id+1,0x5d51ac37) ^ Math.imul(milestone,0x92c635c1)) >>> 0);
      const pick=(rarity:'common'|'rare') => {
        const pool=chestPool().filter(c=>CARDS[c].rarity===rarity);
        return pool.length ? pool[rng.int(pool.length)] : undefined;
      };
      const common=pick('common'), rare=pick('rare');
      if (!common || !rare) return null;
      const rareCount=Math.floor(r.count/4);
      const add=(card:CardId,count:number) => {
        const isNew=!owns(profile,card);
        grantCards(profile,card,count);
        return {card,count,rarity:CARDS[card].rarity,isNew};
      };
      return {kind:r.kind,cards:[add(common,r.count-rareCount),add(rare,rareCount)]};
    }
    case 'emote':
    case 'tower-skin': {
      const id=catalog(r);
      if (!id) return null;
      if (!profile.cosmetics.owned.includes(id)) profile.cosmetics.owned.push(id);
      return {kind:r.kind,id};
    }
  }
}
