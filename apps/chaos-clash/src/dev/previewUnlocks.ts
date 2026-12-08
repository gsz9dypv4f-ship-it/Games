// PREVIEW ONLY: keep cards unlocked by a secret code on the preview copy, even though the
// server can't confirm them. The preview runs newer game code than the live server
// (protocol v5 vs v4), so the server doesn't know new cards like Reactor Rex: it would
// refuse the code and its copy of the progress would take the card away again on the next
// sync. Here the preview remembers the card and puts it back after every sync.
// In the live build IS_PREVIEW is the constant `false`, so all of this is dropped.
import { CARDS, deckProblem, grantCards, type CardId, type Profile, type RedeemResult } from '@games/chaos-core';
import { IS_PREVIEW } from '../preview';

const KEY = 'chaos-clash.preview-test-unlocks';

function load(): CardId[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).filter((c): c is CardId => c in CARDS); } catch { return []; }
}

/** a code was redeemed on the preview: remember the card it gave */
export function rememberPreviewUnlock(r: RedeemResult) {
  if (!IS_PREVIEW || !r.ok || r.reward.type !== 'card') return;
  const card = r.reward.card as CardId;
  const list = load();
  if (!list.includes(card)) list.push(card);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode: this session only */ }
}

/** after the server's copy replaced ours: give back the remembered cards (and the deck that used them) */
export function reapplyPreviewUnlocks(p: Profile, deckBefore: CardId[]) {
  if (!IS_PREVIEW) return;
  let added = false;
  for (const c of load()) if (!p.cards[c]) { grantCards(p, c, 1); added = true; }
  if (added && deckBefore.every((c) => p.cards[c]) && !deckProblem(deckBefore)) p.deck = deckBefore;
}
