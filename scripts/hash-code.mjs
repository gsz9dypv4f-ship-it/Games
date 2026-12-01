// Prints the hash to put in packages/chaos-core/src/codes.ts for a secret code.
//   node scripts/hash-code.mjs "MY CODE"
import { createHash } from 'node:crypto';
const code = (process.argv[2] ?? '').trim().toUpperCase().replace(/\s+/g, '');
if (!code) { console.error('usage: node scripts/hash-code.mjs "MY CODE"'); process.exit(1); }
console.log(createHash('sha256').update(`chaos-clash-code:${code}`).digest('hex'));
