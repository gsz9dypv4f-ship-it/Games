// Secret codes (Settings -> "Enter code").
//
// Only a salted SHA-256 hash of each code is stored here, never the code itself.
// Codes match ignoring case, spaces and dashes ("abcd efgh" = "ABCD-EFGH"), and each
// can be redeemed once per player (the redeemed hashes are saved in profile.codes), unless
// it's marked `repeatable` (then it works again whenever it has something left to give).
//
// To add a code:
//   node scripts/hash-code.mjs "ABCD-EFGH-JKLM"     (prints a ready-made { salt, hash } pair)
// then add it to SECRET_CODES below with its reward. Rewards can be combined with 'bundle'.
// A code for a card that isn't in the game yet still works: the unlock is saved in the
// profile and granted automatically once the card is added in a later update.
import { CARD_IDS, CARDS, type CardId } from './balance';
import { arenaIndex, freeSlot, grantCards, grantChest, type ChestKind, type ChestReward, type Profile } from './economy';
import { sha256 } from './sha256';

export type CodeReward =
  | { type: 'coins'; amount: number }
  | { type: 'gems'; amount: number }
  /** unlock a card (if needed) plus `count` extra copies */
  | { type: 'card'; card: string; count?: number }
  /** chests go into free slots (the rest open right away); `open`: they all open right away, no unlock timer */
  | { type: 'chests'; kind: ChestKind; count: number; open?: boolean }
  /** unlock every card in the game (Mythics included; GOD cards that exist) */
  | { type: 'allCards' }
  | { type: 'bundle'; rewards: CodeReward[] };

/** salt: random per code; hash = sha256(`${salt}:${normalised code}`) */
export interface SecretCode {
  salt?: string; hash: string; reward: CodeReward; note?: string;
  /** can be redeemed again and again (only for rewards that give just what's missing, like allCards) */
  repeatable?: boolean;
}

/** The real codes (salted hashes only). */
export const SECRET_CODES: SecretCode[] = [
  { note: 'Reactor Rex unlock', salt: 'c5f007866d22cb1c8e0e167f3a770dfe', hash: '0c0551f4e4fc8956c6afefe74b26661c7a9a960869a75c4859c6392641b82b6c', reward: { type: 'card', card: 'reactorRex' } },
  { note: '50,000 coins', salt: '67e83e6dbd0b7e24', hash: 'd629ec7cb0cb955ca648e72748348fd976c6ec9ab9d8f9b19567bf09fe37e4f7', reward: { type: 'coins', amount: 50_000 } },
  { note: '5,000 gems', salt: 'bf5884778b9f290b', hash: '1c3ee0fd25ca9ec079bfa282fdc55c7b4d997c25f7780d6687f1014bef54f8ab', reward: { type: 'gems', amount: 5_000 } },
  { note: '3 Legendary chests', salt: '2f8494c0d2b9cb35', hash: '3a2cb7a361b423e9949c2ae268429af4ee882df0e541bb5da001f59cc7aee989', reward: { type: 'chests', kind: 'legendary', count: 3 } },
  { note: 'Octo Overlord + 500 copies', salt: '5b24aa3dd9fd0049', hash: 'dd855728f7b43fe7a5fc6b6dcdb6ec0c8f73c11c64cd111a73c7af4795c70d74', reward: { type: 'card', card: 'octoOverlord', count: 500 } },
  { note: 'Junk Golem + 500 copies', salt: '95ab7d10818f9a05', hash: 'd2e380f539c88e127a08d372a2fb50bc9f3dc5b9af6167aace0a78f49d07f7bc', reward: { type: 'card', card: 'junkGolem', count: 500 } },
  { note: 'Storm Wyrm + 500 copies', salt: '6a0fb27ac98614d8', hash: '5200de749ca9669acc51ea710dd788cb42c85b7cd2a00f4f60eeee567ad24b8b', reward: { type: 'card', card: 'stormWyrm', count: 500 } },
  { note: 'GOD card Dexter (saved until the card arrives)', salt: '88f52287a59beb0a', hash: 'ce8b38d03eecf7d1355549ca79d8372a6c080afa79b1ca4daec5e6daf88fc316', reward: { type: 'card', card: 'dexter' } },
  { note: '1 Chaos Chest, opens at once', salt: 'e5b86f89866f4d30', hash: '187380d780cc8d4a83f521b6b65aef6f4e75e06f680571a9fb1befdabb4a2341', reward: { type: 'chests', kind: 'chaos', count: 1, open: true } },
  { note: '5 Chaos Chests', salt: '1238368d1a6f06a8', hash: '479fc3587934bc8978fe73d7088820704ff3640bc0cd80ca30656658a62e43e5', reward: { type: 'chests', kind: 'chaos', count: 5 } },
  { note: '20 Chaos Chests', salt: '5800ecb8b23608ac', hash: '786fa0f72ef30bd66423ffbba1f739449b1f9ef6515a15d057f8625f07527bc4', reward: { type: 'chests', kind: 'chaos', count: 20 } },
  { note: '50 Chaos Chests', salt: 'da9f2a4bac6ff373', hash: 'a26b3d4eaf6754d34c6c35eb11830b2a0a502b9ea3b7e06156f64d1441740d39', reward: { type: 'chests', kind: 'chaos', count: 50 } },
  { note: '100,000 gems', salt: '38d6f801c8f74652', hash: '6a6e3ba8b594ffb023dedbea38f12fc68aff43181b2c1211ee23ec017ee92f3f', reward: { type: 'gems', amount: 100_000 } },
  { note: 'mega pack: every card + 100,000 coins + 10,000 gems', salt: 'f1c52140a5965606', hash: 'd58f0a9df2d50c8b75c59c8af1f4acecc788fee695203fa0bb28f710ee6f651e', reward: { type: 'bundle', rewards: [{ type: 'allCards' }, { type: 'coins', amount: 100_000 }, { type: 'gems', amount: 10_000 }] } },
  { note: 'every missing card (no coins or gems), works again whenever new cards arrive', salt: 'd702bed9c8e4d04b', hash: '91c985ea4cfbf5d2c3e3bed715d72be9f26c2e07a0c7991a0146fb596b623f3a', reward: { type: 'allCards' }, repeatable: true },
];

