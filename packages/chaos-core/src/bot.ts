// Computer opponent. Plays with exactly the same rules as a human: it sends
// commands through the same queue, pays the same energy, and only looks at
// what a player could see (the board, its own hand/energy). It never reads the
// opponent's hand, energy or next card.
import { dist2, forward, type Team } from './arena';
import { CARDS, MOD_BY_ID, type CardId } from './balance';
import { Rng } from './rng';
import { BOT_PRESETS, type BotSkill, type BotPreset } from './botTiers';
import { RULES } from './balance';
import { ENERGY_UNIT, MOD_CHOICE_TICKS, type Command, type Entity, type Simulation } from './sim';
import { seatTeam, type Seat } from './simTypes';

// How good the bot is comes from a BotSkill (see botTiers.ts for what each number does).

/** Rough "how much energy is this thing worth" for threat sums. */
function worth(e: Entity): number {
  if (!e.card) return 0;
  const def = CARDS[e.card];
  const count = def.unit?.count ?? 1;
  return e.variant === 'normal' ? (def.cost / count) * (e.hp / e.maxHp * 0.6 + 0.4) : 0.6;
}

/** Four seats are 0+2 versus 1+3. Red sees the world rotated 180°;
 * prefer alternate lanes when the threats truly are comparable. */
export function pairedDefenseLane(seat: Seat, danger: readonly [number, number],
  covering: readonly [number, number], critical: readonly [boolean, boolean]): 0 | 1 {
  const preferred = ((seat >> 1) ^ seatTeam(seat)) as 0 | 1;
  if (danger[0] <= 0 && danger[1] <= 0) return preferred;
  if (danger[0] <= 0) return 1;
  if (danger[1] <= 0) return 0;
  if (critical[0] !== critical[1]) return critical[0] ? 0 : 1;
  const score = (lane: 0 | 1) => {
    // Do not abandon an active threat just because a teammate has one troop
    // nearby. At most this nudges the assignment to the other lane.
    const cover = critical[lane] ? 0 : Math.min(danger[lane] * 0.28, covering[lane] * 0.65);
    return (danger[lane] - cover) * (lane === preferred ? 1.18 : 1);
  };
  const left = score(0), right = score(1);
  return left === right ? preferred : right > left ? 1 : 0;
}

export interface BotState {
  rng: number;
  lastAct: number;
  handledOffer: number;
  abilityAt: number;
  enemyEnergy: number;
  enemyCommit: {lane: 0 | 1; energy: number; tick: number} | null;
}

export class Bot {
  readonly profile: BotSkill;
  private rng: Rng;
  private lastAct = -999;
  private handledOffer = -1;
  /** when the bot will next consider pressing a ready ability */
  private abilityAt = 0;
  /** its guess at the opponent's energy, from watching what they play (what a sharp human does) */
  private enemyEnergy = RULES.energyStart;
  /** energy the opponent just sank into one lane (for counter-pushes) */
  private enemyCommit: { lane: 0 | 1; energy: number; tick: number } | null = null;
  /** optional decision log (tests / tuning) */
  trace: string[] | null = null;

  /** the side it plays for (seat % 2) */
  readonly team: Team;
  /** `seat`: 0 / 1 in 1v1 (= the team); 0..3 in 2v2 */
  constructor(readonly seat: Seat, skill: BotPreset | BotSkill, seed: number) {
    this.team = seatTeam(seat);
    this.profile = typeof skill === 'string' ? BOT_PRESETS[skill] : skill;
    this.rng = new Rng(seed ^ 0x5bd1e995);
  }

  snapshot(): BotState {
    return {rng: this.rng.state, lastAct: this.lastAct, handledOffer: this.handledOffer, abilityAt: this.abilityAt,
      enemyEnergy: this.enemyEnergy, enemyCommit: this.enemyCommit && {...this.enemyCommit}};
  }

  restore(state: BotState): void {
    this.rng.restoreState(state.rng);
    this.lastAct = state.lastAct;
    this.handledOffer = state.handledOffer;
    this.abilityAt = state.abilityAt;
    this.enemyEnergy = state.enemyEnergy;
    this.enemyCommit = state.enemyCommit && {...state.enemyCommit};
  }

  /** a skill check: true with probability `p` (no random draw when it's certain) */
  private roll(p: number): boolean {
    if (p >= 1) return true;
    if (p <= 0) return false;
    return this.rng.next() < p;
  }

  /** keep a running estimate of the opponent's energy from the cards they play */
  private watch(sim: Simulation) {
    const enemy: Team = this.team === 0 ? 1 : 0;
    const perTick = (sim.event?.id === 'tripleElixir' ? 3 : sim.doubleEnergy ? 2 : 1) / (RULES.energySeconds * 20);
    this.enemyEnergy = Math.min(RULES.energyMax, this.enemyEnergy + perTick);
    for (const ev of sim.events) {
      if (ev.type === 'played' && ev.team === enemy) {
        const cost = CARDS[ev.card].cost;
        this.enemyEnergy = Math.max(0, this.enemyEnergy - cost);
        const lane = sim.arena.laneOf(ev.x);
        if (this.enemyCommit && this.enemyCommit.lane === lane && sim.tick - this.enemyCommit.tick < 100) this.enemyCommit.energy += cost;
        else this.enemyCommit = { lane, energy: cost, tick: sim.tick };
      }
      if (ev.type === 'ability' && ev.team === enemy) this.enemyEnergy = Math.max(0, this.enemyEnergy - (CARDS[ev.card].ability?.cost ?? 2));
    }
  }

