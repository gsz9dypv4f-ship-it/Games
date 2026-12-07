import { describe, expect, it } from 'vitest';
import { CARDS, type CardId } from './balance';
import { Simulation, ENERGY_UNIT, type Seat } from './sim';
import { EVOLUTIONS, type EvolutionId } from './evolutionRules';

const deck:CardId[]=['scrapBot','streetBrawler','cyberYeti','woollyMammoth','freezePulse','stormWyrm','bubbleCannon','laserDrone'];
const start=(id:EvolutionId|null)=>new Simulation({seed:77,decks:[deck.slice(),deck.slice()],evolutions:[id,null]});
function play(sim:Simulation,seat:Seat,card:CardId,x=14,y=seat===0?8:40) {
  const p=sim.players[seat];
  if(!p.hand.includes(card)) {
    const at=p.queue.indexOf(card);
    [p.hand[0],p.queue[at]]=[p.queue[at],p.hand[0]];
  }
  p.energy=10*ENERGY_UNIT;
  expect(sim.canPlay(seat,card,x,y).ok).toBe(true);
  sim.queue({type:'play',tick:sim.tick,team:seat,card,x,y});
  sim.step();
  return sim.entities.findLast(e=>e.card===card&&e.owner===seat);
}
function evolve(sim:Simulation,id:EvolutionId,x=14,y=8) {
  for(let i=0;i<EVOLUTIONS[id].copies;i++)play(sim,0,id,x,y);
  return play(sim,0,id,x,y);
}

describe('private deterministic evolution simulation',()=>{
  it('is inert without an unlocked server-supplied seat option and leaves ordinary hashes unchanged',()=>{
    const a=start(null), b=new Simulation({seed:77,decks:[deck,deck]});
    for(let i=0;i<4;i++){play(a,0,'scrapBot');play(b,0,'scrapBot');}
    expect(a.hash()).toBe(b.hash());
    expect(a.entities.filter(e=>e.evolved)).toEqual([]);
  });

  it('produces a one-shot short scrap shield independently of ordinary Chaos shielding',()=>{
    const sim=start('scrapBot'), e=evolve(sim,'scrapBot')!;
    expect(e.evolved).toBe('scrapBot');
    const finite=e.evolutionGuard!;
    expect(finite).toBeGreaterThan(0);
    e.shield=20;
    const hp=e.hp;
    sim['damage'](e,finite-1,1,'streetBrawler',{});
    expect(e.hp).toBe(hp);
    expect(e.evolutionGuard).toBe(1);
    expect(e.shield).toBe(20);
    sim.tick=e.evolutionGuardUntil!;
    sim['damage'](e,22,1,'streetBrawler',{});
    expect(e.hp).toBe(hp-2);
  });

  it('applies one non-tower corner splash, low-duration whiteout and mammoth frost stomp',()=>{
    for(const id of ['streetBrawler','cyberYeti','woollyMammoth'] as const){
      const sim=start(id), unit=evolve(sim,id)!;
      const primary=play(sim,1,'scrapBot')!, peer=play(sim,1,'streetBrawler')!;
      const tower=sim.entities.find(e=>e.kind==='tower'&&e.team===1)!;
      primary.x=tower.x;primary.y=tower.y+0.55;
      peer.x=primary.x+0.55;peer.y=primary.y;
      unit.x=primary.x;unit.y=primary.y+0.45;
      const life=peer.hp,towerLife=tower.hp;
      sim['applyHit'](unit,primary,50);
      expect(unit.evolutionSpent).toBe(true);
      expect(tower.hp).toBe(towerLife);
      if(id==='streetBrawler')expect(peer.hp).toBeLessThan(life);
      else expect(peer.slowed).toBeGreaterThan(0);
      const after={hp:peer.hp,slowed:peer.slowed};
      sim['applyHit'](unit,primary,50);
      expect({hp:peer.hp,slowed:peer.slowed}).toEqual(after);
    }
  });

  it('adds Double Chill to troops only; it never extends basic Freeze Pulse',()=>{
    const stock=start(null), alt=start('freezePulse');
    const foeA=play(stock,1,'streetBrawler')!, foeB=play(alt,1,'streetBrawler')!;
    for(let n=0;n<EVOLUTIONS.freezePulse.copies;n++){
      play(stock,0,'freezePulse',7,7);play(alt,0,'freezePulse',7,7);
    }
    const x=foeA.x,y=foeA.y;
    play(stock,0,'freezePulse',x,y);play(alt,0,'freezePulse',x,y);
    expect(foeA.frozen).toBe(foeB.frozen);
    expect(foeB.slowed).toBeGreaterThan(foeB.frozen);
    expect(stock.entities.filter(e=>e.kind==='tower').map(e=>e.slowed)).toEqual(alt.entities.filter(e=>e.kind==='tower').map(e=>e.slowed));
  });

  it('adds Storm Wyrm thunder once, without extra tower damage, and repeats identically',()=>{
    const run=()=>{
      const sim=start('stormWyrm'), e=evolve(sim,'stormWyrm')!, foe=play(sim,1,'streetBrawler')!;
      const base=CARDS.stormWyrm.ability!.effect;
      if(base.kind!=='dive')throw Error('expected Wyrm dive');
      const tower=sim.entities.find(o=>o.kind==='tower'&&o.team===1)!;
      const hp=tower.hp;
      foe.x=tower.x+base.radius+foe.radius+0.35;foe.y=tower.y;
      e.diving=1;e.diveX=tower.x;e.diveY=tower.y;
      const before=foe.hp;
      sim['updateDive'](e);
      expect(foe.hp).toBeLessThan(before);
      expect(tower.hp).toBe(hp-Math.round(base.damage*.35));
      const after=foe.hp;
      e.diving=1;
      sim['updateDive'](e);
      expect(foe.hp).toBe(after);
      return sim.hash();
    };
    expect(run()).toBe(run());
  });
});

it('records and verifies a real evolved deployment in a compact replay',async()=>{
  const { ReplayRecorder, decodeReplay, encodeReplay, playReplay }=await import('./replay');
  const rec=new ReplayRecorder({seed:124,decks:[deck,deck],evolutions:['scrapBot',null]});
  const sim=rec.sim;
  let evolved=0;
  for(let tick=0;tick<5400&&!sim.result;tick++){
    for(const seat of [0,1] as const) {
      const p=sim.players[seat], x=seat===0?6:23, y=seat===0?7:44;
      if (tick%7!==seat) continue;
      const next=[...p.hand].sort((a,b)=>(a==='scrapBot'?-1:b==='scrapBot'?1:CARDS[a].cost-CARDS[b].cost)||a.localeCompare(b))
        .find(card=>sim.canPlay(seat,card,x,y).ok);
      if(next)sim.queue({type:'play',team:seat,tick:sim.tick,card:next,x,y});
    }
    rec.step();
    evolved+=sim.events.filter(e=>e.type==='evolution'&&e.phase==='deploy').length;
  }
  expect(evolved).toBeGreaterThan(0);
  const encoded=decodeReplay(encodeReplay(rec.finish()));
  expect(encoded.options.evolutions).toEqual(['scrapBot',null]);
  const playback=playReplay(encoded);
  expect(playback.ok).toBe(true);
  expect(playback.sim.hash()).toBe(sim.hash());
});
