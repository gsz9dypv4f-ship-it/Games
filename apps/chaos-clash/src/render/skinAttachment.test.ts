import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three/webgpu';
import { ENERGY_UNIT, Simulation, type CardId, type Seat } from '@games/chaos-core';
import { sampleSkinAttachment, wearsScrapBulwark } from './skinAttachment';

describe('Scrap Bot ornament', () => {
  it('samples all three affine rows with fractional current and rounded previous frames', () => {
    const a = [0.3,1,0,7,-0.9,0.25,0.4,-2,0.5,0,1,1];
    const b = [0,0,1,-1,0.1,1,0,6,-1,0,0,5];
    const p = [0.4,-1,0,2,1,0,0,0,0,0,0.8,-1];
    const data = new Float32Array(4 * 2 * 12);
    [a,b,p].forEach((v,j)=>data.set(v,(j * 2 + 1) * 12));
    const result = new Matrix4(), root = new Matrix4().makeRotationY(0.9).scale(new Vector3(3,3,3)).setPosition(1,2,-9);
    expect(sampleSkinAttachment(result,data,2,1,.31,1.6,.48)).toBe(true);
    const world = root.clone().multiply(result);
    for (const v of [[0,0,0],[.6,.35,-.1],[-2,1,0],[1,-2,3]]) {
      const explicit = (rows: number[], i: number) => rows[i]*v[0]+rows[i+1]*v[1]+rows[i+2]*v[2]+rows[i+3];
      const expected = new Vector3(...[0,4,8].map(i=>
        (explicit(a,i)*.69+explicit(b,i)*.31)*.52+explicit(p,i)*.48) as [number,number,number]).applyMatrix4(root);
      expect(new Vector3(...v as [number,number,number]).applyMatrix4(world).distanceTo(expected)).toBeLessThan(2e-6);
    }
  });

  it('rejects absent/out-of-range rigs and short or malformed pose data', () => {
    const m=new Matrix4(), data=new Float32Array(24);
    expect(sampleSkinAttachment(m,data,1,-1,0,0,0)).toBe(false);
    expect(sampleSkinAttachment(m,data,1,0,1,0,0)).toBe(false);
    expect(sampleSkinAttachment(m,data,1,0,0,2,1)).toBe(false);
    expect(sampleSkinAttachment(m,data,1,0,NaN,0,0)).toBe(false);
    data[0]=NaN;
    expect(sampleSkinAttachment(m,data,1,0,0,0,0)).toBe(false);
  });

  it('shows only real evolved deployments by their equipped seat, both sides', () => {
    const deck: CardId[] = ['scrapBot','streetBrawler','cyberYeti','woollyMammoth','freezePulse','stormWyrm','bubbleCannon','laserDrone'];
    const sim=new Simulation({seed:77,decks:[deck.slice(),deck.slice()],evolutions:['scrapBot','scrapBot']});
    for (const seat of [0,1] as const) for (let play=0;play<3;play++) {
      const p=sim.players[seat], card='scrapBot';
      if (!p.hand.includes(card)) {
        const at=p.queue.indexOf(card);
        [p.hand[0],p.queue[at]]=[p.queue[at],p.hand[0]];
      }
      p.energy=10*ENERGY_UNIT;
      sim.queue({type:'play',tick:sim.tick,team:seat as Seat,card,x:14,y:seat?40:8});
      sim.step();
      const e=sim.entities.findLast(e=>e.card===card&&e.owner===seat)!;
      expect(e).toBeDefined();
      expect(wearsScrapBulwark(e.card,sim.evolutionStatus(e.owner)?.equipped ?? null,e.evolved,e.clone)).toBe(play===2);
    }
    expect(wearsScrapBulwark('scrapBot',null,'scrapBot',false)).toBe(false);
    expect(wearsScrapBulwark('scrapBot','scrapBot','scrapBot',true)).toBe(false);
  });
});