  /** "my side" distance: 0 = my back wall, 32 = enemy back wall */
  // distances are expressed on a 32-tile reference board, so every threshold
  // below keeps its meaning whatever the real arena length is
  private home(sim: Simulation, y: number): number {
    return (this.team === 0 ? y : sim.arena.spec.height - y) * (32 / sim.arena.spec.height);
  }

  private fromHome(sim: Simulation, h: number): number {
    const y = h * (sim.arena.spec.height / 32);
    return this.team === 0 ? y : sim.arena.spec.height - y;
  }

  /** Called every tick; returns commands to queue (already timestamped). */
  think(sim: Simulation): Command[] {
    const out: Command[] = [];
    const me = sim.players[this.seat];
    const at = sim.tick + Math.round(this.profile.reaction);
    if (this.profile.punish > 0) this.watch(sim);
    // modifier choice
    // modifier choice: decide once per offer, about a second after it appears
    if (me.offer && me.offer.id !== this.handledOffer && sim.tick >= me.offer.expiresTick - MOD_CHOICE_TICKS + 20) {
      this.handledOffer = me.offer.id;
      out.push({ tick: at, team: this.seat, type: 'pickMod', offerId: me.offer.id, choice: this.chooseMod(sim, me.offer.options) });
    }
    // Mythic ability: a sharp bot presses it as soon as it's ready and the unit is in a fight;
    // a weaker one hesitates (or forgets) for a few seconds each time
    if (sim.tick >= this.abilityAt) {
      for (const card of me.deck) {
        if (!CARDS[card].ability || !sim.canUseAbility(this.seat, card).ok) continue;
        const ef = CARDS[card].ability!.effect;
        const busy = ef.kind === 'breath'
          // Atomic Breath only hunts troops: wait until some are close enough to burn
          ? sim.entities.some((u) => u.alive && u.owner === this.seat && u.card === card && sim.entities.some((e) => e.alive && e.team !== this.team && e.kind === 'unit' && dist2(e.x, e.y, u.x, u.y) <= ef.range * ef.range))
          : ef.kind === 'snap' ? this.snapWorthUsing(sim, card)
          : ef.kind==='finale'
            ? this.diveSpot(sim,card)!==null
            : sim.entities.some((e) => e.alive && e.owner === this.seat && e.card === card && e.targetId >= 0);
        if (!busy) continue;
        if (this.roll(this.profile.ability)) {
          const k = CARDS[card].ability!.effect.kind;
          const aim = k === 'dive' || k === 'blackhole' || k === 'worldsplitter' || k==='finale' ? this.diveSpot(sim, card) : null;
          out.push(aim ? { tick: at, team: this.seat, type: 'ability', card, x: aim.x, y: aim.y } : { tick: at, team: this.seat, type: 'ability', card });
          break;
        }
        this.abilityAt = sim.tick + 20 + Math.round((1 - this.profile.ability) * (40 + this.rng.int(120)));
      }
    }
    if (sim.tick - this.lastAct < this.profile.period || sim.result) return out;
    this.lastAct = sim.tick;
    const play = this.decide(sim);
    if (play) out.push({ tick: at, team: this.seat, type: 'play', card: play.card, x: play.x, y: play.y });
    return out;
  }

  private snapWorthUsing(sim: Simulation, card: CardId): boolean {
    const caster = sim.entities.find(e => e.alive && e.owner === this.seat && e.card === card && !e.clone && !e.snapSpent);
    if (!caster) return false;
    let enemy = 0, ally = 0;
    // Swarm bodies share the card's cost. Never value each rat as an entire deployment.
    for (const unit of sim.entities) {
      if (!unit.alive || unit.kind !== 'unit' || unit === caster) continue;
      const def = unit.card ? CARDS[unit.card] : undefined;
      const value = (def ? def.cost / Math.max(1, def.unit?.count ?? 1) : 1.5)
        * (unit.variant === 'normal' ? 1 : .45)
        * (0.35 + 0.65 * unit.hp / Math.max(1, unit.maxHp));
      if (unit.team === this.team) ally += value;
      else enemy += value + (this.home(sim, unit.y) < 15 ? .55 : 0);
    }
    return enemy >= 5 && enemy - ally >= 3.1;
  }

  /** Tempest Dive / Black Hole: the most valuable enemy group within reach, else the weakest enemy tower within reach */
  private diveSpot(sim: Simulation, card: CardId): { x: number; y: number } | null {
    const ef = CARDS[card].ability!.effect;
    if (ef.kind !== 'dive' && ef.kind !== 'blackhole' && ef.kind !== 'worldsplitter' && ef.kind!=='finale') return null;
    const me = sim.entities.find((e) => e.alive && e.owner === this.seat && e.card === card && e.variant === 'normal');
    if (!me) return null;
    const enemy = this.team === 0 ? 1 : 0;
    const range=ef.kind==='finale'?6.5:ef.range;
    const radius=ef.kind==='finale'?2.15:ef.radius;
    const reach = (e: { x: number; y: number; flying?: boolean }) => !(ef.kind==='worldsplitter' && e.flying) && dist2(e.x, e.y, me.x, me.y) <= range * range;
    const c = this.bestCluster(sim, sim.entities.filter((e) => e.alive && e.team === enemy && e.kind === 'unit' && reach(e)), radius);
    if (c && c.value >= 4) return { x: c.x, y: c.y };
    const towers = sim.towers(enemy).filter(reach).sort((a, b) => a.hp - b.hp);
    return towers[0] ? { x: towers[0].x, y: towers[0].y } : c ? { x: c.x, y: c.y } : null;
  }

