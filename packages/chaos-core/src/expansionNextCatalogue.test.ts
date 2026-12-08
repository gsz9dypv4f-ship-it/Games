import { expect,it } from 'vitest';
import { CARDS,CARD_IDS,MOD_BY_ID } from './balance';
import { ARENAS,chestPool,newProfile,rollChest,STARTER_DECK,upgradeCost } from './economy';
import { BOT_MATCH_VERSION,botFor } from './botmatch';
import { hashCode,redeemCode } from './codes';
import { NEXT_CARD_IDS,NEXT_ARENA_CARDS } from './expansionNextCatalogue';
import { ReplayRecorder,playReplay,REPLAY_VERSION,supportedReplayVersion,type Replay } from './replay';
import past from './fixtures/frontier-pre-card-replays.json';
import { TIERS } from './chaos';
it('registers every art and modifier id once in the shared catalogue',()=>{
 expect(NEXT_CARD_IDS).toHaveLength(12);
 expect(new Set(CARD_IDS).size).toBe(CARD_IDS.length);
 expect(new Set(NEXT_ARENA_CARDS.map(([,arena])=>arena)).size).toBe(10);
 const ids=NEXT_CARD_IDS.flatMap(card=>{
  const def=CARDS[card];
  expect(def.dev).toBeUndefined();
  expect(def.art).toBe('cards/'+card+'.webp');
  expect(def.modifiers.map(m=>m.rarity)).toEqual(TIERS);
  expect(upgradeCost(card,1)?.copies).toBeGreaterThan(0);
  for(const m of def.modifiers) expect(MOD_BY_ID[m.id]).toEqual(m);
  return def.modifiers.map(m=>m.id);
 });
 expect(new Set(ids).size).toBe(48);
 for(const [card,arena] of NEXT_ARENA_CARDS) expect(ARENAS[arena]!.cards).toContain(card);
});
it('uses the existing all-card code/grant and chest paths including in Sunny Park',()=>{
 const p=newProfile(4), code='SYNTHETIC-NEXT-CATALOGUE-TEST';
 const salt='fixture-candidate', t=1796601600000;
 const got=redeemCode(p,code,[{hash:hashCode(code,salt),salt,reward:{type:'allCards'}}],t);
 expect(got.ok).toBe(true);
 for(const card of NEXT_CARD_IDS){
  expect(p.cards[card]).toBeTruthy();
  expect(chestPool()).toContain(card);
 }
 expect(Array.from({length:512},(_,seed)=>rollChest('chaos',0,seed).cards).flat().some(r=>r.card==='theGrandBrass')).toBe(true);
});
it('uses the frontier pools without replacing the calibrated Lab skill curve',()=>{
 expect(BOT_MATCH_VERSION).toBe(6);
 const topSeen=new Set(Array.from({length:500},(_,seed)=>botFor(seed,16000).deck).flat());
 expect(NEXT_CARD_IDS.every(id=>topSeen.has(id))).toBe(true);
 expect(botFor(135,16000).skill).toEqual(botFor(135,5000).skill);
});
it('replays a real new-catalog play and rejects it if mislabeled as old',()=>{
 const deck=['lidLarcenists',...STARTER_DECK.slice(1)] as const;
 const r=new ReplayRecorder({decks:[[...deck],[...STARTER_DECK]],seed:11});
 const hand=r.sim.players[0].hand;expect(hand.includes('lidLarcenists')).toBe(true);
 r.sim.queue({type:'play',card:'lidLarcenists',team:0,x:6,y:5,tick:0});
 for(let i=0;i<240;i++)r.step();
 const record=r.finish();expect(record.v).toBe(REPLAY_VERSION);expect(REPLAY_VERSION).toBe(7);
 expect(record.commands.some(c=>c.type==='play'&&c.card==='lidLarcenists')).toBe(true);
 expect(playReplay(record).ok).toBe(true);
 expect(supportedReplayVersion({...record,v:5})).toBe(false);
 expect(playReplay({...record,v:6}).ok).toBe(true);
});

it('preserves exact old full-match replay hashes, including evolutions and Mirror Match',()=>{
 const expected=['fa30d9aa','b7e766be','98792e2d'];
 for(const [i,{replay}] of past.entries()){
  const r=replay as unknown as Replay;
  expect(r.v).toBe(5);
  const result=playReplay(r);
  expect(result.ok).toBe(true);
  expect(result.sim.hash()).toBe(expected[i]);
 }
});
