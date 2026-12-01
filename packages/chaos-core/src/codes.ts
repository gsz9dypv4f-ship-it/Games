// Secret codes (Settings -> "Enter code"). Only the SHA-256 hash of each code is
// stored here, never the code itself. To add one:
//   node scripts/hash-code.mjs "THE CODE"      (prints the hash)
// then add { hash, reward } below. Codes are matched case-insensitively with
// spaces ignored, and each can be redeemed once per player.
import { CARDS, type CardId } from './balance';
import { grantCards, type Profile } from './economy';
import { sha256 } from './sha256';

export type CodeReward = { type: 'card'; card: string; count?: number } | { type: 'gems'; amount: number } | { type: 'coins'; amount: number };
export interface SecretCode { hash: string; reward: CodeReward; note?: string }

/** the real list (hashes only). The GOD card's code is added together with the card. */
export const SECRET_CODES: SecretCode[] = [];

export const normalizeCode = (code: string) => code.trim().toUpperCase().replace(/\s+/g, '');
export const hashCode = (code: string) => sha256(`chaos-clash-code:${normalizeCode(code)}`);

export type RedeemResult = { ok: true; reward: CodeReward; cardName?: string } | { ok: false; reason: string };

export function redeemCode(p: Profile, code: string, list: SecretCode[] = SECRET_CODES): RedeemResult {
  if (!normalizeCode(code)) return { ok: false, reason: 'Type a code first.' };
  const h = hashCode(code);
  const entry = list.find((c) => c.hash === h);
  if (!entry) return { ok: false, reason: "That code doesn't work." };
  p.codes ??= [];
  if (p.codes.includes(h)) return { ok: false, reason: 'You already used this code.' };
  const r = entry.reward;
  if (r.type === 'card') {
    if (!(r.card in CARDS)) return { ok: false, reason: 'This code is for a card that arrives in a later update.' };
    grantCards(p, r.card as CardId, r.count ?? 1);
  } else if (r.type === 'gems') p.gems += r.amount;
  else p.coins += r.amount;
  p.codes.push(h);
  return { ok: true, reward: r, cardName: r.type === 'card' ? CARDS[r.card as CardId].name : undefined };
}
