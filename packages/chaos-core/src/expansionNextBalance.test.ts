import { expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Bot } from './bot';
import { CARDS, CARD_IDS, type CardId } from './balance';
import { Simulation } from './sim';
import { Rng } from './rng';
import { TICK_RATE } from './simTypes';

const PLAN:Array<{test:CardId;against:CardId}>=[
  {test:'checkoutChaos',against:'uTurnSiren'}, {test:'stampSlam',against:'floorIsLava'},
  {test:'bumperworks',against:'boomBox'}, {test:'whistleworks',against:'skyHarpoon'}, {test:'theGrandBrass',against:'junkGolem'},
  {test:'sneakquake',against:'ninjaFrog'}, {test:'mutinyMoon',against:'jetpackChimp'},
  {test:'lidLarcenists',against:'ratPack'}, {test:'bellhopBehemoth',against:'mirrorKnight'},
  {test:'jetRinkCourier',against:'pogoBot'}, {test:'magmaMail',against:'meteorStrike'}, {test:'zeppelinZapper',against:'mechaShark'},
];
for (const [i,x] of PLAN.entries()) it.runIf(process.env.NEXT_BALANCE==='1'&&(!process.env.NEXT_BALANCE_ONLY||process.env.NEXT_BALANCE_ONLY.split(',').includes(x.test)))('registered candidate mirror tuning: '+x.test,()=>{
 const wantsUpgrade=process.env.NEXT_BALANCE_UPGRADE==='1';
 const mod=wantsUpgrade?CARDS[x.test].modifiers.find(option=>option.rarity==='unstoppable')?.id:undefined;
 if(wantsUpgrade)expect(mod).toBeTruthy();
 const p=new Rng((0x44a8c121+i+Number(process.env.NEXT_BALANCE_SEED_OFFSET??0))>>>0);
 const pool=CARD_IDS.filter(c=>!CARDS[c].dev&&CARDS[c].rarity!=='god'&&CARDS[c].rarity!=='mythic'&&c!==x.against&&c!==x.test);
 const skills=['weak','average','strong'] as const;
 let complete=0,caps=0,wins=0,used=0,totalDeploys=0,abilities=0,decidedWhenUsed=0,winsUsed=0,holderSamples=0,holderWins=0;
 const perCard=Number(process.env.NEXT_BALANCE_PER_CARD??480);
 expect(perCard%2===0&&perCard>=40&&perCard<=480).toBe(true);
 for(let n=0;n<perCard/2;n++){
  const neutral=p.shuffle(pool.slice()).slice(0,7),seed=p.nextU32(),brains=[p.nextU32(),p.nextU32()];
  const draft=[x.test,...neutral],stock=[x.against,...neutral];
  for(const team of [0,1] as const){
   const s=new Simulation({seed,decks:team===0?[draft,stock]:[stock,draft]});
   const bots=[new Bot(0,skills[n%skills.length]!,brains[0]!),new Bot(1,skills[n%skills.length]!,brains[1]!)];
   let deploys=0,cast=0,holder=false;
   const result=s.runToEnd(sim=>{
    if(mod&&sim.tick===45*TICK_RATE&&!sim.players[team].mods[x.test]?.includes(mod))sim.grantMod(team,mod);
    if(mod&&sim.players[team].mods[x.test]?.includes(mod))holder=true;
    for(const bot of bots)for(const c of bot.think(sim))sim.queue(c);
    for(const ev of sim.events) {
     if(ev.type==='played'&&ev.team===team&&ev.card===x.test)deploys++;
     if(ev.type==='ability'&&ev.team===team&&ev.card===x.test)cast++;
    }
   });
   totalDeploys+=deploys;abilities+=cast;used+=deploys>0?1:0;
   if(!result){caps++;continue;}
   const w=result.winner===team?1:result.winner===null?.5:0;
   complete++;wins+=w;if(holder){holderSamples++;holderWins+=w;}
   if(deploys>0){decidedWhenUsed++;winsUsed+=w;}
  }
 }
 expect(complete+caps).toBe(perCard);
 // Time-cap games count as ties in the full 480-game score. Keep decided-only rate visible.
 const score=(wins+.5*caps)/perCard;
 const stats={score,terminalRate:wins/complete,mod:mod??null,holderSamples,holderWins,candidate:x.test,control:x.against,perCard,complete,caps,wins,used,totalDeploys,abilities,decidedWhenUsed,winsUsed};
 console.log(JSON.stringify(stats));
 if(process.env.NEXT_BALANCE_OUT)writeFileSync(process.env.NEXT_BALANCE_OUT+'/'+x.test+'.json',JSON.stringify(stats,null,2));
 if(!mod)expect(score).toBeGreaterThanOrEqual(.45);
 if(!mod)expect(score).toBeLessThanOrEqual(.55);
 if(!mod){expect(wins/complete).toBeGreaterThanOrEqual(.45);expect(wins/complete).toBeLessThanOrEqual(.55);}
 if(mod){expect(holderSamples).toBeGreaterThan(perCard*.5);expect(holderWins/holderSamples).toBeLessThanOrEqual(.75);}
},420_000);
