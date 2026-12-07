/** Authoritative tournament ledger with transactionally applied results and rewards. */
import { advance, available, claim, openEntry, periodAt, type Entry, type Mode, type VerifiedResult } from './tournament-ledger';
import type { BotMatchRecord, ChaosEventRules } from '@games/chaos-core';

export type Loadout = Pick<BotMatchRecord, 'seed' | 'botTrophies' | 'deck' | 'levels' | 'towerLevel' | 'evolution'>;
export const RESULT_GRACE_MS = 4 * 60_000;
export type Ticket = { room: string; period: number; mode: Mode; issued: number; expires: number; loadout: Loadout; event?: ChaosEventRules };

type Scalar = string | number;
type Row = Record<string, Scalar | null>;
type Storage = {
  readonly sql: {exec<T extends Row>(query: string, ...args:Scalar[]): {toArray():T[]} };
  transactionSync<T>(body:()=>T): T;
};
const rejected = Symbol('tournament prize not granted');

export class TournamentStore {
  private readonly storage: Storage;
  constructor(storage: Storage) {
    this.storage=storage;
    storage.sql.exec('CREATE TABLE IF NOT EXISTS tournament_ledger (owner TEXT, mode TEXT, period INTEGER, state TEXT NOT NULL, PRIMARY KEY(owner,mode,period))');
    storage.sql.exec('CREATE TABLE IF NOT EXISTS tournament_attempts (room TEXT PRIMARY KEY NOT NULL, owner TEXT NOT NULL, mode TEXT NOT NULL, period INTEGER NOT NULL, until_ms INTEGER NOT NULL, phase TEXT NOT NULL)');
    storage.sql.exec('CREATE INDEX IF NOT EXISTS tournament_attempt_expires ON tournament_attempts(until_ms)');
    storage.sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS tournament_active_attempt ON tournament_attempts(owner, mode, period) WHERE phase='reserved'");
    storage.sql.exec('CREATE TABLE IF NOT EXISTS tournament_tickets (room TEXT PRIMARY KEY NOT NULL, ticket TEXT NOT NULL, expires INTEGER NOT NULL, room_open INTEGER NOT NULL DEFAULT 0)');
    const ticketColumns = new Set(storage.sql.exec<{name: string}>('PRAGMA table_info(tournament_tickets)').toArray().map(c => c.name));
    if (!ticketColumns.has('room_open')) storage.sql.exec('ALTER TABLE tournament_tickets ADD COLUMN room_open INTEGER NOT NULL DEFAULT 0');
    storage.sql.exec('CREATE INDEX IF NOT EXISTS tournament_ticket_expires ON tournament_tickets(expires)');
    storage.sql.exec('CREATE TABLE IF NOT EXISTS tournament_receipts (receipt TEXT PRIMARY KEY NOT NULL, room TEXT NOT NULL, owner TEXT NOT NULL, period INTEGER NOT NULL)');
    storage.sql.exec('CREATE INDEX IF NOT EXISTS tournament_receipt_period ON tournament_receipts(period)');
    storage.sql.exec('CREATE INDEX IF NOT EXISTS tournament_ledger_period ON tournament_ledger(period)');
  }
  get(owner:string, mode:Mode, period:number): Entry | null {
    const row = this.storage.sql.exec<{ state:string }>('SELECT state FROM tournament_ledger WHERE owner=? AND mode=? AND period=?',owner,mode,period).toArray()[0];
    return row ? JSON.parse(row.state) as Entry : null;
  }
  private put(entry:Entry) {
    this.storage.sql.exec('INSERT INTO tournament_ledger(owner,mode,period,state) VALUES (?,?,?,?) ON CONFLICT(owner,mode,period) DO UPDATE SET state=excluded.state',
      entry.player,entry.mode,entry.period,JSON.stringify(entry));
  }
  enter(owner:string, mode:Mode, now:number) {
    return this.storage.transactionSync(()=>{
      const existing=this.get(owner,mode,periodAt(now));
      if(existing) return existing;
      const entry=openEntry(owner,mode,now); this.put(entry); return entry;
    });
  }
  /** A ticket without a settled receipt after grace costs one loss, even if its Room opened. */
  private expire(owner: string, mode: Mode, period: number, now: number) {
    const attempt = this.storage.sql.exec<{room: string}>(
      "SELECT room FROM tournament_attempts WHERE owner=? AND mode=? AND period=? AND phase='reserved' AND until_ms<=?",
      owner, mode, period, now).toArray()[0];
    if (!attempt) return;
    const entry = this.get(owner, mode, period);
    if (entry && available(entry)) this.put({...entry, losses: entry.losses + 1});
    this.storage.sql.exec("UPDATE tournament_attempts SET phase='expired' WHERE room=?", attempt.room);
    this.storage.sql.exec('DELETE FROM tournament_tickets WHERE room=?', attempt.room);
  }

