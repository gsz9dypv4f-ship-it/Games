// Astra's Chaos Clash brand pack ("Arcade Portal", apps/chaos-clash/art-astra/brand) into the game.
// Run: node scripts/pack-astra-brand.mjs   (re-run after she updates the brand folder)
//
// - app/*.png (home-screen icons, maskable icon, favicon, iOS/iPad launch screens) are copied to
//   public/app under the same names, after checking each file's real size against its name and
//   that every launch screen index.html links exists in her set
// - identity/chaos-clash-favicon.svg -> public/app/favicon.svg
// - identity/chaos-clash-wordmark-640.png -> public/ui/brand/wordmark.webp (loading-screen logo)
// - loading-splash-780x1690.webp -> public/ui/brand/loading-splash.webp (loading-screen art)
// - public/manifest.webmanifest: the icon list rebuilt from what was copied (maskable included)
// Nothing here draws or changes her art: it only copies, re-encodes the wordmark as WebP and checks.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const APP = 'apps/chaos-clash';
const SRC = join(APP, 'art-astra/brand');
const OUT_APP = join(APP, 'public/app');
const OUT_UI = join(APP, 'public/ui/brand');
mkdirSync(OUT_APP, { recursive: true });
mkdirSync(OUT_UI, { recursive: true });

const problems = [];
const size = async (f) => { const m = await sharp(f).metadata(); return [m.width, m.height]; };
/** the size a file name promises: icon-192 -> 192x192, splash-1170x2532 -> 1170x2532 */
const expected = (name) => {
  const s = /^splash-(\d+)x(\d+)\.png$/.exec(name);
  if (s) return [+s[1], +s[2]];
  const i = /^(?:icon|icon-maskable|favicon)-(\d+)\.png$/.exec(name);
  if (i) return [+i[1], +i[1]];
  if (name === 'apple-touch-icon.png') return [180, 180];
  return null;
};

// ---- app icons + launch screens
const appDir = join(SRC, 'app');
const files = readdirSync(appDir).filter((f) => f.endsWith('.png')).sort();
for (const f of files) {
  const want = expected(f);
  const got = await size(join(appDir, f));
  if (want && (want[0] !== got[0] || want[1] !== got[1])) { problems.push(`${f}: is ${got.join('x')}, its name says ${want.join('x')}`); continue; }
  copyFileSync(join(appDir, f), join(OUT_APP, f));
}
for (const need of ['apple-touch-icon.png', 'favicon-32.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) {
  if (!files.includes(need)) problems.push(`missing ${need} in ${appDir}`);
}
// every launch screen index.html asks for must exist in her set
const html = readFileSync(join(APP, 'index.html'), 'utf8');
for (const [, href] of html.matchAll(/apple-touch-startup-image"[^>]*href="\/app\/([^"]+)"/g)) {
  if (!files.includes(href)) problems.push(`index.html links /app/${href}, which her brand folder doesn't have`);
}

// ---- favicon (vector), wordmark and loading art
const fav = join(SRC, 'identity/chaos-clash-favicon.svg');
if (existsSync(fav)) copyFileSync(fav, join(OUT_APP, 'favicon.svg')); else problems.push('missing identity/chaos-clash-favicon.svg');
const word = join(SRC, 'identity/chaos-clash-wordmark-640.png');
if (existsSync(word)) await sharp(word).webp({ quality: 90, alphaQuality: 100 }).toFile(join(OUT_UI, 'wordmark.webp'));
else problems.push('missing identity/chaos-clash-wordmark-640.png');
const splash = join(SRC, 'loading-splash-780x1690.webp');
if (existsSync(splash)) copyFileSync(splash, join(OUT_UI, 'loading-splash.webp')); else problems.push('missing loading-splash-780x1690.webp');

// ---- manifest icons (from what was copied)
const mPath = join(APP, 'public/manifest.webmanifest');
const manifest = JSON.parse(readFileSync(mPath, 'utf8'));
const icons = [];
for (const n of [192, 512]) if (existsSync(join(OUT_APP, `icon-${n}.png`))) icons.push({ src: `app/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' });
if (existsSync(join(OUT_APP, 'icon-maskable-512.png'))) icons.push({ src: 'app/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' });
if (existsSync(join(OUT_APP, 'favicon.svg'))) icons.push({ src: 'app/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' });
manifest.icons = icons;
writeFileSync(mPath, JSON.stringify(manifest, null, 2).replace(/\{\n\s+"src": ([^\n]+)\n\s+"sizes": ([^\n]+)\n\s+"type": ([^\n]+)\n\s+"purpose": ([^\n]+)\n\s+\}/g, '{ "src": $1 "sizes": $2 "type": $3 "purpose": $4 }') + '\n');

console.log(`brand: ${files.length} app images, favicon.svg, wordmark.webp, loading-splash.webp; manifest icons: ${icons.length}`);
if (problems.length) { console.error('problems:\n  ' + problems.join('\n  ')); process.exit(1); }
