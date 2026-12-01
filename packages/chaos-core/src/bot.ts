// Computer opponent. Plays with exactly the same rules as a human: it sends
// commands through the same queue, pays the same energy, and only looks at
// what a player could see (the board, its own hand/energy). It never reads the
// opponent's hand, energy or next card.
import { ARENA, dist2, laneOf, type Team } from './arena';
import { CARDS, MOD_BY_ID, type CardId } from './balance';
import { Rng } from './rng';
import { ENERGY_UNIT, MOD_CHOICE_TICKS, type Command, type Entity, type Simulation } from './sim';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface Profile {
  /** ticks between decisions */
  period: number;
  /** ticks between deciding and the command landing (reaction time) */
  reaction: number;
  /** energy to sit on before starting a push */
  pushAt: number;
  /** placement wobble in tiles */
  jitter: number;
  /** chance to skip a good defensive play (slow reactions) */
  sloppiness: number;
  /** use spells smartly (lead moving targets, finish towers) */
  smartSpells: boolean;
  /** wait for attackers to cross so the tower helps */
  patientDefense: boolean;
}

const PROFILES: Record<Difficulty, Profile> = {
  easy: { period: 30, reaction: 24, pushAt: 9.5, jitter: 1.6, sloppiness: 0.45, smartSpells: false, patientDefense: false },
  normal: { period: 14, reaction: 10, pushAt: 8, jitter: 0.7, sloppiness: 0.12, smartSpells: true, patientDefense: false },
  hard: { period: 6, reaction: 4, pushAt: 7, jitter: 0.25, sloppiness: 0, smartSpells: true, patientDefense: true },
};

/** Rough "how much energy is this thing worth" for threat sums. */
function worth(e: Entity): number {
  if (!e.card) return 0;
  const def = CARDS[e.card];
  const count = def.unit?.count ?? 1;
  return e.variant === 'normal' ? (def.cost / count) * (e.hp / e.maxHp * 0.6 + 0.4) : 0.6;
}

export class Bot {
  readonly profile: Profile;
  private rng: Rng;
  private lastAct = -999;
  private handledOffer = -1;
  /** optional decision log (tests / tuning) */
  trace: string[] | null = null;

  constructor(readonly team: Team, readonly difficulty: Difficulty, seed: number) {
    this.profile = PROFILES[difficulty];
    this.rng = new Rng(seed ^ 0x5bd1e995);
  }

  /** "my side" distance: 0 = my back wall, 32 = enemy back wall */
  // distances are expressed on a 32-tile reference board, so every threshold
  // below keeps its meaning whatever the real arena length is
  private home(y: number): number {
    return (this.team === 0 ? y : ARENA.height - y) * (32 / ARENA.height);
  }

  private fromHome(h: number): number {
    const y = h * (ARENA.height / 32);
    return this.team === 0 ? y : ARENA.height - y;
  }

  /** Called every tick; returns commands to queue (already timestamped). */
  think(sim: Simulation): Command[] {
    const out: Command[] = [];
    const me = sim.players[this.team];
    const at = sim.tick + this.profile.reaction;
    // modifier choice
    // modifier choice: decide once per offer, about a second after it appears
    if (me.offer && me.offer.id !== this.handledOffer && sim.tick >= me.offer.expiresTick - MOD_CHOICE_TICKS + 20) {
      this.handledOffer = me.offer.id;
      out.push({ tick: at, team: this.team, type: 'pickMod', offerId: me.offer.id, choice: this.chooseMod(sim, me.offer.options) });
    }
    // Mythic ability: use it as soon as it's ready and the unit is in a fight
    // (easy bots wait a while longer before pressing it)
    for (const card of me.deck) {
      if (!CARDS[card].ability || !sim.canUseAbility(this.team, card).ok) continue;
      if (this.difficulty === 'easy' && this.rng.int(4) !== 0) continue;
      const busy = sim.entities.some((e) => e.alive && e.team === this.team && e.card === card && e.targetId >= 0);
      if (busy) { out.push({ tick: at, team: this.team, type: 'ability', card }); break; }
    }
    if (sim.tick - this.lastAct < this.profile.period || sim.result) return out;
    this.lastAct = sim.tick;
    const play = this.decide(sim);
    if (play) out.push({ tick: at, team: this.team, type: 'play', card: play.card, x: play.x, y: play.y });
    return out;
  }

  private chooseMod(sim: Simulation, options: [string, string]): 0 | 1 {
    if (this.difficulty === 'easy') return this.rng.int(2) as 0 | 1;
    const score = (id: string) => {
      const m = MOD_BY_ID[id];
      const r = m.rarity === 'epic' ? 3 : m.rarity === 'rare' ? 2 : 1;
      // prefer upgrading cards it plays a lot (cheap cards cycle more often)
      const cycle = 1 + (5 - Math.min(5, CARDS[m.card].cost)) * 0.1;
      // hard bot knows some modifiers are only good with others in the deck
      const synergy = this.difficulty === 'hard' && m.card === 'portal' && sim.players[this.team].deck.includes('mechTitan') ? 0.5 : 0;
      return r * cycle + synergy;
    };
    return score(options[1]) > score(options[0]) ? 1 : 0;
  }

