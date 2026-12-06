// Menu "Arena World" backdrops (Option A, interim): one wide picture per arena for the home /
// menu screens, baked from Astra's approved arena unlock art
// (apps/chaos-clash/art-astra/trophy-road-unlocks/arenas/<id>/unlock.webp).
// Run: node scripts/bake-menu-backdrops.mjs   (re-run after she updates that art)
//
// Per arena -> apps/chaos-clash/public/menu-backdrop/<id>.webp (1080x672, WebP, < 250 kB):
// - the unlock panel's enamel frame is cropped off (24 px each side)
// - the arena crest in the top-left corner is covered with the mirrored top-right corner,
//   feathered in (the panels are near-symmetric), so the backdrop carries no badge
// - the square painting sits in the middle, its left / right edges fade into blurred, darker
//   mirrored copies of itself, so it fills a landscape screen (Chromebook) and crops to a portrait one (phone)
// Nothing new is drawn: it only crops, mirrors, blurs and re-encodes her art.
// When Astra paints real menu backdrops, drop them in as public/menu-backdrop/<id>.webp instead.
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const APP = 'apps/chaos-clash';
const SRC = join(APP, 'art-astra/trophy-road-unlocks/arenas');
const OUT = join(APP, 'public/menu-backdrop');
const ARENAS = ['sunny', 'neon', 'junkyard', 'alien', 'lab'];
const FRAME = 24;            // px cropped off each side of the 720 px panel
const SQ = 720 - 2 * FRAME;  // 672
const W = 1080, H = SQ;      // output: 1080x672 (~1.6:1)
const FADE = 140;            // px of soft edge on the sharp square
const CREST = { x: 0, y: 0, w: 210, h: 210 }; // the crest corner, in cropped coords
const LIMIT = 250 * 1024;

mkdirSync(OUT, { recursive: true });

const mask = (w, h, svgBody) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svgBody}</svg>`);

for (const id of ARENAS) {
  const square = await sharp(join(SRC, id, 'unlock.webp')).extract({ left: FRAME, top: FRAME, width: SQ, height: SQ }).toBuffer();

  // the crest: mirrored top-right corner, feathered (alpha fades out towards the bottom-right)
  const patch = await sharp(square)
    .extract({ left: SQ - CREST.w, top: CREST.y, width: CREST.w, height: CREST.h }).flop()
    .ensureAlpha()
    .composite([{ input: mask(CREST.w, CREST.h, `<defs><radialGradient id="g" cx="0" cy="0" r="1"><stop offset="0.8" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`), blend: 'dest-in' }])
    .png().toBuffer();
  const clean = await sharp(square).composite([{ input: patch, left: CREST.x, top: CREST.y }]).png().toBuffer();

  // the square with soft left / right edges
  const soft = await sharp(clean).ensureAlpha()
    .composite([{ input: mask(SQ, SQ, `<defs><linearGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="${FADE / SQ}" stop-color="#fff"/><stop offset="${1 - FADE / SQ}" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`), blend: 'dest-in' }])
    .png().toBuffer();

  // the wide fill behind it: the square with mirrored copies either side (so the seams line up),
  // blurred and a little darker
  const side = (W - SQ) >> 1;
  const mirrored = await sharp(clean).flop().toBuffer();
  const strip = await sharp({ create: { width: SQ * 3, height: SQ, channels: 3, background: '#000' } })
    .composite([{ input: mirrored, left: 0, top: 0 }, { input: clean, left: SQ, top: 0 }, { input: mirrored, left: SQ * 2, top: 0 }])
    .png().toBuffer();
  const fill = await sharp(strip).extract({ left: SQ - side, top: 0, width: W, height: H })
    .blur(18).modulate({ brightness: 0.8 }).png().toBuffer();

  const out = join(OUT, `${id}.webp`);
  await sharp(fill).composite([{ input: soft, left: (W - SQ) >> 1, top: 0 }]).webp({ quality: 82, effort: 6 }).toFile(out);
  const kb = statSync(out).size;
  console.log(`${out}  ${W}x${H}  ${(kb / 1024).toFixed(1)} kB`);
  if (kb > LIMIT) { console.error(`${out} is over ${LIMIT / 1024} kB`); process.exitCode = 1; }
}