  /** Update E: pick one of up to three upgrades. A good bot prefers higher tiers, cards it
   *  plays often, and combos with the rest of its deck (grants, spawns of cards it holds,
   *  Portal with big troops, Time Warp's Overclock with other spells). */
  private chooseMod(sim: Simulation, options: string[]): 0 | 1 | 2 {
    if (!this.roll(this.profile.mods)) return this.rng.int(options.length) as 0 | 1 | 2;
    const me = sim.players[this.seat];
    const TIER = { rare: 1, epic: 2.2, legendary: 3.6, unstoppable: 5.5 } as const;
    const score = (id: string) => {
      const m = MOD_BY_ID[id];
      let v = TIER[m.rarity] ?? 1;
      // prefer upgrading cards it plays a lot (cheap cards cycle more often)
      v *= 1 + (5 - Math.min(5, CARDS[m.card].cost)) * 0.08;
      if (this.profile.mods >= 0.9) {
        const fx = m.effect;
        const deck = me.deck;
        if (fx.grant) v += deck.filter((c) => c !== m.card && (fx.grant!.to === 'all' || CARDS[c].kind === fx.grant!.to)).length * 0.35;
        if (m.card === 'portal' && deck.some((c) => ['mechTitan', 'woollyMammoth', 'voidColossus', 'junkGolem'].includes(c))) v += 0.6;
        // an upgrade on a card already upgraded stacks into something scary
        if ((me.mods[m.card] ?? []).length) v += 0.4;
      }
      return v;
    };
    let best = 0;
    for (let i = 1; i < options.length; i++) if (score(options[i]) > score(options[best])) best = i;
    return best as 0 | 1 | 2;
  }

