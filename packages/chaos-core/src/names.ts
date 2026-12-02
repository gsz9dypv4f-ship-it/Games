// Player names (name#tag): the rules the game and the server both use.
// 3-16 characters: letters, digits, spaces, _ - . (no leading/trailing space)
// - no swearing / slurs: checked against hashed lists (FNV-1a of each banned word, so the
//   words themselves aren't written in the code). Letters are normalised first
//   (0->o, 1->i, 3->e, 4->a, 5->s, 7->t, @->a, $->s, repeated letters squeezed).
//   SUB words are banned anywhere in the name; WORD words only as a whole word
//   (they hide inside normal words, e.g. "grape", "Egypt").
//   To ban another word: add its fnv32 (and its squeezed form) to the right list.
// - no impersonation: names that look like staff / the game itself.

export const NAME_MIN = 3;
export const NAME_MAX = 16;
/** a name can be changed once per week (the first choice is free) */
export const RENAME_EVERY_MS = 7 * 24 * 3600_000;

export function fnv32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

const SUB = new Set<number>([
  0x021aeb20, 0x177c8489, 0x1d016fdd, 0x20127b3c, 0x20e05780, 0x21b3f221, 0x23d82baf, 0x24471e5a,
  0x2c1ef361, 0x2d708b46, 0x312d9805, 0x36c9c3b0, 0x37806886, 0x434859f8, 0x4486f243, 0x54882378,
  0x56d47862, 0x57119547, 0x6143ff13, 0x635b1b38, 0x6cd5e87b, 0x70d1d9e8, 0x7326f837, 0x75aa0138,
  0x7ba41c2b, 0x7c9ae63f, 0x7cd5c625, 0x802bffde, 0x81602170, 0x82f8e57e, 0x83215ded, 0x8519f92b,
  0x883eef41, 0x89364979, 0x8989ff88, 0x8ea4a899, 0x91b887d3, 0x91e43548, 0x92a4ff90, 0x93fa011c,
  0x94509405, 0x948002a1, 0x955b3ec5, 0x98967c52, 0x98bd2385, 0x99231a9c, 0x9deacc93, 0xa4705559,
  0xa49a9c69, 0xa6082881, 0xa66d6fca, 0xa856eb33, 0xac03ec98, 0xadf89f41, 0xb3dc78ff, 0xb99bf986,
  0xba509fa3, 0xba947f33, 0xbce248a6, 0xd13fac65, 0xd8a26d36, 0xd95c3b1f, 0xd9eb56dd, 0xda873962,
  0xdc08ae09, 0xdee6e18e, 0xdfbb1ceb, 0xe6774d4a, 0xe7587f0c, 0xe8e7a15a, 0xeac78a06, 0xeb4fbc6d,
  0xef08753c, 0xf3d231f7, 0xf6a4b84e, 0xf729446a, 0xf7c451c0, 0xf90879f8, 0xf9603045, 0xfd04fe16,
  0xfd442f20, 0xfd6086e9, 0xfd84968f, 0xfe3bdcc1,
]);
const SUB_LENS = [4,5,6,7,8,9,10,11,12];
const WORD = new Set<number>([
  0x0ab4b02e, 0x0bb73a7d, 0x1414e96a, 0x1a7e40b3, 0x1c7177e6, 0x21e8e371, 0x263c4ed4, 0x3272efda,
  0x3b8f1e69, 0x41ecf2d2, 0x4f172cd4, 0x50ce0758, 0x51a5ac08, 0x5851d227, 0x623aed28, 0x6537d094,
  0x6a1ec5ee, 0x6da44d42, 0x718d53ba, 0x71f345e8, 0x7df6521e, 0x7e8dde33, 0x82405e59, 0x8354ee7e,
  0x853febae, 0x8900b1cb, 0x8935cf9a, 0x8a1ccf21, 0x9ad9074a, 0x9e9fd1fc, 0xa01b13e7, 0xa38c0fc5,
  0xa6ca6ccb, 0xaddb803d, 0xadfe127f, 0xb1f8089d, 0xb312c8d3, 0xb70ae53e, 0xb90aa4f5, 0xbbe70fee,
  0xc8c8b2d0, 0xcbedab6c, 0xd22719e7, 0xd43b0d35, 0xd7337605, 0xdbafbd1d, 0xe00925c8, 0xea86e1d2,
  0xed561f98, 0xefc39037, 0xf08dd14b, 0xf23e2de2,
]);

/** names that pretend to be the game or its staff (compared without spaces / symbols) */
const RESERVED = ['admin', 'administrator', 'moderator', 'mod', 'staff', 'support', 'official', 'chaosclash', 'chaos clash', 'clashchaos', 'developer', 'dev', 'system', 'server', 'owner', 'gamemaster', 'gm', 'helpdesk', 'anthropic', 'claude', 'supercell', 'clashroyale'];
const RESERVED_PARTS = ['admin', 'moderator', 'chaosclash', 'official', 'staff', 'support', 'developer', 'gamemaster', 'supercell', 'clashroyale'];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't' };
const letters = (s: string) => [...s.toLowerCase()].map((c) => LEET[c] ?? c).join('').replace(/[^a-z]/g, '');
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');

/** tidy what the player typed: trim, single spaces */
export function cleanName(raw: string): string {
  return raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

/** the form two names are compared in (case and spacing don't make a different name) */
export function nameKey(name: string): string {
  return cleanName(name).toLowerCase();
}

function rude(name: string): boolean {
  const all = letters(name);
  for (const s of [all, squeeze(all)]) {
    for (const n of SUB_LENS) for (let i = 0; i + n <= s.length; i++) if (SUB.has(fnv32(s.slice(i, i + n)))) return true;
  }
  // whole words: split on spaces / symbols and on camelCase humps ("BigAss" -> big, ass)
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9@$!|+]+/).map(letters).filter(Boolean);
  for (const w of words) if (WORD.has(fnv32(w)) || WORD.has(fnv32(squeeze(w)))) return true;
  return false;
}

/** null when the name is fine, otherwise a short reason to show the player */
export function nameProblem(raw: string): string | null {
  const name = cleanName(raw);
  if (name.length < NAME_MIN) return `At least ${NAME_MIN} characters.`;
  if (name.length > NAME_MAX) return `At most ${NAME_MAX} characters.`;
  if (!/^[A-Za-z0-9 _.-]+$/.test(name)) return 'Letters, numbers, spaces, _ - and . only.';
  if (!/[A-Za-z]/.test(name)) return 'Use at least one letter.';
  const flat = letters(name);
  if (RESERVED.some((r) => letters(r) === flat) || RESERVED_PARTS.some((r) => flat.includes(r))) return "That name is reserved. Pick another.";
  if (rude(name)) return "That name isn't allowed. Pick another.";
  return null;
}

/** "Milo#4821" */
export const fullName = (name: string, tag: string) => `${name}#${tag}`;

/** parse "Milo#4821" (spaces around # allowed); null if it isn't name#tag */
export function parseFullName(s: string): { name: string; tag: string } | null {
  const m = /^(.+?)\s*#\s*(\d{4})$/.exec(cleanName(s));
  return m ? { name: cleanName(m[1]), tag: m[2] } : null;
}