/** the code as it's matched: upper case, no spaces, dashes or underscores */
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[\s\-_–—]+/g, '');
/** legacy entries (no salt) used one fixed prefix */
const LEGACY_SALT = 'chaos-clash-code';
export const hashCode = (code: string, salt = LEGACY_SALT) => sha256(`${salt}:${normalizeCode(code)}`);

/** what a code gave, ready to show the player */
export interface Granted {
  coins: number;
  gems: number;
  cards: Array<{ card: CardId; count: number; isNew: boolean }>;
  /** chests put into free chest slots */
  chestsToSlots: ChestKind[];
  /** chests with no free slot: opened right away (show the opening sequence) */
  chestsOpened: Array<{ kind: ChestKind; reward: ChestReward }>;
  /** cards that aren't in the game yet: saved, granted when they arrive */
  pending: string[];
}

export type RedeemResult =
  | { ok: true; reward: CodeReward; granted: Granted }
  | { ok: false; reason: string; why: 'empty' | 'invalid' | 'used' | 'slow-down' | 'nothing-new'; retryInMs?: number };

/** wrong guesses allowed per minute */
export const CODE_ATTEMPTS = { max: 5, windowMs: 60_000 };

export function redeemCode(p: Profile, code: string, list: SecretCode[] = SECRET_CODES, now = Date.now()): RedeemResult {
  if (!normalizeCode(code)) return { ok: false, why: 'empty', reason: 'Type a code first.' };
  // too many wrong guesses lately: wait (survives a reload: it's in the profile)
  p.codeFails = (p.codeFails ?? []).filter((t) => now - t < CODE_ATTEMPTS.windowMs && t <= now);
  if (p.codeFails.length >= CODE_ATTEMPTS.max) {
    const retryInMs = CODE_ATTEMPTS.windowMs - (now - p.codeFails[0]);
    return { ok: false, why: 'slow-down', retryInMs, reason: `Too many tries. Wait ${Math.ceil(retryInMs / 1000)} s.` };
  }
  const entry = list.find((c) => c.hash === hashCode(code, c.salt ?? LEGACY_SALT));
  if (!entry) {
    p.codeFails.push(now);
    return { ok: false, why: 'invalid', reason: 'Invalid code.' };
  }
  p.codes ??= [];
  if (!entry.repeatable && p.codes.includes(entry.hash)) return { ok: false, why: 'used', reason: 'Already redeemed.' };
  const granted: Granted = { coins: 0, gems: 0, cards: [], chestsToSlots: [], chestsOpened: [], pending: [] };
  give(p, entry.reward, granted);
  if (entry.repeatable) {
    const empty = !granted.coins && !granted.gems && !granted.cards.length && !granted.chestsToSlots.length && !granted.chestsOpened.length && !granted.pending.length;
    if (empty) return { ok: false, why: 'nothing-new', reason: 'You already have every card' };
  } else p.codes.push(entry.hash);
  return { ok: true, reward: entry.reward, granted };
}

