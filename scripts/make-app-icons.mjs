// Home-screen app icons and iOS splash screens for Chaos Clash.
// Run: node scripts/make-app-icons.mjs   (writes apps/chaos-clash/public/app/*.png)
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const OUT = 'apps/chaos-clash/public/app';
mkdirSync(OUT, { recursive: true });

/** the badge: glossy blue/purple tile, golden lightning bolt with a dark outline and a shine */
const art = (full) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="35%" cy="25%" r="90%">
      <stop offset="0" stop-color="#7cc4ff"/><stop offset=".45" stop-color="#3f7dff"/><stop offset="1" stop-color="#4b2bb8"/>
    </radialGradient>
    <linearGradient id="bolt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff3a0"/><stop offset=".45" stop-color="#ffd23a"/><stop offset="1" stop-color="#ff9a1f"/>
    </linearGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#160a4a" flood-opacity=".55"/></filter>
  </defs>
  ${full ? '<rect width="512" height="512" fill="url(#bg)"/>' : '<rect x="16" y="16" width="480" height="480" rx="108" fill="url(#bg)" stroke="#1b1450" stroke-width="12"/>'}
  <g transform="translate(256 262) scale(${full ? 0.78 : 1}) translate(-256 -262)">
    <circle cx="256" cy="262" r="168" fill="#ffffff" opacity=".10"/>
    <g filter="url(#sh)">
      <path d="M292 58 118 290h112l-30 164 194-250H278z" fill="url(#bolt)" stroke="#2a1660" stroke-width="18" stroke-linejoin="round"/>
      <path d="M280 96 158 262h72" fill="none" stroke="#fffbe0" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>
    </g>
  </g>
  ${full ? '' : '<path d="M40 130 Q40 40 130 40 H382 Q472 40 472 130 V170 Q256 230 40 170z" fill="url(#gloss)"/>'}
</svg>`;

const png = (svg, size, file) => sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(`${OUT}/${file}`);

await png(art(false), 192, 'icon-192.png');
await png(art(false), 512, 'icon-512.png');
await png(art(true), 512, 'icon-maskable-512.png'); // full-bleed: Android/ChromeOS crop it to their own shape
await png(art(true), 180, 'apple-touch-icon.png');  // iOS rounds the corners itself
await png(art(false), 32, 'favicon-32.png');

// iOS splash screens (portrait, device pixels) - the same gradient as the loading screen
export const SPLASH = [
  [750, 1334, 375, 667, 2], [1242, 2208, 414, 736, 3], [1125, 2436, 375, 812, 3], [828, 1792, 414, 896, 2],
  [1242, 2688, 414, 896, 3], [1080, 2340, 360, 780, 3], [1170, 2532, 390, 844, 3], [1284, 2778, 428, 926, 3],
  [1179, 2556, 393, 852, 3], [1290, 2796, 430, 932, 3], [1206, 2622, 402, 874, 3], [1320, 2868, 440, 956, 3],
  [1536, 2048, 768, 1024, 2], [1668, 2388, 834, 1194, 2], [2048, 2732, 1024, 1366, 2],
];
for (const [w, h] of SPLASH) {
  const s = Math.round(Math.min(w, h) * 0.36);
  const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3f9cff"/><stop offset=".6" stop-color="#6a5cff"/><stop offset="1" stop-color="#b46cff"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
  const icon = await sharp(Buffer.from(art(false))).resize(s, s).png().toBuffer();
  await sharp(Buffer.from(bg)).composite([{ input: icon, left: Math.round((w - s) / 2), top: Math.round(h * 0.42 - s / 2) }]).png({ compressionLevel: 9 }).toFile(`${OUT}/splash-${w}x${h}.png`);
}
console.log('icons + splash screens written to', OUT);
