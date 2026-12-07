// Astra's finished card portraits (art-astra/cards/portraits: art + backdrop + rarity frame, 480x600)
// -> compact WebP files the game loads directly (public/cards/<cardId>.webp, 384x480).
// Her transparent hero renders (art-astra/cards/hero) -> public/cards/hero/<cardId>.webp (for UI
// spots that put a character in the game's own frame). Run: node scripts/pack-astra-cards.mjs
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ART = 'apps/chaos-clash/art-astra/cards';
const OUT = 'apps/chaos-clash/public/cards';
mkdirSync(join(OUT, 'hero'), { recursive: true });
const credits = JSON.parse(readFileSync('apps/chaos-clash/src/models/model-credits.json', 'utf8'));
const external = new Set(credits.filter((c) => c.kind === 'model').map((c) => c.cardId));
let total = 0;
for (const [dir, out, w, h, q] of [['portraits', OUT, 384, 480, 84], ['hero', join(OUT, 'hero'), 288, 360, 82]]) {
  for (const f of readdirSync(join(ART, dir)).filter((f) => f.endsWith('.png'))) {
    if (external.has(f.slice(0, -4))) continue; // keep the portrait rendered from the replacement model
    const dst = join(out, f.replace('.png', '.webp'));
    await sharp(join(ART, dir, f)).resize(w, h, { fit: 'fill' }).webp({ quality: q, alphaQuality: 90, effort: 6 }).toFile(dst);
    total += statSync(dst).size;
  }
}
console.log(`card art: ${(total / 1024).toFixed(0)} kB`);