function give(p: Profile, r: CodeReward, g: Granted) {
  switch (r.type) {
    case 'coins': p.coins += r.amount; g.coins += r.amount; break;
    case 'gems': p.gems += r.amount; g.gems += r.amount; break;
    case 'card': {
      const copies = r.count ?? 0;
      if (!(r.card in CARDS)) {
        // not in the game yet: keep it for when it arrives
        p.pendingCards = [...(p.pendingCards ?? []), { card: r.card, count: copies }];
        g.pending.push(r.card);
        break;
      }
      const card = r.card as CardId, isNew = !p.cards[card];
      grantCards(p, card, copies + (isNew ? 1 : 0)); // the first copy unlocks the card
      g.cards.push({ card, count: copies, isNew });
      break;
    }
    case 'allCards':
      for (const card of CARD_IDS) {
        if (p.cards[card] || CARDS[card].dev) continue;
        grantCards(p, card, 1);
        g.cards.push({ card, count: 0, isNew: true });
      }
      break;
    case 'chests':
      for (let i = 0; i < r.count; i++) {
        const slot = r.open ? -1 : freeSlot(p);
        if (slot >= 0) { p.chests[slot] = { kind: r.kind, arena: arenaIndex(p.trophies), unlockStart: null, unlockEnd: null }; g.chestsToSlots.push(r.kind); }
        else g.chestsOpened.push({ kind: r.kind, reward: grantChest(p, r.kind, arenaIndex(p.trophies)) });
      }
      break;
    case 'bundle': for (const x of r.rewards) give(p, x, g); break;
  }
}

/** Grant saved unlocks whose card has now arrived (call at start-up, after cards are
 *  registered). Returns the cards granted (empty when nothing was waiting). */
export function claimPendingCards(p: Profile): CardId[] {
  const out: CardId[] = [];
  const still: Array<{ card: string; count: number }> = [];
  for (const x of p.pendingCards ?? []) {
    if (x.card in CARDS) {
      const card = x.card as CardId, isNew = !p.cards[card];
      grantCards(p, card, x.count + (isNew ? 1 : 0));
      out.push(card);
    } else still.push(x);
  }
  if (out.length) p.pendingCards = still.length ? still : undefined;
  return out;
}

/** Replay only the new GOD unlock on legacy first sync. Other queued operations
 * are already represented in the legacy snapshot and must not grant twice. */
export function verifyReactorMigrationUnlock(p: Profile, submitted: readonly { t?: unknown; code?: unknown }[], now: number, codes: readonly SecretCode[] = SECRET_CODES): boolean {
  const allowed = codes.find((entry) => !entry.repeatable && typeof entry.salt === 'string' &&
    entry.reward.type === 'card' && entry.reward.card === 'reactorRex');
  if (!allowed || !CARDS.reactorRex) return false;
  // Imported hashes/ownership aren't proof, but the queued original plain input
  // can prove knowledge. Bound the work to the ordinary wrong-guess budget.
  p.codes = (p.codes ?? []).filter((hash) => hash !== allowed.hash);
  const input = submitted.filter((op) => op && op.t === 'code' && typeof op.code === 'string').slice(0, CODE_ATTEMPTS.max)
    .find((op) => hashCode(String(op.code).slice(0, 64), allowed.salt) === allowed.hash);
  if (!input) return false;
  return redeemCode(p, String(input.code).slice(0, 64), [allowed], now).ok;
}

/** a readable name for a card that isn't in the game yet ("stormWyrm" -> "Storm Wyrm") */
export const pendingName = (id: string) => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
