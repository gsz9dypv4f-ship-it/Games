// Card portraits rendered from the 3D models at startup (see render/cardArt).
import type { CardId } from '@games/chaos-core';

const art: Partial<Record<CardId, string>> = {};
export function setCardArt(a: Partial<Record<CardId, string>>) { Object.assign(art, a); }
export function cardArt(id: CardId): string | undefined { return art[id]; }
export function hasAllArt(ids: readonly CardId[]) { return ids.every((id) => !!art[id]); }
export function clearCardArt() { for (const k of Object.keys(art)) delete art[k as CardId]; }
