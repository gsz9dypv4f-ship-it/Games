/** One local reproducible tuning pass. Run explicitly with CHAOS_EVOLUTION_BALANCE=1. */
import { writeFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { CARDS, CARD_IDS, type CardId } from './balance';
import { Bot, botController } from './bot';
import type { BotPreset } from './botTiers';
import { Rng } from './rng';
import { Simulation } from './sim';
import type { Team } from './arena';
import { EVOLUTION_IDS } from './evolutionRules';

it.runIf(process.env.CHAOS_EVOLUTION_BALANCE==='1')('balances 480 paired seed trials for the opt-in six evolutions',()=>{
  const rng=new Rng(0x6e70bac1), pool=CARD_IDS.filter(c=>!CARDS[c].dev&&CARDS[c].rarity!=='god');
  const skills:BotPreset[]=['weak','average','strong'];
  const results:string[]=['| Evolution card | Evolved wins | Completed / trials | Hit time cap | Total evolved deployments |','| --- | ---: | ---: | ---: | ---: |'];
  for(const card of EVOLUTION_IDS) {
    let wins=0,games=0,deploys=0,capped=0;
    for(let fixture=0;fixture<40;fixture++){
      const deck:CardId[]=[card];
      for(const c of rng.shuffle(pool.slice())){
        if(deck.length>=8)break;
        if(c===card || CARDS[c].rarity==='mythic' && deck.some(d=>CARDS[d].rarity==='mythic'))continue;
        deck.push(c);
      }
      const matchSeed=rng.nextU32(), brains=[rng.nextU32(),rng.nextU32()];
      const difficulty=skills[fixture%skills.length];
      for(const seat of [0,1] as Team[]) {
        const sim=new Simulation({seed:matchSeed,decks:[deck,deck],evolutions:seat===0?[card,null]:[null,card]});
        const controller=botController([new Bot(0,difficulty,brains[0]),new Bot(1,difficulty,brains[1])]);
        const result=sim.runToEnd(s=>{
          controller(s);
          for(const e of s.events)if(e.type==='evolution'&&e.phase==='deploy'&&e.team===seat)deploys++;
        });
        if(!result){capped++;continue;}
        games++;wins+=result.winner===seat?1:result.winner===null?.5:0;
      }
    }
    expect(deploys).toBeGreaterThan(0);
    expect(games+capped).toBe(80);
    results.push(`| ${CARDS[card].name} | ${wins} (${(wins/games*100).toFixed(1)}%) | ${games} / 80 | ${capped} | ${deploys} |`);
  }
  const text=['# Experimental evolution check: 480 mirrors','',
    '40 seeded same-deck fixtures per card, each seating swapped. One side has its evolution, the other has the unchanged card; bot weights are shared and are not yet evolution-aware.',
    'No-result simulations at the rules time cap are reported separately, not counted as draws or wins. This is tuning evidence, not human-match or preview release proof.','',...results,''].join('\n');
  console.log(text);
  if(process.env.EVO_BALANCE_REPORT)writeFileSync(process.env.EVO_BALANCE_REPORT,text);
},240_000);
