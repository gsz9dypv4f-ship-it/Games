import { describe, expect, it } from 'vitest';
import { CARDS, deckProblem } from './balance';
import { EVENT_DAY_MS, EVENT_EPOCH, EVENT_IDS, DRAFT_ROUNDS, draftPairs, eventDeck, eventRotation, finishDraftRound, isChaosEventRules, newEventDraft } from './events';
import { ReplayRecorder, decodeReplay, encodeReplay, playReplay } from './replay';
import { ENERGY_UNIT, Simulation } from './sim';
import { Bot, botController } from './bot';

const stamp=(n:number)=>eventRotation(EVENT_EPOCH+n*EVENT_DAY_MS).rules;
const opts=(n:number)=>({seed:1314,event:stamp(n),decks:[eventDeck(13),eventDeck(n===2?13:18)]});
describe('Chaos Event schedule and simulation',()=>{
  it('cycles five modes, uses UTC midnight, validates mode/rotation together and loops',()=>{
    expect(EVENT_IDS.map((_,n)=>stamp(n).id)).toEqual(EVENT_IDS);
    expect(stamp(5).id).toBe(EVENT_IDS[0]);
    const edge=EVENT_EPOCH+5*EVENT_DAY_MS;
    expect(eventRotation(edge-1).endsAt).toBe(edge);
    expect(eventRotation(edge).rules.rotation).toBe(5);
    expect(isChaosEventRules({...stamp(4),id:'draftChaos'})).toBe(false);
    expect(isChaosEventRules({...stamp(4),v:2})).toBe(false);
  });
  it('uses triple regeneration on the first tick and leaves ordinary matches intact',()=>{
    const a=new Simulation(opts(0)), b=new Simulation({seed:1,decks:opts(0).decks});
    a.setEnergy(0,0);b.setEnergy(0,0);a.step();b.step();
    expect(a.energyOf(0)*ENERGY_UNIT).toBe(3);expect(b.energyOf(0)*ENERGY_UNIT).toBe(1);
  });
  it('drafts real paired picks: all 16 cards unique, chosen and passed cards go to the intended sides',()=>{
    let d=newEventDraft(492,2000);
    for(let i=0;i<DRAFT_ROUNDS;i++){
      const [a,b]=draftPairs(d.seed,i);
      d.choices=[1,0];
      d=finishDraftRound(d,d.deadline-1);
      expect(d.decks[0].slice(-2)).toEqual([a[1],b[1]]);
      expect(d.decks[1].slice(-2)).toEqual([b[0],a[0]]);
    }
    expect(new Set(d.decks.flat()).size).toBe(16);
    expect(d.decks.every(deck=>!deckProblem(deck))).toBe(true);
  });
  it('mirror shares the same cards in hand and queue at tick zero',()=>{
    const s=new Simulation(opts(2));
    expect(s.players[0].hand).toEqual(s.players[1].hand);
    expect(s.players[0].queue).toEqual(s.players[1].queue);
    expect(()=>new Simulation({...opts(2),decks:[eventDeck(13),eventDeck(19)]})).toThrow('Mirror decks must match');
  });
  it('grants only the real top upgrade to every card before time starts',()=>{
    const s=new Simulation(opts(3));
    for(const p of s.players)for(const c of p.deck)expect(p.mods[c]).toEqual([CARDS[c].modifiers.find(m=>m.rarity==='unstoppable')!.id]);
    for(let i=0;i<1000;i++)s.step();
    expect(s.players.every(p=>p.offer===null)).toBe(true);
  });
  it('side tower loss immediately ends Sudden Death, but not regular play',()=>{
    const a=new Simulation(opts(4)), b=new Simulation({seed:1,decks:opts(4).decks});
    for(const s of [a,b]) {
      const foe=s.towers(1).find(t=>t.towerType==='side')!;
      foe.hp=1;
      s.debugSpawn(0,'plasmaBomb',foe.x,foe.y);
      for(let i=0;i<60;i++)s.step();
    }
    expect(a.result).toMatchObject({winner:0,stars:[1,0],reason:'first tower'});
    expect(b.result).toBeNull();
  });
  it.each([0,1,2,3,4])('preserves mode %i through encoded replay and deterministic bot playback',(n)=>{
    let options=opts(n);
    if(n===1){
      let d=newEventDraft(867,0);for(let i=0;i<DRAFT_ROUNDS;i++) d=finishDraftRound(d,d.deadline);
      options={...options,decks:d.decks};
    }
    const rec=new ReplayRecorder(options), bots=botController([new Bot(0,'strong',41),new Bot(1,'strong',44)]);
    for(let i=0;i<410&&!rec.sim.result;i++){bots(rec.sim);rec.step();}
    const r=decodeReplay(encodeReplay(rec.finish()));
    expect(r.options.event).toEqual(stamp(n));
    expect(playReplay(r).ok).toBe(true);
    const bad={...r,options:{...r.options,event:stamp((n+1)%5)}};
    let accepted=false;
    try{accepted=playReplay(bad).ok;}catch{ /* incompatible event header is refused */ }
    expect(accepted).toBe(false);
  });
});
