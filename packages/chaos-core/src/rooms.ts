// Room codes for online 1v1 with friends (see docs/online-plan.md).
// 6 characters from an alphabet without look-alikes (no O/0, I/1, L), shown as "KX7-P2Q".
import { Rng } from './rng';

export const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export function makeRoomCode(seed: number): string {
  const rng = new Rng(seed >>> 0);
  let s = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += ROOM_ALPHABET[rng.int(ROOM_ALPHABET.length)];
  return s;
}

/** Clean what a player typed: upper-case, drop spaces and dashes. null if it can't be a code. */
export function normalizeRoomCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== ROOM_CODE_LENGTH) return null;
  for (const c of s) if (!ROOM_ALPHABET.includes(c)) return null;
  return s;
}

export const formatRoomCode = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`;

export const inviteLink = (base: string, code: string) => `${base.replace(/[?#].*$/, '')}?room=${code}`;
