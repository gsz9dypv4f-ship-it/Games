import { expect, it } from 'vitest';
import { canEquipEmote, equipCosmetic, newProfile, profileFromProgress, progressOf, seasonAt, SEASON_START, SEASON_LENGTH } from '@games/chaos-core';
import { applySeasonPrize } from '../src/seasonPrizes';
const fixture=()=>{const p=newProfile(113355,'Rookie'); p.tutorial='done'; return p;};
const season=seasonAt(SEASON_START)!;

it('uses server tiers, the exact card count, and deterministic non-GOD bundles',()=>{
  const first=applySeasonPrize(fixture(),season,9,()=>undefined);
  expect(first).toEqual(applySeasonPrize(fixture(),season,9,()=>undefined));
  if(first?.kind!=='cards') throw Error('expected a bundle');
  expect(first.cards.map(r=>r.rarity)).toEqual(['common','rare']);
  expect(first.cards.reduce((s,c)=>s+c.count,0)).toBe(8);
  expect(applySeasonPrize(fixture(),season,4242,()=>undefined)).toBeNull();
});

it('uses the existing standard chest economy and leaves the tutorial untouched',()=>{
  const p=fixture(), p0=structuredClone(p);
  const r=applySeasonPrize(p,season,5,()=>undefined);
  expect(r?.kind).toBe('chest');
  expect(p.stats.chestsOpened).toBe((p0.stats.chestsOpened??0)+1);
  expect(p.tutorial).toBe('done');
  const blank=newProfile(2444,'New');
  const before=structuredClone(blank);
  expect(applySeasonPrize(blank,season,5,()=>undefined)).toBeNull();
  expect(blank).toEqual(before);
});

it('only awards the catalogued edition and does not mint duplicate cosmetic ownership',()=>{
  const p=fixture(), alternate=seasonAt(SEASON_START+SEASON_LENGTH*4)!;
  const catalog=({edition,kind}:{edition:number;kind:string})=>edition===0?`${kind}.first`:undefined;
  expect(alternate.theme).toBe(season.theme);
  expect(applySeasonPrize(p,alternate,35,catalog)).toEqual({kind:'gold',count:600});
  expect(applySeasonPrize(p,season,35,catalog)).toEqual({kind:'emote',id:'emote.first'});
  expect(applySeasonPrize(p,season,35,catalog)).toEqual({kind:'emote',id:'emote.first'});
  expect(p.cosmetics.owned.filter(id=>id==='emote.first')).toHaveLength(1);
});

it('grants a real premiere emote and tower trim that can be equipped only after award',()=>{
  const p=fixture();
  expect(canEquipEmote(p,'neonarcadesalute')).toBe(false);
  expect(equipCosmetic(p,'skin.season.arcade-crown')).not.toBeNull();
  expect(applySeasonPrize(p,season,35)).toEqual({kind:'emote',id:'neonarcadesalute'});
  expect(applySeasonPrize(p,season,77)).toEqual({kind:'tower-skin',id:'skin.season.arcade-crown'});
  const roundTrip=profileFromProgress(progressOf(p));
  expect(canEquipEmote(roundTrip,'neonarcadesalute')).toBe(true);
  expect(equipCosmetic(roundTrip,'skin.season.arcade-crown')).toBeNull();
  expect(roundTrip.cosmetics.owned).toEqual(expect.arrayContaining(['neonarcadesalute','skin.season.arcade-crown']));
});
