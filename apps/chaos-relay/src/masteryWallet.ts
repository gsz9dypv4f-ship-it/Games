import {
  EMPTY_MASTERY, MASTERY_COINS, MASTERY_MATCH_PLAY_CAP, MASTERY_PLAYS, MASTERY_WINS,
  isMasteryCard, masteryRank, masteryStar, type MasteryBattleCounts, type MasteryTally, type MasteryStarLoadout,
} from '../../../packages/chaos-core/src/masteryTrack';
import { upgradeCost } from '../../../packages/chaos-core/src/economy';
import type { CardId } from '../../../packages/chaos-core/src/balance';

type Row = Record<string, string | number | null>;
type Storage = {
  sql: { exec<T extends Row>(query: string, ...args: (string | number)[]): { toArray(): T[] } };
  transactionSync<T>(work: () => T): T;
};
const GRANT_NOT_SAVED = Symbol('mastery grant not saved');

type VerifiedMasteryResult = {
  owner: string;
  match: string;
  source: 'ranked-bot' | 'ranked-room';
  standardCompleted: boolean;
  win: boolean;
  /** Counts from this owner's actual seat in the trusted simulation, not accepted from HTTP. */
  plays: MasteryBattleCounts;
};

export class MasteryWallet {
  constructor(private readonly db: Storage) {
    const { sql } = db;
    sql.exec('CREATE TABLE IF NOT EXISTS card_mastery_rows(owner TEXT NOT NULL, card TEXT NOT NULL, plays INTEGER NOT NULL, wins INTEGER NOT NULL, claimed INTEGER NOT NULL, star INTEGER NOT NULL, PRIMARY KEY(owner,card))');
    sql.exec('CREATE TABLE IF NOT EXISTS card_mastery_receipts(owner TEXT NOT NULL, source TEXT NOT NULL, match TEXT NOT NULL, PRIMARY KEY(owner,source,match))');
  }
  read(owner: string, card: CardId): MasteryTally {
    return this.db.sql.exec<MasteryTally>('SELECT plays,wins,claimed,star FROM card_mastery_rows WHERE owner=? AND card=?', owner, card).toArray()[0] ?? { ...EMPTY_MASTERY };
  }
  /** Limit the cosmetic projection to the authorized deck and still-maxed owned cards. */
  equippedStars(owner: string, deck: readonly CardId[], level: (card: CardId) => number | undefined): MasteryStarLoadout {
    const result: MasteryStarLoadout = {};
    for (const card of deck) {
      if (!isMasteryCard(card)) continue;
      const actual=level(card);
      if (actual===undefined || !Number.isInteger(actual) || actual<1 || upgradeCost(card,actual)!==null) continue;
      const row=this.read(owner,card);
      const rank=masteryStar(row.star);
      if (rank && rank<=row.claimed && rank<=masteryRank(row)) result[card]=rank;
    }
    return result;
  }

  private write(owner: string, card: CardId, v: MasteryTally) {
    this.db.sql.exec('INSERT INTO card_mastery_rows VALUES(?,?,?,?,?,?) ON CONFLICT(owner,card) DO UPDATE SET plays=excluded.plays,wins=excluded.wins,claimed=excluded.claimed,star=excluded.star', owner, card, v.plays, v.wins, v.claimed, v.star);
  }
  record(result: VerifiedMasteryResult): boolean {
    return this.db.transactionSync(() => this.recordInVerifiedResultTransaction(result));
  }
  /** Invoke inside the verified result's transaction. No browser-submitted counters or match IDs. */
  recordInVerifiedResultTransaction(result: VerifiedMasteryResult): boolean {
    const { owner, match, source } = result;
    if (!result.standardCompleted || !owner || !match || match.length > 120 ||
      (source !== 'ranked-bot' && source !== 'ranked-room')) return false;
    const plays = Object.entries(result.plays).filter((p): p is [CardId, number] =>
      isMasteryCard(p[0]) && Number.isInteger(p[1]) && p[1] > 0 && p[1] <= MASTERY_MATCH_PLAY_CAP);
    if (!plays.length || plays.length > 8 ||
      this.db.sql.exec('SELECT 1 FROM card_mastery_receipts WHERE owner=? AND source=? AND match=?', owner, source, match).toArray().length) return false;
    this.db.sql.exec('INSERT INTO card_mastery_receipts VALUES(?,?,?)', owner, source, match);
    for (const [card, n] of plays) {
      const v = this.read(owner, card);
      this.write(owner, card, {
        ...v, plays: Math.min(MASTERY_PLAYS[2], v.plays + n),
        wins: Math.min(MASTERY_WINS[2], v.wins + (result.win ? 1 : 0)),
      });
    }
    return true;
  }
  /** Reward the next earned tier. The prize and tier marker share the profile's transaction. */
  claim(owner: string, card: unknown, owns: (card: CardId) => boolean, grantCoins: (coins: number) => boolean): number | null {
    if (!isMasteryCard(card)) return null;
    try {
      return this.db.transactionSync(() => {
        if (!owns(card)) return null;
        const v = this.read(owner, card);
        if (masteryRank(v) <= v.claimed) return null;
        const coins = MASTERY_COINS[v.claimed]!;
        if (!grantCoins(coins)) throw GRANT_NOT_SAVED;
        this.write(owner, card, { ...v, claimed: v.claimed + 1 });
        return coins;
      });
    } catch (error) {
      if (error === GRANT_NOT_SAVED) return null;
      throw error;
    }
  }
  /** A cosmetic equip, not an in-match stat. Zero clears the stars. */
  equipStar(owner: string, card: unknown, star: unknown, level: (card: CardId) => number | undefined): boolean {
    if (!isMasteryCard(card) || typeof star !== 'number' || !Number.isInteger(star) || star < 0 || star > 3) return false;
    return this.db.transactionSync(() => {
      const actual = level(card);
      if (actual === undefined || !Number.isInteger(actual) || actual < 1 || (star > 0 && upgradeCost(card, actual) !== null)) return false;
      const v = this.read(owner, card);
      if (star > v.claimed) return false;
      this.write(owner, card, { ...v, star });
      return true;
    });
  }
}
