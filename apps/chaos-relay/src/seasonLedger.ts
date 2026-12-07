/** Directory-only storage behind the authenticated Season Pass API. */
import {
  addVerifiedSeasonCrowns, eligibleSeasonClaim, emptySeason, SEASON_CATCH_UP, SEASON_START, seasonAt, type SeasonProgress,
} from '../../../packages/chaos-core/src/seasonTrack';

type Scalar = string | number;
type Row = Record<string, Scalar | null>;
type Storage = {
  sql: {exec<T extends Row>(query: string, ...args: Scalar[]): {toArray():T[]}};
  transactionSync<T>(work: () => T): T;
};
type Reward = NonNullable<ReturnType<typeof eligibleSeasonClaim>>['reward'];
export type RankedCrownReceipt = {
  readonly owner: string;
  readonly battle: string;
  readonly source: 'ranked-room' | 'ranked-bot';
  readonly startedAt: number;
  readonly crowns: number;
};
const rejected = Symbol('season award did not commit');
const RECEIPT_PRUNE_INTERVAL = 15 * 60_000;
const RECEIPT_PRUNE_BATCH = 256;

export class SeasonLedger {
  private readonly launchUtc: number;
  constructor(private readonly storage: Storage, proposedLaunchUtc = SEASON_START) {
    if (!Number.isSafeInteger(proposedLaunchUtc) || proposedLaunchUtc < 0) throw Error('Invalid Season Pass launch epoch');
    this.storage.sql.exec('CREATE TABLE IF NOT EXISTS season_calendar (singleton INTEGER PRIMARY KEY CHECK(singleton=1), utc INTEGER NOT NULL)');
    this.storage.sql.exec('INSERT OR IGNORE INTO season_calendar(singleton,utc) VALUES(1,?)',proposedLaunchUtc);
    this.launchUtc=this.storage.sql.exec<{utc:number}>('SELECT utc FROM season_calendar WHERE singleton=1').toArray()[0].utc;
    this.storage.sql.exec('CREATE TABLE IF NOT EXISTS season_progress (owner TEXT NOT NULL, season INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(owner,season))');
    this.storage.sql.exec('CREATE TABLE IF NOT EXISTS season_receipts (owner TEXT NOT NULL, source TEXT NOT NULL, battle TEXT NOT NULL, season INTEGER NOT NULL, PRIMARY KEY(owner,source,battle))');
    this.storage.sql.exec('CREATE INDEX IF NOT EXISTS season_receipt_window ON season_receipts(season)');
    this.storage.sql.exec('CREATE TABLE IF NOT EXISTS season_receipt_retention (singleton INTEGER PRIMARY KEY CHECK(singleton=1), floor INTEGER NOT NULL, next_prune INTEGER NOT NULL)');
    this.storage.sql.exec('INSERT OR IGNORE INTO season_receipt_retention(singleton,floor,next_prune) VALUES(1,0,0)');
  }

  private get(owner: string, id: number): SeasonProgress {
    const row = this.storage.sql.exec<{data: string}>('SELECT data FROM season_progress WHERE owner=? AND season=?', owner, id).toArray()[0];
    return row ? JSON.parse(row.data) as SeasonProgress : emptySeason(id);
  }

  private save(owner: string, state: SeasonProgress) {
    this.storage.sql.exec(
      'INSERT INTO season_progress(owner,season,data) VALUES(?,?,?) ON CONFLICT(owner,season) DO UPDATE SET data=excluded.data',
      owner, state.season, JSON.stringify(state),
    );
  }

  /** Called only after the existing room or ranked bot verification completes. */
  recordVerifiedBattle(receipt: RankedCrownReceipt, serverNow: number) {
    const current = seasonAt(serverNow,this.launchUtc), battle = seasonAt(receipt.startedAt,this.launchUtc);
    if (!current || !battle || receipt.startedAt > serverNow || current.id - battle.id > SEASON_CATCH_UP ||
        !receipt.owner || !receipt.battle || !Number.isInteger(receipt.crowns) || receipt.crowns < 0 || receipt.crowns > 3 ||
        (receipt.source !== 'ranked-room' && receipt.source !== 'ranked-bot')) return null;
    return this.storage.transactionSync(() => {
      const retention = this.storage.sql.exec<{floor: number; next_prune: number}>(
        'SELECT floor,next_prune FROM season_receipt_retention WHERE singleton=1'
      ).toArray()[0];
      const floor = Math.max(retention.floor, current.id - SEASON_CATCH_UP);
      // Keep this floor even after dedupe rows disappear. A clock correction must not
      // make a season with pruned receipts eligible for new crown credit again.
      if (battle.id < floor) return null;
      if (floor > 0 && (floor > retention.floor || serverNow >= retention.next_prune)) {
        this.storage.sql.exec(
          'DELETE FROM season_receipts WHERE rowid IN (SELECT rowid FROM season_receipts WHERE season < ? ORDER BY season LIMIT ?)',
          floor, RECEIPT_PRUNE_BATCH
        );
        this.storage.sql.exec('UPDATE season_receipt_retention SET floor=?,next_prune=? WHERE singleton=1',
          floor, Math.max(retention.next_prune, serverNow + RECEIPT_PRUNE_INTERVAL));
      }
      const {owner,source,battle:id,crowns} = receipt;
      if (this.storage.sql.exec('SELECT 1 FROM season_receipts WHERE owner=? AND source=? AND battle=?', owner, source, id).toArray().length) return null;
      const progress = this.get(owner,battle.id);
      const next = addVerifiedSeasonCrowns(progress,battle.id,crowns);
      this.storage.sql.exec('INSERT INTO season_receipts(owner,source,battle,season) VALUES(?,?,?,?)',owner,source,id,battle.id);
      if (progress !== next) this.save(owner,next);
      return next;
    });
  }

  read(owner: string, serverNow: number) {
    const window = seasonAt(serverNow,this.launchUtc);
    if (!window) return null;
    return { window, current: this.get(owner,window.id), previous: window.id > 0 ? this.get(owner,window.id-1) : null };
  }

  /** The grant callback must write to this same transactional Directory storage. No optimistic client grant. */
  claim(owner: string, season: number, milestone: number, serverNow: number, grant: (reward: Reward) => boolean) {
    const current = seasonAt(serverNow,this.launchUtc);
    if (!current || !Number.isSafeInteger(season) || season < 0 || season > current.id || current.id - season > SEASON_CATCH_UP) return null;
    try {
      return this.storage.transactionSync(() => {
        const selected = eligibleSeasonClaim(this.get(owner,season),current,milestone);
        if (!selected) return null;
        if (!grant(selected.reward)) throw rejected;
        this.save(owner,selected.progress);
        return selected;
      });
    } catch (error) {
      if (error === rejected) return null;
      throw error;
    }
  }
}