  private decide(sim: Simulation): { card: CardId; x: number; y: number } | null {
    const me = sim.players[this.seat];
    const energy = me.energy / ENERGY_UNIT;
    const enemyTeam: Team = this.team === 0 ? 1 : 0;
    const affordable = me.hand.filter((c) => CARDS[c].cost <= energy);
    if (!affordable.length) return null;
    const sk = this.profile;
    const smart = this.roll(sk.spells);
    // A timely freeze is worth more than a late push into a board wipe.
    if (smart && affordable.includes('freezePulse') && sim.entities.some(e=>e.alive&&e.kind==='unit'&&e.team===this.team)) {
      const caster=sim.entities.find(e=>e.alive&&e.team===enemyTeam&&e.snapUntil!==undefined&&e.snapUntil>=sim.tick+Math.round(sk.reaction));
      if(caster) {
        const counter=this.at(sim,'freezePulse',caster.x,caster.y);
        if(counter)return counter;
      }
    }


    // Gather genuinely movable pressure;
    // don't pay to move an enemy group no distance next to the river.
    const checkout=smart?affordable.find(c=>String(c)==='checkoutChaos'):undefined;
    if(checkout!==undefined) {
      const ground=sim.entities.filter(e=>e.alive&&e.team===enemyTeam&&e.kind==='unit'&&!e.flying&&!e.hidden&&!e.diving&&!e.tunnelling&&this.home(sim, e.y)<14.5);
      let best:{x:number;y:number;score:number}|undefined;
      for(const e of ground) {
        const x=sim.arena.spec.bridges[sim.arena.laneOf(e.x)],y=e.y;
        const moves=sim.cardGeometry.checkoutTargets(this.team,{x,y},ground);
        const meaningful=moves.filter(m=>{const from=ground.find(e=>e.id===m.id)!;return this.home(sim, m.y)-this.home(sim, from.y)>.6;});
        const score=meaningful.length+meaningful.reduce((n,a)=>n+worth(ground.find(e=>e.id===a.id)!)*.08,0);
        if(meaningful.length>=2&&(!best||score>best.score))best={x,y,score};
      }
      if(best)return {card:checkout,x:best.x,y:best.y};
    }
    if (smart && affordable.includes('stampSlam')) {
      const finish=sim.towers(enemyTeam).find(t=>t.hp<=58);
      if(finish) {
        const aimed=this.at(sim,'stampSlam',finish.x,finish.y-forward(this.team)*2.4);
        if(aimed)return aimed;
      }
      const ground=sim.entities.filter(e=>e.alive&&e.team===enemyTeam&&e.kind==='unit'&&!e.flying&&!e.hidden&&!e.diving&&!e.tunnelling);
      const marks=sim.cardGeometry.predictStampAim(this.team,ground.map(e=>({
        id:e.id,x:e.x,y:e.y,vx:e.disabled||e.frozen||e.stunned?0:e.x-e.px,
        vy:e.disabled||e.frozen||e.stunned?0:e.y-e.py,radius:e.radius,value:worth(e),hp:e.hp,
      })),CARDS.stampSlam.spell!.radius,CARDS.stampSlam.spell!.damage,sim.cardEffects(this.seat,'stampSlam').stampRush);
      if(marks&&marks.value>=2.8) {
        const cast=this.at(sim,'stampSlam',marks.x,marks.y);
        if(cast)return cast;
      }
    }
    // ---------- defend ----------
    const patient = this.roll(sk.patience);
    const threats = sim.entities.filter((e) => e.alive && e.team === enemyTeam && e.kind === 'unit' && this.home(sim, e.y) < (patient ? 17 : 20));
    if (threats.length) {
      if (this.rng.next() < this.profile.sloppiness) { this.trace?.push(`${sim.tick} sloppy skip`); return null; }
      const d = this.defend(sim, threats, affordable, patient, smart);
      this.trace?.push(`${sim.tick} defend e=${energy.toFixed(1)} threats=${threats.length} hand=${affordable.join(',')} -> ${d ? d.card + '@' + d.x.toFixed(1) + ',' + d.y.toFixed(1) : 'none'}`);
      if (d) return d;
    }

    // ---------- beginners waste energy: a random card somewhere for no reason ----------
    if (this.roll(sk.waste)) {
      const any = this.rng.pick(affordable.filter((c) => CARDS[c].kind !== 'spell'));
      if (any) { this.trace?.push(`${sim.tick} waste ${any}`); return this.at(sim, any, 2 + this.rng.next() * (sim.arena.spec.width - 4), this.fromHome(sim, 2 + this.rng.next() * 10)); }
    }

    // ---------- spells on clumps / finishing towers ----------
    if (smart && affordable.includes('magmaMail')) {
      const spell=CARDS.magmaMail.spell!;
      const finish=sim.towers(enemyTeam).find(t=>t.hp<=Math.round(spell.damage*spell.towerFactor));
      if(finish)return {card:'magmaMail',x:finish.x,y:finish.y};
      const ground=sim.entities.filter(e=>e.alive&&e.team===enemyTeam&&e.kind==='unit'&&!e.flying&&!e.hidden&&!e.diving&&!e.tunnelling);
      const group=this.bestCluster(sim,ground,spell.radius*.88);
      if(group&&group.value>=5.3) {
        const travel=Math.round(spell.delay*20);
        return this.at(sim,'magmaMail',group.x+group.vx*travel,group.y+group.vy*travel);
      }
    }
    if (smart && affordable.includes('plasmaBomb')) {
      const enemyTowers = sim.towers(enemyTeam);
      const low = enemyTowers.find((t) => t.hp <= CARDS.plasmaBomb.spell!.damage * CARDS.plasmaBomb.spell!.towerFactor);
      if (low) return { card: 'plasmaBomb', x: low.x, y: low.y };
      const clump = this.bestCluster(sim, sim.entities.filter((e) => e.alive && e.team === enemyTeam && e.kind === 'unit'), CARDS.plasmaBomb.spell!.radius);
      if (clump && clump.value >= 5.5) return { card: 'plasmaBomb', ...this.lead(clump, true) };
    }

    if (smart && affordable.includes('floorIsLava')) {
      const spell=CARDS.floorIsLava.spell!;
      const ground=sim.entities.filter(e=>e.alive&&e.team===enemyTeam&&e.kind==='unit'&&!e.flying&&!e.hidden&&!e.diving&&!e.tunnelling);
      const clump=this.bestCluster(sim,ground,2.5);
      if(clump&&clump.value>=4.3) return {card:'floorIsLava',...this.lead(clump,true)};
      const low=sim.towers(enemyTeam).find(t=>t.hp<=Math.round(spell.damage*spell.towerFactor));
      if(low) return {card:'floorIsLava',x:low.x,y:low.y};
    }

    // Turn a real ground counterpush away from an allied attack, never spend it for chip.
    if (smart && affordable.includes('uTurnSiren')) {
      const allies=sim.entities.filter(e=>e.alive&&e.team===this.team&&e.kind==='unit'&&!e.flying&&this.home(sim, e.y)>15);
      if(allies.length){
        const ground=sim.entities.filter(e=>e.alive&&e.team===enemyTeam&&e.kind==='unit'&&!e.flying&&!e.hidden&&!e.diving&&!e.tunnelling&&!e.deployTicks&&!e.sirenTurn&&allies.some(a=>dist2(a.x,a.y,e.x,e.y)<=4.1**2));
        const c=this.bestCluster(sim,ground,CARDS.uTurnSiren.spell!.radius);
        if(c&&c.value>=3.3&&ground.filter(e=>dist2(e.x,e.y,c.x,c.y)<=CARDS.uTurnSiren.spell!.radius**2).length>=2) return {card:'uTurnSiren',x:c.x,y:c.y};
      }
    }

    // ---------- attack ----------
    // a sharp bot hits back in the other lane when you've just sunk a lot into one,
    // and pushes when it reckons you're out of energy
    const commit = this.enemyCommit && sim.tick - this.enemyCommit.tick < 160 && this.enemyCommit.energy >= 7 ? this.enemyCommit : null;
    const punishing = sk.punish > 0 && energy >= 5 && (commit !== null || this.enemyEnergy <= 2.5) && this.roll(sk.punish);
    const lane: 0 | 1 = punishing && commit ? (commit.lane === 0 ? 1 : 0) : this.attackLane(sim);
    const laneX = sim.arena.spec.bridges[lane];
    const mine = sim.entities.filter((e) => e.alive && e.team === this.team && e.kind === 'unit');
    const pushing = mine.filter((e) => this.home(sim, e.y) > 11);
    const isTank = (e: Entity) => e.card === 'mechTitan' || e.card === 'gooMonster' || e.card === 'streetBrawler' || e.card === 'woollyMammoth' || e.card === 'theGrandBrass' || e.card === 'bellhopBehemoth' || e.card === 'thunderRhino' || e.card === 'mirrorKnight' || e.card === 'riftjawLeviathan' || e.card === 'grudgeGorilla' || e.card === 'wreckingDuchess' || e.card === ('reactorRex' as CardId);
    const firstTank = pushing.find(isTank);
    const teammateTank = sim.players.length === 4 ? pushing.find((e) =>
      e.owner === (this.seat ^ 2) && isTank(e) && e.hp >= e.maxHp * 0.35 &&
      (!firstTank || this.home(sim, e.y) >= this.home(sim, firstTank.y) - 2)) : undefined;
    const tank = teammateTank ?? firstTank;

    // support a tank that's on its way
    if (tank && energy >= 3 && this.roll(sk.combo)) {
      const support = this.pick(affordable, ['laserDrone', 'hacker', 'rocketKid', 'mutinyMoon', 'zeppelinZapper', 'pinballPunk', 'mimicMuncher', 'jetRinkCourier', 'lidLarcenists', 'alienSwarm', 'ratPack', 'scrapBot', 'streetBrawler']);
      if (support && energy >= CARDS[support].cost + (sk.combo >= 0.95 ? 0 : 1)) {
        return this.at(sim, support, tank.x + this.jit(), this.fromHome(sim, Math.min(this.home(sim, tank.y) - 1.8, 13.5)));
      }
      // portal the tank over the gap
      if (affordable.includes('portal') && this.home(sim, tank.y) > 9 && this.home(sim, tank.y) < 14 && sk.combo >= 0.5) {
        return { card: 'portal', x: tank.x, y: tank.y };
      }
    }

    // Update F: Healing Rain on our own push when it's taking damage near their towers
    if (affordable.includes('healingRain') && sk.combo >= 0.3) {
      const hurt = mine.filter((e) => this.home(sim, e.y) > 14 && e.hp < e.maxHp * 0.7);
      const c = this.bestCluster(sim, hurt, CARDS.healingRain.spell!.radius);
      if (c && c.value >= 3.5) return { card: 'healingRain', x: c.x, y: c.y };
    }

    // portal a raptor (or any building-hunter) that's about to reach the bridge
    // (every bot uses its Portal on a runner, rather than leaving it stuck in hand)
    if (affordable.includes('portal')) {
      const runner = mine.find((e) => e.buildingsOnly && this.home(sim, e.y) > 10 && this.home(sim, e.y) < 14.5);
      if (runner && energy >= 4) return { card: 'portal', x: runner.x, y: runner.y };
    }

    const pushAt = sim.doubleEnergy ? sk.pushAt - sk.pressure : sk.pushAt;
    if (!punishing && energy < pushAt && energy < 10) return null;
    if (punishing) this.trace?.push(`${sim.tick} punish lane ${lane} (they have ~${this.enemyEnergy.toFixed(1)})`);

    // the Void Colossus costs 8: save up for it rather than spending on a smaller push
    if (me.hand.includes('voidColossus') && energy < 8.5 && !punishing) return null;
    // Reactor Rex (GOD, 9): the same, with a nearly full bar
    const REX = 'reactorRex' as CardId, TITAN = 'titan' as CardId;
    if ([REX, TITAN].some(card => me.hand.includes(card) && energy < CARDS[card].cost) && !punishing) return null;
    // The Brass tank gets support and space for Finale; it is not just the
    // cheapest-card-at-cap fallback that is never deliberately deployed.
    if (me.hand.includes('theGrandBrass') && !punishing && !tank && energy < 8.5) return null;
    // start a push from the back with a tank
    const tankCard = this.pick(affordable.filter((c) => c !== 'voidColossus' || energy >= 8.5), [REX, TITAN, 'theGrandBrass', 'riftjawLeviathan','voidColossus', 'mechTitan', 'bellhopBehemoth', 'wreckingDuchess', 'grudgeGorilla', 'woollyMammoth', 'cyberYeti', 'junkGolem', 'thunderRhino', 'mirrorKnight', 'snowballRoller', 'gooMonster', 'streetBrawler']);
    // (the big ones wait for a near-full bar so there's energy left to back them up)
    const bigTank = tankCard === 'mechTitan' || tankCard === 'voidColossus' || tankCard==='riftjawLeviathan' || tankCard==='theGrandBrass' || tankCard === REX || tankCard === TITAN;
    if (tankCard && (tankCard !== 'mechTitan' || energy >= (sk.combo >= 0.95 ? 9 : 8))) {
      const backY = bigTank ? 1.6 : 4;
      return this.at(sim, tankCard, laneX + (lane === 0 ? 1.5 : -1.5) + this.jit(), this.fromHome(sim, backY));
    }
    // Update F: a Beehive at the back keeps sending bees into the push
    if (affordable.includes('beehive') && energy >= 7) {
      return this.at(sim, 'beehive', laneX + (lane === 0 ? 2 : -2) + this.jit(), this.fromHome(sim, 5));
    }
    // fast building attacker at the bridge
    if (affordable.includes('raptorRider') && energy >= 6) {
      return this.at(sim, 'raptorRider', laneX + this.jit(), this.fromHome(sim, 13.5));
    }
    // a punish with no tank: send the fastest threat in
    if (punishing) {
      const fast = this.pick(affordable, ['raptorRider','sneakquake','jetRinkCourier','lidLarcenists','pinballPunk','mimicMuncher', 'alienSwarm', 'ratPack', 'mushroomMob', 'scrapBot', 'streetBrawler', 'rocketKid']);
      if (fast) return this.at(sim, fast, laneX + this.jit(), this.fromHome(sim, 13.5));
    }
    // Update F: situational cards shouldn't sit in hand forever: with a full bar, a Sky Harpoon
    // goes up in front of our tower, and Healing Rain tops up whatever of ours is hurt
    if (energy >= 9.5 && affordable.includes('skyHarpoon')) return this.at(sim, 'skyHarpoon', laneX + this.jit(), this.fromHome(sim, 6));
    if (energy >= 9 && affordable.includes('healingRain')) {
      const c = this.bestCluster(sim, mine.filter((e) => e.hp < e.maxHp * 0.85), CARDS.healingRain.spell!.radius);
      if (c && c.value >= 1.5) return { card: 'healingRain', x: c.x, y: c.y };
    }
    // leaking energy: play something cheap at the back
    if (energy >= 9.5 || this.roll(sk.waste * 2)) {
      // (a short-range Boom Box at the back would never be reached: it's kept for defence)
      const any = affordable.filter((c) => CARDS[c].kind !== 'spell' && c !== 'boomBox' && c !== 'skyHarpoon' && String(c)!=='bumperworks' && String(c)!=='whistleworks').sort((a, b) => CARDS[a].cost - CARDS[b].cost)[0];
      if (any) return this.at(sim, any, laneX + this.jit(), this.fromHome(sim, 3 + this.rng.next() * 2));
    }
    return null;
  }