  private decide(sim: Simulation): { card: CardId; x: number; y: number } | null {
    const me = sim.players[this.team];
    const energy = me.energy / ENERGY_UNIT;
    const enemyTeam: Team = this.team === 0 ? 1 : 0;
    const affordable = me.hand.filter((c) => CARDS[c].cost <= energy);
    if (!affordable.length) return null;

    // ---------- defend ----------
    const threats = sim.entities.filter((e) => e.alive && e.team === enemyTeam && e.kind === 'unit' && this.home(e.y) < (this.profile.patientDefense ? 17 : 20));
    if (threats.length) {
      if (this.rng.next() < this.profile.sloppiness) { this.trace?.push(`${sim.tick} sloppy skip`); return null; }
      const d = this.defend(sim, threats, affordable, energy);
      this.trace?.push(`${sim.tick} defend e=${energy.toFixed(1)} threats=${threats.length} hand=${affordable.join(',')} -> ${d ? d.card + '@' + d.x.toFixed(1) + ',' + d.y.toFixed(1) : 'none'}`);
      if (d) return d;
    }

    // ---------- spells on clumps / finishing towers ----------
    if (this.profile.smartSpells && affordable.includes('plasmaBomb')) {
      const enemyTowers = sim.towers(enemyTeam);
      const low = enemyTowers.find((t) => t.hp <= CARDS.plasmaBomb.spell!.damage * CARDS.plasmaBomb.spell!.towerFactor);
      if (low) return { card: 'plasmaBomb', x: low.x, y: low.y };
      const clump = this.bestCluster(sim, sim.entities.filter((e) => e.alive && e.team === enemyTeam && e.kind === 'unit'), CARDS.plasmaBomb.spell!.radius);
      if (clump && clump.value >= 5.5) return { card: 'plasmaBomb', ...this.lead(clump) };
    }

    // ---------- attack ----------
    const lane = this.attackLane(sim);
    const laneX = ARENA.bridges[lane];
    const mine = sim.entities.filter((e) => e.alive && e.team === this.team && e.kind === 'unit');
    const pushing = mine.filter((e) => this.home(e.y) > 11);
    const tank = pushing.find((e) => e.card === 'mechTitan' || e.card === 'gooMonster' || e.card === 'streetBrawler');

    // support a tank that's on its way
    if (tank && energy >= 3) {
      const support = this.pick(affordable, ['laserDrone', 'hacker', 'alienSwarm', 'scrapBot', 'streetBrawler']);
      if (support && energy >= CARDS[support].cost + (this.difficulty === 'hard' ? 0 : 1)) {
        return this.at(sim, support, tank.x + this.jit(), this.fromHome(Math.min(this.home(tank.y) - 1.8, 13.5)));
      }
      // portal the tank over the gap
      if (affordable.includes('portal') && this.home(tank.y) > 9 && this.home(tank.y) < 14 && this.difficulty !== 'easy') {
        return { card: 'portal', x: tank.x, y: tank.y };
      }
    }

    // portal a raptor (or any building-hunter) that's about to reach the bridge
    if (affordable.includes('portal') && this.difficulty !== 'easy') {
      const runner = mine.find((e) => e.buildingsOnly && this.home(e.y) > 10 && this.home(e.y) < 14.5);
      if (runner && energy >= 4) return { card: 'portal', x: runner.x, y: runner.y };
    }

    if (energy < this.profile.pushAt && energy < 10) return null;

    // start a push from the back with a tank
    const tankCard = this.pick(affordable, ['mechTitan', 'gooMonster', 'streetBrawler']);
    if (tankCard && (tankCard !== 'mechTitan' || energy >= (this.difficulty === 'hard' ? 9 : 8))) {
      const backY = tankCard === 'mechTitan' ? 1.6 : 4;
      return this.at(sim, tankCard, laneX + (lane === 0 ? 1.5 : -1.5) + this.jit(), this.fromHome(backY));
    }
    // fast building attacker at the bridge
    if (affordable.includes('raptorRider') && energy >= 6) {
      return this.at(sim, 'raptorRider', laneX + this.jit(), this.fromHome(13.5));
    }
    // leaking energy: play something cheap at the back
    if (energy >= 9.5 || this.difficulty === 'easy') {
      const any = affordable.filter((c) => CARDS[c].kind !== 'spell').sort((a, b) => CARDS[a].cost - CARDS[b].cost)[0];
      if (any) return this.at(sim, any, laneX + this.jit(), this.fromHome(3 + this.rng.next() * 2));
    }
    return null;
  }

