// Reproducible matchup audit. Bundle for node, then invoke with card ID, base|unstoppable, seed, paired start offset and number of pairs.
import { CARDS, CARD_IDS, EXPANSION_CARD_IDS, deckProblem, type CardId, type ExpansionCardId } from './balance';
import { Bot, botController } from './bot';
import { buildBotDeck } from './botSetup';
import { Rng } from './rng';
import { MAX_MATCH_TICKS, Simulation } from './sim';

const comparisons:Record<ExpansionCardId,CardId>={
  riftjawLeviathan:'stormWyrm',pinballPunk:'streetBrawler',grudgeGorilla:'gooMonster',wreckingDuchess:'thunderRhino',
  mimicMuncher:'pogoBot',boomerangBakery:'teslaCoil',floorIsLava:'timeWarp',uTurnSiren:'tarPit',
};
const card=process.argv[2] as ExpansionCardId;
const mode=process.argv[3];
const seed=Number(process.argv[4]), offset=Number(process.argv[5]), count=Number(process.argv[6]);
if(!Object.hasOwn(comparisons,card)||!['base','unstoppable'].includes(mode)||![seed,offset,count].every(Number.isSafeInteger)||offset<0||count<1)throw new Error('Usage: node audit.cjs CARD base|unstoppable SEED PAIR_OFFSET PAIRS');
const peer=comparisons[card], top=CARDS[card].modifiers.find(m=>m.rarity==='unstoppable')!;
const allowed=(c:CardId)=>c!==peer&&c!==card&&CARDS[c].rarity!=='mythic'&&CARDS[c].rarity!=='god'&&!EXPANSION_CARD_IDS.some(x=>x===c);
let wins=0,losses=0,draws=0,censored=0,plays=0,used=0,cues=0,totalTicks=0;
for(let i=offset;i<offset+count;i++){
  const rng=new Rng((seed^Math.imul(i+1,0x9e3779b1))>>>0);
  const supports=buildBotDeck(4,rng).deck.filter(allowed).slice(0,7);
  for(const x of rng.shuffle(CARD_IDS.filter(allowed)))if(supports.length<7&&!supports.includes(x))supports.push(x);
  const matchSeed=rng.nextU32(),botSeed0=rng.nextU32(),botSeed1=rng.nextU32(),lv=i%4===0?6:1,skill=i%2===0?'average':'strong';
  const pos=(rng.nextU32()%8);
  for(const slot of [0,1] as const){
    const d0=supports.slice(),d1=supports.slice();
    d0.splice(pos,0,slot===0?card:peer);d1.splice(pos,0,slot===1?card:peer);
    if(deckProblem(d0)||deckProblem(d1)) throw new Error('Invalid audit deck');
    const s=new Simulation({seed:matchSeed,decks:[d0,d1],towerLevels:[lv,lv],levels:[Object.fromEntries(d0.map(c=>[c,lv])),Object.fromEntries(d1.map(c=>[c,lv]))]});
    if(mode==='unstoppable')s.grantMod(slot,top.id);
    const bots=botController([new Bot(0,skill,botSeed0),new Bot(1,skill,botSeed1)]);
    let n=0;
    while(!s.result&&s.tick<MAX_MATCH_TICKS){
      bots(s);s.step();
      for(const e of s.events){
        if(e.type==='played'&&e.card===card&&e.team===slot) n++;
        if(e.type==='expansionFx'&&e.card===card&&e.team===slot)cues++;
      }
    }
    totalTicks+=s.tick;plays+=n;if(n)used++;
    if(!s.result)censored++;
    else if(s.result.winner===null)draws++;
    else if(s.result.winner===slot)wins++;
    else losses++;
  }
}
process.stdout.write(JSON.stringify({card,peer,mode,seed,offset,count,games:count*2,wins,losses,draws,censored,plays,used,cues,totalTicks})+'\n');