  private defend(sim: Simulation, threats: Entity[], hand: CardId[], patient: boolean, smart: boolean): { card: CardId; x: number; y: number } | null {
    // where is the danger?
    // closer threats count more (urgency), so the right lane gets defended first
    const danger = (t: Entity) => worth(t) * (1 + Math.max(0, 12 - this.home(sim, t.y)) / 6);
    const byLane: [number, number] = [0, 0];
    for (const t of threats) byLane[sim.arena.laneOf(t.x)] += danger(t);
    let lane: 0 | 1 = byLane[1] > byLane[0] ? 1 : 0;
    if (sim.players.length === 4 && byLane[0] > 0 && byLane[1] > 0) {
      const critical: [boolean, boolean] = [false, false];
      const covering: [number, number] = [0, 0];
      for (const t of threats) if (this.home(sim, t.y) < 8) critical[sim.arena.laneOf(t.x)] = true;
      for (const e of sim.entities) if (e.alive && (e.kind === 'unit' || e.kind === 'building') &&
        e.owner === (this.seat ^ 2) && !e.buildingsOnly &&
        threats.some((t) => sim.arena.laneOf(t.x) === sim.arena.laneOf(e.x) && dist2(t.x, t.y, e.x, e.y) <= 6 ** 2)) {
        covering[sim.arena.laneOf(e.x)] += worth(e);
      }
      lane = pairedDefenseLane(this.seat, byLane, covering, critical);
    }
    const inLane = threats.filter((t) => sim.arena.laneOf(t.x) === lane);
    const total = inLane.reduce((a, t) => a + worth(t), 0);
    // is a tower already being hit? then any defence beats none
    const urgent = inLane.some((t) => this.home(sim, t.y) < 10);
    const air = inLane.filter((t) => t.flying).reduce((a, t) => a + worth(t), 0);
    const buildingHunters = inLane.filter((t) => t.buildingsOnly).reduce((a, t) => a + worth(t), 0);
    const swarm = inLane.filter((t) => t.maxHp < 200).length;
    const front = inLane.reduce((a, t) => (this.home(sim, t.y) < this.home(sim, a.y) ? t : a), inLane[0]);
    if (!front) return null;
    // patient defence: let them walk into tower range first (unless something dangerous is close)
    if (patient && this.home(sim, front.y) > 13 && total < 6) return null;

    const groundThreats=threats.filter(e=>!e.flying&&!e.hidden&&!e.diving&&!e.tunnelling);
    if(hand.includes('floorIsLava')){
      const c=this.bestCluster(sim,groundThreats,2.7);
      if(c&&c.value>=(smart?2.5:4.5))return {card:'floorIsLava',...this.lead(c,smart)};
    }
    if(hand.includes('uTurnSiren')&&this.home(sim, front.y)<13.4){
      const c=this.bestCluster(sim,groundThreats.filter(e=>!e.sirenTurn&&!e.deployTicks),CARDS.uTurnSiren.spell!.radius);
      const defenders=sim.entities.some(e=>e.alive&&e.team===this.team&&e.kind==='unit'&&dist2(e.x,e.y,front.x,front.y)<=4.6**2);
      if(c&&c.value>=(defenders||urgent?2:4))return {card:'uTurnSiren',x:c.x,y:c.y};
    }
    // splash spell on a clump
    if (hand.includes('plasmaBomb')) {
      const c = this.bestCluster(sim, threats, CARDS.plasmaBomb.spell!.radius);
      if (c && c.value >= (smart ? 4 : 6)) return { card: 'plasmaBomb', ...this.lead(c, smart) };
    }
    // Absolute Zero shatters whatever it freezes: worth casting on any decent group
    if (hand.includes('freezePulse') && sim.cardEffects(this.seat, 'freezePulse').execute && total >= 3.5 && this.home(sim, front.y) < 12) {
      const c = this.bestCluster(sim, threats, CARDS.freezePulse.spell!.radius * 1.3);
      if (c && c.value >= 3.5) return { card: 'freezePulse', x: c.x, y: c.y };
    }
    if (hand.includes('freezePulse') && total >= 7 && this.home(sim, front.y) < 9) {
      return { card: 'freezePulse', x: front.x, y: front.y };
    }
    // M3 spells: a meteor on a clump (it lands late: lead it more), a gravity well to bunch them up
    if (hand.includes('meteorStrike')) {
      const c = this.bestCluster(sim, threats, CARDS.meteorStrike.spell!.radius);
      if (c && c.value >= (smart ? 4.5 : 6.5)) { const l = this.lead(c, smart); return { card: 'meteorStrike', x: l.x, y: l.y + (l.y - c.y) * 0.6 }; }
    }
    // Time Warp on a push that has reached our side (slows it while the towers and troops work)
    if (hand.includes('timeWarp') && total >= (sim.cardEffects(this.seat, 'timeWarp').warpFreeze ? 4 : 6) && this.home(sim, front.y) < 10) {
      const c = this.bestCluster(sim, threats, CARDS.timeWarp.spell!.radius);
      if (c && c.value >= 4) return { card: 'timeWarp', x: c.x, y: c.y };
    }
    // Update F: Tar Pit under a ground push to hold it in tower range
    if (hand.includes('tarPit') && total - air >= 3 && this.home(sim, front.y) < 12) {
      const c = this.bestCluster(sim, threats.filter((t) => !t.flying), CARDS.tarPit.spell!.radius);
      if (c && c.value >= 2.5) return { card: 'tarPit', ...this.lead(c, smart) };
    }
    if (hand.includes('gravityWell') && total >= 5 && this.home(sim, front.y) < 11) {
      const c = this.bestCluster(sim, threats, CARDS.gravityWell.spell!.radius);
      if (c && c.value >= 4) return { card: 'gravityWell', x: c.x, y: c.y };
    }

    let best: CardId | null = null;
    let bestScore = urgent ? -1.5 : 0.5;
    for (const c of hand) {
      const def = CARDS[c];
      if (def.kind === 'spell') continue;
      const u = def.unit!;
      if (u.buildingsOnly || c === 'beehive') continue;
      const hitsAir = u.targets !== 'ground' || (c === 'turret' && sim.cardEffects(this.seat, 'turret').targetsAir);
      let s = 0;
      if (air > 0) s += hitsAir ? air * 1.6 : -air;
      const ground = total - air;
      if(String(c)==='whistleworks'&&air<=0)continue;
      if(String(c)==='bumperworks'&&ground<=0)continue;
      if (ground > 0 && (u.targets !== 'air' || (c === 'skyHarpoon' && sim.cardEffects(this.seat, 'skyHarpoon').targetsGround))) {
        s += ground * 0.8;
        if (buildingHunters > 0 && (c === 'turret' || c === 'alienSwarm' || c === 'scrapBot')) s += buildingHunters * 0.9;
        if (swarm >= 3 && (u.count ?? 1) > 1) s -= 0.8; // swarms trade poorly with swarms
        if (swarm >= 3 && c === 'turret') s += 1;
      }
      if(String(c)==='bumperworks'&&inLane.filter(e=>!e.flying&&e.range<=1&&e.radius<=.85).length>=2)s+=1.25;
      if(String(c)==='whistleworks'&&inLane.filter(e=>e.flying).length>=2)s+=.9;
      s -= def.cost * 0.45;
      // a weaker bot misjudges which card is the right answer
      if (this.profile.counter < 1) s += (this.rng.next() - 0.5) * 2 * (1 - this.profile.counter) * 3;
      if (s > bestScore) { bestScore = s; best = c; }
    }
    if (!best) return null;
    // place between the threat and our tower, a bit towards the middle to pull it
    const myTower = sim.towers(this.team).find((t) => t.towerType === 'side' && t.lane === lane) ?? sim.towers(this.team).find((t) => t.towerType === 'main');
    if (!myTower) return null;
    // Boom Box: right in the attackers' path, a little in front of them (its waves are short-range)
    if (best === 'boomBox') return this.at(sim, best, front.x + this.jit() * 0.5, this.fromHome(sim, Math.max(2.5, Math.min(this.home(sim, front.y) - 2.5, 12))));
    // A spring waits right in the incoming melee pocket, rather than
    // waiting at the back or pulling a flying target it cannot attack.
    if(String(best)==='bumperworks') {
      const ground=inLane.find(e=>!e.flying&&e.range<=1)??inLane.find(e=>!e.flying);
      if(!ground)return null;
      const inward=ground.x<sim.arena.spec.mid ? .8 : -.8;
      return this.at(sim,best,ground.x+inward+this.jit()*.33,this.fromHome(sim, Math.max(2.5,Math.min(12.2,this.home(sim, ground.y)-1.8))));
    }
    if(String(best)==='whistleworks') {
      const flight=inLane.find(e=>e.flying);
      if(!flight)return null;
      const x=flight.x+(sim.arena.spec.mid-flight.x)*.30;
      return this.at(sim,best,x+this.jit()*.4,this.fromHome(sim, Math.max(3.5,Math.min(10.8,this.home(sim, flight.y)-4))));
    }
    if (best === 'skyHarpoon') return this.at(sim, best, (myTower.x + sim.arena.spec.mid) / 2 + this.jit(), this.fromHome(sim, Math.min(this.home(sim, front.y) - 4, 8)));
    if (best === 'turret' || best==='boomerangBakery') return this.at(sim, best, (myTower.x + sim.arena.spec.mid) / 2 + this.jit(), this.fromHome(sim, Math.min(this.home(sim, front.y) - 3, 9)));
    const yHome = Math.max(2, Math.min(this.home(sim, front.y) - (CARDS[best].unit!.range > 2 ? 4 : 1.5), 13.5));
    const x = front.x + (sim.arena.spec.mid - front.x) * 0.15 + this.jit();
    return this.at(sim, best, x, this.fromHome(sim, yHome));
  }