  private defend(sim: Simulation, threats: Entity[], hand: CardId[], _energy: number): { card: CardId; x: number; y: number } | null {
    // where is the danger?
    // closer threats count more (urgency), so the right lane gets defended first
    const danger = (t: Entity) => worth(t) * (1 + Math.max(0, 12 - this.home(t.y)) / 6);
    const byLane = [0, 0];
    for (const t of threats) byLane[laneOf(t.x)] += danger(t);
    const lane = byLane[1] > byLane[0] ? 1 : 0;
    const inLane = threats.filter((t) => laneOf(t.x) === lane);
    const total = inLane.reduce((a, t) => a + worth(t), 0);
    // is a tower already being hit? then any defence beats none
    const urgent = inLane.some((t) => this.home(t.y) < 10);
    const air = inLane.filter((t) => t.flying).reduce((a, t) => a + worth(t), 0);
    const buildingHunters = inLane.filter((t) => t.buildingsOnly).reduce((a, t) => a + worth(t), 0);
    const swarm = inLane.filter((t) => t.maxHp < 200).length;
    const front = inLane.reduce((a, t) => (this.home(t.y) < this.home(a.y) ? t : a), inLane[0]);
    if (!front) return null;
    // patient defence: let them walk into tower range first (unless something dangerous is close)
    if (this.profile.patientDefense && this.home(front.y) > 13 && total < 6) return null;

    // splash spell on a clump
    if (hand.includes('plasmaBomb')) {
      const c = this.bestCluster(sim, threats, CARDS.plasmaBomb.spell!.radius);
      if (c && c.value >= (this.profile.smartSpells ? 4 : 6)) return { card: 'plasmaBomb', ...this.lead(c) };
    }
    if (hand.includes('freezePulse') && total >= 7 && this.home(front.y) < 9) {
      return { card: 'freezePulse', x: front.x, y: front.y };
    }
    // M3 spells: a meteor on a clump (it lands late: lead it more), a gravity well to bunch them up
    if (hand.includes('meteorStrike')) {
      const c = this.bestCluster(sim, threats, CARDS.meteorStrike.spell!.radius);
      if (c && c.value >= (this.profile.smartSpells ? 4.5 : 6.5)) { const l = this.lead(c); return { card: 'meteorStrike', x: l.x, y: l.y + (l.y - c.y) * 0.6 }; }
    }
    if (hand.includes('gravityWell') && total >= 5 && this.home(front.y) < 11) {
      const c = this.bestCluster(sim, threats, CARDS.gravityWell.spell!.radius);
      if (c && c.value >= 4) return { card: 'gravityWell', x: c.x, y: c.y };
    }

    let best: CardId | null = null;
    let bestScore = urgent ? -1.5 : 0.5;
    for (const c of hand) {
      const def = CARDS[c];
      if (def.kind === 'spell') continue;
      const u = def.unit!;
      if (u.buildingsOnly) continue;
      const hitsAir = u.targets !== 'ground' || (c === 'turret' && sim.cardEffects(this.team, 'turret').targetsAir);
      let s = 0;
      if (air > 0) s += hitsAir ? air * 1.6 : -air;
      const ground = total - air;
      if (ground > 0 && u.targets !== 'air') {
        s += ground * 0.8;
        if (buildingHunters > 0 && (c === 'turret' || c === 'alienSwarm' || c === 'scrapBot')) s += buildingHunters * 0.9;
        if (swarm >= 3 && (u.count ?? 1) > 1) s -= 0.8; // swarms trade poorly with swarms
        if (swarm >= 3 && c === 'turret') s += 1;
      }
      s -= def.cost * 0.45;
      if (s > bestScore) { bestScore = s; best = c; }
    }
    if (!best) return null;
    // place between the threat and our tower, a bit towards the middle to pull it
    const myTower = sim.towers(this.team).find((t) => t.towerType === 'side' && t.lane === lane) ?? sim.towers(this.team).find((t) => t.towerType === 'main');
    if (!myTower) return null;
    if (best === 'turret') return this.at(sim, best, (myTower.x + ARENA.mid) / 2 + this.jit(), this.fromHome(Math.min(this.home(front.y) - 3, 9)));
    const yHome = Math.max(2, Math.min(this.home(front.y) - (CARDS[best].unit!.range > 2 ? 4 : 1.5), 13.5));
    const x = front.x + (ARENA.mid - front.x) * 0.15 + this.jit();
    return this.at(sim, best, x, this.fromHome(yHome));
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
  private lead(c: { x: number; y: number; vx: number; vy: number }): { x: number; y: number } {
    if (!this.profile.smartSpells) return { x: c.x + this.jit(), y: c.y + this.jit() };
    const t = this.profile.reaction + 14; // reaction + bomb delay, in ticks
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
    const tries: Array<[number, number]> = [[0, 0], [0.8, 0], [-0.8, 0], [0, -1], [0, -2], [1.5, -1], [-1.5, -1], [0, 1]];
    for (const [dx, dy] of tries) {
      const px = Math.min(ARENA.width - 0.6, Math.max(0.6, x + dx));
      const py = y + (this.team === 0 ? dy : -dy);
      if (sim.canPlay(this.team, card, px, py).ok) return { card, x: px, y: py };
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
