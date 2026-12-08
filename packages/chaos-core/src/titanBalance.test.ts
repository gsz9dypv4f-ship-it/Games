import { describe, it, expect } from 'vitest';
import { CARDS, type CardId } from './balance';
import { Bot } from './bot';
import { botCardPool, buildBotDeck } from './botSetup';
import { ARENAS } from './economy';
import { Rng } from './rng';
import { Simulation, MAX_MATCH_TICKS } from './sim';
import type { Team } from './arena';

const TITAN = 'titan' as CardId;
const count = Number(process.env.TITAN_GAMES ?? 480);

describe.skipIf(!!process.env.CFG)('Titan balance', () => {
  it('wins about 60–65% of equal-skill bot matches and actually completes The Snap', () => {
    const rng = new Rng(815026);
    const arena = ARENAS.length - 1;
    const pool = botCardPool(arena).filter(c=>CARDS[c].rarity!=='god'&&CARDS[c].rarity!=='mythic');
    const build = () => {
      const d=buildBotDeck(arena,rng).deck.filter(c=>CARDS[c].rarity!=='god');
      for(const c of pool) if(d.length<8&&!d.includes(c))d.push(c);
      return d;
    };
    let wins=0, losses=0, draws=0, snaps=0, attempts=0, erased=0, deployments=0;
    for (let i=0;i<count;i++) {
      const side=(i%2) as Team, base=build(), other=build();
      const swap=[...base].filter(c=>CARDS[c].kind==='unit').sort((a,b)=>CARDS[b].cost-CARDS[a].cost)[0];
      const titanDeck=base.map(c=>c===swap?TITAN:c);
      const decks = side===0?[titanDeck,other]:[other,titanDeck];
      const levels=decks.map(d=>Object.fromEntries(d.map(c=>[c,9])));
      const sim=new Simulation({seed:rng.nextU32(),decks,levels,towerLevels:[9,9]});
      const bots=[new Bot(0,'strong',rng.nextU32()),new Bot(1,'strong',rng.nextU32())];
      while(!sim.result&&sim.tick<MAX_MATCH_TICKS){
        for(const bot of bots)for(const command of bot.think(sim))sim.queue(command);
        sim.step();
        for(const e of sim.events){
          if(e.type==='snap_release')snaps++;
          if(e.type==='snap_charge')attempts++;
          if(e.type==='snap_vanish')erased++;
          if(e.type==='played'&&e.card===TITAN)deployments++;
        }
      }
      if (sim.result?.winner===side) wins++;
      else if(sim.result?.winner===null||!sim.result) draws++;
      else losses++;
    }
    const rate=wins*100/Math.max(1,wins+losses);
    console.log(JSON.stringify({games:count,wins,losses,draws,rate,snaps,attempts,erased,deployments}));
    if (count===480) {
      expect(rate).toBeGreaterThanOrEqual(60);
      expect(rate).toBeLessThanOrEqual(65);
      expect(snaps).toBeGreaterThan(count/3);
    }
  },600_000);
});