  /** Best spell spot: centre of the most valuable group. */
  private bestCluster(sim: Simulation, units: Entity[], radius: number): { x: number; y: number; value: number; vx: number; vy: number } | null {
    let best: { x: number; y: number; value: number; vx: number; vy: number } | null = null;
    for (const c of units) {
      let value = 0, sx = 0, sy = 0, n = 0, vx = 0, vy = 0;
      for (const o of units) {
        if (dist2(o.x, o.y, c.x, c.y) <= radius * radius) {
          value += worth(o); sx += o.x; sy += o.y; n++;
          vx += o.x - o.px; vy += o.y - o.py;
        }
      }
      if (!best || value > best.value) best = { x: sx / n, y: sy / n, value, vx: vx / n, vy: vy / n };
    }
    void sim;
    return best;
  }

  /** Aim where a moving group will be when a delayed spell lands. */
  private lead(c: { x: number; y: number; vx: number; vy: number }, smart: boolean): { x: number; y: number } {
    if (!smart) return { x: c.x + this.jit(), y: c.y + this.jit() };
    const t = Math.round(this.profile.reaction) + 14; // reaction + bomb delay, in ticks
    return { x: c.x + c.vx * t, y: c.y + c.vy * t };
  }

  /** Attack the lane whose enemy side tower is weakest (or already gone). */
  private attackLane(sim: Simulation): 0 | 1 {
    const enemy = sim.towers(this.team === 0 ? 1 : 0).filter((t) => t.towerType === 'side');
    const left = enemy.find((t) => t.lane === 0), right = enemy.find((t) => t.lane === 1);
    if (!left) return 0;
    if (!right) return 1;
    const diff = left.hp - right.hp;
    if (Math.abs(diff) < 150) return this.rng.int(2) as 0 | 1;
    return diff < 0 ? 0 : 1;
  }

