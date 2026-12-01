// Prints a ready-to-paste salted hash for a secret code (packages/chaos-core/src/codes.ts).
//   node scripts/hash-code.mjs "ABCD-EFGH-JKLM"
// Matching ignores case, spaces and dashes, so any of those spellings gives a working entry.
import { createHash, randomBytes } from 'node:crypto';
const raw = process.argv[2] ?? '';
const code = raw.toUpperCase().replace(/[\s\-_–—]+/g, '');
if (!code) { console.error('usage: node scripts/hash-code.mjs "ABCD-EFGH-JKLM"'); process.exit(1); }
const salt = randomBytes(8).toString('hex');
const hash = createHash('sha256').update(`${salt}:${code}`).digest('hex');
console.log(`salt: '${salt}', hash: '${hash}'`);
