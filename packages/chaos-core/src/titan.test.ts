import { describe, expect, it } from 'vitest';
import { CARDS, deckProblem, type CardId } from './balance';
import { STARTER_DECK } from './economy';
import { Bot } from './bot';
import { ReplayRecorder, playReplay, supportedReplayVersion } from './replay';
import { ENERGY_UNIT, Simulation, ticks, type Seat, type SimOptions } from './sim';

const TITAN = 'titan' as CardId;
const REX = 'reactorRex' as CardId;
const deck = [TITAN, ...STARTER_DECK.slice(0, 7)];
const options = (pair = false): SimOptions => ({ seed: 30, decks: pair ? [deck, deck, deck, deck] : [deck, deck] });
const mk = (pair = false) => {
  const s = new Simulation(options(pair));
  for (const e of s.entities) e.disabled = 1e6;
  return s;
};
const trigger = (s: Simulation, seat: Seat = 0) => {
  s.setEnergy(seat, 10);
  s.queue({ tick:s.tick, team:seat, type:'ability', card:TITAN });
  s.step();
};

describe('Titan and The Snap', () => {
  it('is a unique GOD with 350 damage and less HP than Reactor Rex', () => {
    const c = CARDS[TITAN];
    expect(c).toMatchObject({ rarity:'god', unique:true, unit:{damage:350}, ability:{cost:3, effect:{kind:'snap',charge:1.5}} });
    expect(c.unit!.hp).toBeLessThan(CARDS[REX].unit!.hp);
    expect(c.modifiers.map(m=>m.rarity)).toEqual(['rare','epic','legendary','unstoppable']);
    expect(deckProblem([TITAN, REX, ...STARTER_DECK.slice(0,6)])).toContain('GOD');
  });

  it('plants its feet 30 ticks, then erases both teams without death abilities, even on 2v2', () => {
    const s = mk(true);
    const [caster] = s.debugSpawn(2,TITAN,9,18);
    const [sameTeamTitan] = s.debugSpawn(0,TITAN,9.1,18.25);
    const [otherTitan] = s.debugSpawn(3,TITAN,20,36);
    const [phoenix] = s.debugSpawn(1,'phoenix',8,39);
    const [flyer] = s.debugSpawn(0,'laserDrone',8,15);
    const [building] = s.debugSpawn(3,'turret',20,38);
    for (const e of [sameTeamTitan,otherTitan,phoenix,flyer,building]) e.disabled = 1000;
    const structures = s.entities.filter(e=>e.kind!=='unit').map(e=>[e.id,e.hp]);
    const loc=[caster.x,caster.y];
    trigger(s,2);
    expect(s.events.some(e=>e.type==='snap_charge')).toBe(true);
    expect(s.players[2].energySpent).toBe(3);
    expect(s.players[2].energy).toBeGreaterThanOrEqual(7*ENERGY_UNIT);
    expect(s.players[0].energySpent).toBe(0);
    while (s.tick < ticks(1.5)) s.step();
    expect([caster.x,caster.y]).toEqual(loc);
    expect([sameTeamTitan,otherTitan,phoenix,flyer].every(e=>e.alive)).toBe(true);
    s.step();
    expect(s.events.filter(e=>e.type==='snap_vanish')).toHaveLength(4);
    expect(s.events.some(e=>e.type==='death'||e.type==='egg')).toBe(false);
    expect(s.entities.filter(e=>e.kind==='unit')).toEqual([caster]);
    expect(s.entities.filter(e=>e.kind!=='unit').map(e=>[e.id,e.hp])).toEqual(structures);
    expect(s.canUseAbility(2,TITAN).ok).toBe(false);
  });

  it.each(['frozen', 'stunned', 'killed'] as const)('%s cancels even on the last wind-up tick', mode => {
    const s=mk();
    const [caster]=s.debugSpawn(0,TITAN,8,14);
    const [victim]=s.debugSpawn(1,'scrapBot',20,36);
    trigger(s);
    while (s.tick < ticks(1.5)) s.step();
    if (mode==='killed') { caster.alive=false; caster.hp=0; } else caster[mode]=1;
    s.step();
    expect(s.events.some(e=>e.type==='snap_cancel')).toBe(true);
    expect(s.events.some(e=>e.type==='snap_release')).toBe(false);
    expect(victim.alive).toBe(true);
    expect(s.canUseAbility(0,TITAN).ok).toBe(false);
    caster.alive=false;
    s.step();
    s.debugSpawn(0,TITAN,8,14);
    expect(s.canUseAbility(0,TITAN).ok).toBe(true);
  });

  it('saves the Snap rather than erasing ahead on troop value', () => {
    const s=mk();
    s.debugSpawn(0,TITAN,9,18);
    s.debugSpawn(0,REX,22,21);
    s.debugSpawn(1,'scrapBot',10,35);
    s.setEnergy(0,10);
    const b = new Bot(0,'strong',4);
    expect(b.think(s).some(c=>c.type==='ability'&&c.card===TITAN)).toBe(false);
    s.debugSpawn(1,REX,12,31);
    s.debugSpawn(1,'mechTitan',20,32);
    expect(b.think(s).some(c=>c.type==='ability'&&c.card===TITAN)).toBe(true);
  });

  it('replays a real hand-play and Snap with matching deterministic hashes', () => {
    const opts=Array.from({length:40},(_,i)=>({...options(true),seed:i+1}))
      .find(o=>new Simulation(o).players[2].hand.includes(TITAN))!;
    const rr = new ReplayRecorder(opts), s=rr.sim;
    expect(supportedReplayVersion({v:6,options:opts})).toBe(false);
    expect(supportedReplayVersion({v:6,options:{...opts,decks:[[...STARTER_DECK],[...STARTER_DECK]]}})).toBe(true);
    while (s.energyOf(2) < CARDS[TITAN].cost) rr.step();
    s.queue({tick:s.tick,team:2,type:'play',card:TITAN,x:6,y:15});
    rr.step();
    while (!s.canUseAbility(2,TITAN).ok && s.tick < 1200 && !s.result) rr.step();
    expect(s.canUseAbility(2,TITAN).ok).toBe(true);
    s.queue({tick:s.tick,team:2,type:'ability',card:TITAN});
    rr.step();
    expect(s.events.some(e=>e.type==='snap_charge')).toBe(true);
    for (let i=0;i<ticks(2);i++) rr.step();
    expect(playReplay(rr.finish()).ok).toBe(true);
  });
});