  private pick(hand: CardId[], preference: CardId[]): CardId | null {
    for (const c of preference) if (hand.includes(c)) return c;
    return null;
  }

  private jit(): number {
    return (this.rng.next() - 0.5) * 2 * this.profile.jitter;
  }

  /** Nudge a spot until it's a legal drop for this card. */
  private at(sim: Simulation, card: CardId, x: number, y: number): { card: CardId; x: number; y: number } | null {
    // Mecha Shark: a sharp bot sends it straight to the weakest enemy tower (just in front of it)
    if (sim.cardEffects(this.seat, card).deployAnywhere && this.roll(Math.min(1, this.profile.combo + 0.2))) {
      const t = sim.towers(this.team === 0 ? 1 : 0).sort((a, b) => (a.towerType === 'side' ? 0 : 1) - (b.towerType === 'side' ? 0 : 1) || a.hp - b.hp)[0];
      if (t) { x = t.x; y = t.y - (this.team === 0 ? 1 : -1) * (t.radius + 1.4); }
    }
    const tries: Array<[number, number]> = [[0, 0], [0.8, 0], [-0.8, 0], [0, -1], [0, -2], [1.5, -1], [-1.5, -1], [0, 1]];
    for (const [dx, dy] of tries) {
      const px = Math.min(sim.arena.spec.width - 0.6, Math.max(0.6, x + dx));
      const py = y + (this.team === 0 ? dy : -dy);
      if (sim.canPlay(this.seat, card, px, py).ok) return { card, x: px, y: py };
    }
    return null;
  }
}

/** Convenience for tests and the headless runner: a bot-vs-bot match controller. */
export function botController(bots: Bot[]) {
  return (sim: Simulation) => {
    for (const b of bots) for (const c of b.think(sim)) sim.queue(c);
  };
}
