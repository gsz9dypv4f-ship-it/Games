import { describe, expect, it } from 'vitest';
import { CARDS, type CardId } from './balance';
import { emptyEvolutionMeter, EVOLUTION_IDS, EVOLUTIONS, evolutionForDeck, evolutionOnDeploy } from './evolutionRules';

describe('community favourites evolution draft',()=>{
  it('contains six real cards with distinct bounded lane roles',()=>{
    expect(EVOLUTION_IDS).toHaveLength(6);
    expect(new Set(EVOLUTION_IDS.map(id=>EVOLUTIONS[id].key)).size).toBe(6);
    expect(EVOLUTION_IDS.every(id=>CARDS[id])).toBe(true);
  });

  it('equips only an unlocked card present in this approved deck',()=>{
    const deck=['scrapBot','cyberYeti'] as CardId[];
    expect(evolutionForDeck({equipped:'scrapBot',unlocked:[]},deck,true)).toBeUndefined();
    expect(evolutionForDeck({equipped:'woollyMammoth',unlocked:['woollyMammoth']},deck,true)).toBeUndefined();
    expect(evolutionForDeck({equipped:'scrapBot',unlocked:['scrapBot']},deck,false)).toBeUndefined();
    expect(evolutionForDeck({equipped:'scrapBot',unlocked:['scrapBot']},deck,true)).toBe('scrapBot');
  });

  it('counts only accepted plays by that seat, evolves then resets with no randomness',()=>{
    let s=emptyEvolutionMeter('woollyMammoth');
    expect(evolutionOnDeploy(s,'woollyMammoth',false)).toEqual({state:s,evolve:false});
    expect(evolutionOnDeploy(s,'scrapBot',true)).toEqual({state:s,evolve:false});
    const first=evolutionOnDeploy(s,'woollyMammoth',true);
    expect(first.evolve).toBe(false); expect(first.state.charge).toBe(1);s=first.state;
    expect(evolutionOnDeploy(s,'woollyMammoth',true)).toEqual({state:emptyEvolutionMeter('woollyMammoth'),evolve:true});
    const sequence=(id:'scrapBot'|'woollyMammoth')=>{
      let state=emptyEvolutionMeter(id);return Array.from({length:6},()=>{
        const next=evolutionOnDeploy(state,id,true);state=next.state;return next.evolve;
      });
    };
    expect(sequence('scrapBot')).toEqual([false,false,true,false,false,true]);
    expect(sequence('woollyMammoth')).toEqual([false,true,false,true,false,true]);
    expect(sequence('scrapBot')).toEqual(sequence('scrapBot'));
  });
});