  makeTicket(owner: string, ticket: Ticket, now: number) {
    return this.storage.transactionSync(() => {
      const {room, period, mode, expires} = ticket;
      if (period !== periodAt(now) || expires <= now || expires > now + 20 * 60_000) return null;
      this.expire(owner, mode, period, now);
      const entry = this.get(owner, mode, period);
      if (!entry || !available(entry)) return null;
      const old = this.storage.sql.exec<{room: string}>(
        "SELECT room FROM tournament_attempts WHERE owner=? AND mode=? AND period=? AND phase='reserved'", owner, mode, period).toArray()[0];
      if (old) return this.ticket(owner, old.room);
      this.storage.sql.exec("INSERT INTO tournament_attempts VALUES (?,?,?,?,?,'reserved')", room, owner, mode, period, expires + RESULT_GRACE_MS);
      this.storage.sql.exec('INSERT INTO tournament_tickets (room,ticket,expires) VALUES (?,?,?)', room, JSON.stringify(ticket), expires);
      // Old receipts and tickets are not needed once a report's time window is long gone.
      const cutoff = now - 28 * 86_400_000;
      this.storage.sql.exec('DELETE FROM tournament_tickets WHERE expires<?', cutoff);
      this.storage.sql.exec('DELETE FROM tournament_attempts WHERE until_ms<?', cutoff);
      this.storage.sql.exec('DELETE FROM tournament_receipts WHERE period<?', period - 5);
      this.storage.sql.exec('DELETE FROM tournament_ledger WHERE period<?', period - 5);
      return ticket;
    });
  }

  read(owner: string, mode: Mode, period: number, now: number) {
    return this.storage.transactionSync(() => {
      this.expire(owner, mode, period, now);
      const entry = this.get(owner, mode, period);
      const room = this.storage.sql.exec<{room: string}>(
        "SELECT room FROM tournament_attempts WHERE owner=? AND mode=? AND period=? AND phase='reserved'", owner, mode, period).toArray()[0]?.room;
      const earlier = this.storage.sql.exec<{state: string}>(
        'SELECT state FROM tournament_ledger WHERE owner=? AND mode=? AND period<? AND period>=? ORDER BY period DESC', owner, mode, period, period - 4
      ).toArray().map(row => JSON.parse(row.state) as Entry);
      return {entry, earlier, active: room ? this.ticket(owner, room) : null};
    });
  }

  ticket(owner: string, room: string): Ticket | null {
    const row = this.storage.sql.exec<{ticket: string}>(
      "SELECT t.ticket FROM tournament_tickets t JOIN tournament_attempts a ON a.room=t.room WHERE t.room=? AND a.owner=? AND a.phase='reserved'", room, owner).toArray()[0];
    return row ? JSON.parse(row.ticket) as Ticket : null;
  }

  /** Record that the Room answered; the receipt deadline still applies. */
  markOpened(room: string): void {
    this.storage.sql.exec('UPDATE tournament_tickets SET room_open=1 WHERE room=?', room);
  }

  receiptCounted(receiptId: string): boolean {
    return this.storage.sql.exec('SELECT receipt FROM tournament_receipts WHERE receipt=?', receiptId).toArray().length > 0;
  }

  /** An authenticated Room can discard an expired result without retrying it or crediting it. */
  receiptExpired(receipt:VerifiedResult):boolean {
    return this.storage.sql.exec(
      "SELECT room FROM tournament_attempts WHERE room=? AND owner=? AND mode=? AND period=? AND phase='expired'",
      receipt.room, receipt.player, receipt.mode, receipt.entryPeriod).toArray().length > 0;
  }

  /** Restrict caller to the dedicated local/DO-only verified results channel. */
  settle(receipt:VerifiedResult, completedAt:number, receivedAt:number) {
    return this.storage.transactionSync(()=>{
      const present=this.storage.sql.exec<{ receipt:string }>('SELECT receipt FROM tournament_receipts WHERE receipt=?',receipt.receiptId).toArray()[0];
      if(present) return null;
      const attempt=this.storage.sql.exec<{owner:string; mode:string; period:number; until_ms:number; phase:string}>(
        'SELECT owner,mode,period,until_ms,phase FROM tournament_attempts WHERE room=?',receipt.room).toArray()[0];
      const ticket = this.ticket(receipt.player, receipt.room);
      if(!attempt || !ticket || attempt.phase!=='reserved' || attempt.owner!==receipt.player ||
        attempt.mode!==receipt.mode || attempt.period!==receipt.entryPeriod) return null;
      // Grace extends delivery, not the deadline for completing the match.
      if(receivedAt >= attempt.until_ms) {
        this.expire(receipt.player, receipt.mode, receipt.entryPeriod, receivedAt);
        return null;
      }
      if(!Number.isFinite(completedAt) || completedAt > ticket.expires) return null;
      const entry=this.get(receipt.player,receipt.mode,receipt.entryPeriod);
      if(!entry) return null;
      const next=advance(entry,receipt,new Set());
      if(!next) return null;
      this.storage.sql.exec('INSERT INTO tournament_receipts VALUES(?,?,?,?)',receipt.receiptId,receipt.room,receipt.player,receipt.entryPeriod);
      this.storage.sql.exec("UPDATE tournament_attempts SET phase='settled' WHERE room=?",receipt.room);
      this.storage.sql.exec('DELETE FROM tournament_tickets WHERE room=?', receipt.room);
      this.put(next); return next;
    });
  }
  /** Existing economy mutation must use this same storage, in this same transaction. */
  take(owner:string, mode:Mode, period:number, tier:number, grant:(prize: NonNullable<ReturnType<typeof claim>>['grant'])=>boolean) {
    try {
      return this.storage.transactionSync(()=>{
        const entry=this.get(owner,mode,period);
        const eligible=entry ? claim(entry,tier) : null;
        if(!eligible) return null;
        if(!grant(eligible.grant)) throw rejected;
        this.put(eligible.entry);
        return eligible;
      });
    } catch(error) {
      if(error===rejected) return null;
      throw error;
    }
  }
}
