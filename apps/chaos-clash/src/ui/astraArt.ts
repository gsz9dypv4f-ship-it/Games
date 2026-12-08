// Astra's card art (art-astra/cards, packed by scripts/pack-astra-cards.mjs into public/cards):
// finished portraits (her art + backdrop + rarity frame) for every card, and her transparent
// hero renders. They replace the portraits the game used to render from the 3D models.
import { CARD_IDS, type CardId } from '@games/chaos-core';

const base = () => (import.meta.env.BASE_URL ?? '/').replace(/\/?$/, '/');
/** card id -> finished portrait (4:5, frame included) */
export const ASTRA_CARDS: Record<CardId, string> = Object.fromEntries(CARD_IDS.map((id) => [id, `${base()}cards/${id}.webp`])) as Record<CardId, string>;
/** card id -> the character / spell alone (transparent where it is a character) */
export const astraHero = (id: CardId) => `${base()}cards/hero/${id}.webp`;
