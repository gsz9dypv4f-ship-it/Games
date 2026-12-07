/** Separate server-owned shard/edition inventory; never imported from browser saves. */
import { isEvolutionId, SHARDS_TO_UNLOCK, type EvolutionId, type OwnedEvolution } from '../../../packages/chaos-core/src/evolutionRules';

type WalletState = OwnedEvolution & { shards:number };
type SqlRow=Record<string,string|number|null>;
type Storage = {
  sql:{exec<T extends SqlRow>(query:string,...args:(string|number)[]):{toArray():T[]}};
  transactionSync<T>(work:()=>T):T;
};
type Prize = { source:'chest'; tier:'legendary'|'chaos' }
  | { source:'season'; tier:54|90 }
  | { source:'tournament'; tier:6|9|12 };
export type ConfirmedShardAward = Prize & { owner:string; receipt:string };

function shardsFor(p:Prize) {
  if (p.source==='chest') return p.tier==='chaos'?2:p.tier==='legendary'?1:0;
  if (p.source==='season') return p.tier===90?2:p.tier===54?1:0;
  return p.source==='tournament' ? p.tier===12?2:p.tier===9||p.tier===6?1:0 : 0;
}

export class EvolutionWallet {
  constructor(private readonly storage:Storage) {
    this.storage.sql.exec('CREATE TABLE IF NOT EXISTS evolution_wallets(owner TEXT PRIMARY KEY NOT NULL,state TEXT NOT NULL)');
    this.storage.sql.exec('CREATE TABLE IF NOT EXISTS evolution_shard_receipts(owner TEXT NOT NULL,source TEXT NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(owner,source,receipt))');
  }
  read(owner:string): WalletState {
    const row=this.storage.sql.exec<{state:string}>('SELECT state FROM evolution_wallets WHERE owner=?',owner).toArray()[0];
    return row?JSON.parse(row.state) as WalletState:{shards:0,unlocked:[]};
  }
  private put(owner:string,state:WalletState) {
    this.storage.sql.exec('INSERT INTO evolution_wallets(owner,state) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET state=excluded.state',owner,JSON.stringify(state));
  }
  /** Called only from an already active authoritative prize transaction. No nested transaction:
   * the parent's award and this receipt succeed or roll back together. */
  recordInPrizeTransaction(award:ConfirmedShardAward):WalletState|null {
    const n=shardsFor(award);
    if(!n||!award.owner||!award.receipt||award.receipt.length>120)return null;
    const which=[award.owner,award.source,award.receipt] as const;
    if(this.storage.sql.exec('SELECT 1 FROM evolution_shard_receipts WHERE owner=? AND source=? AND receipt=?',...which).toArray().length)return null;
    const current=this.read(award.owner);
    const next={...current,shards:current.shards+n};
    this.storage.sql.exec('INSERT INTO evolution_shard_receipts(owner,source,receipt) VALUES(?,?,?)',...which);
    this.put(award.owner,next);
    return next;
  }
  /** ownsCard reads the fresh verified base-card inventory behind this same Directory account. */
  unlock(owner:string,card:unknown,ownsCard:(id:EvolutionId)=>boolean):WalletState|null {
    if(!isEvolutionId(card))return null;
    return this.storage.transactionSync(()=>{
      const current=this.read(owner);
      if(current.unlocked.includes(card)||current.shards<SHARDS_TO_UNLOCK||!ownsCard(card))return null;
      const next={...current,shards:current.shards-SHARDS_TO_UNLOCK,unlocked:[...current.unlocked,card]};
      this.put(owner,next);return next;
    });
  }
  equip(owner:string,card:unknown):WalletState|null {
    if(card!==null&&!isEvolutionId(card))return null;
    return this.storage.transactionSync(()=>{
      const current=this.read(owner);
      if(card!==null&&!current.unlocked.includes(card))return null;
      const next={...current,equipped:card??undefined};
      this.put(owner,next);return next;
    });
  }
}
