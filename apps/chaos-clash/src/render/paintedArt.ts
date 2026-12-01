// Painted card art: apps/chaos-clash/assets-src/cards/<cardId>.(png|webp) replaces the
// rendered portrait (cover-cropped from the centre and resized to the card's shape).
import type { CardId } from '@games/chaos-core';

const files = import.meta.glob('../../assets-src/cards/*.{png,webp,jpg,jpeg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** card id -> painted picture URL (as bundled) */
export const PAINTED: Partial<Record<CardId, string>> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace(/\.[a-z]+$/i, ''), url]),
) as Partial<Record<CardId, string>>;

/** Crop + resize every painted picture to the card's shape (JPEG data URLs). */
export async function loadPaintedArt(size = { w: 480, h: 600 }): Promise<Partial<Record<CardId, string>>> {
  const out: Partial<Record<CardId, string>> = {};
  await Promise.all(Object.entries(PAINTED).map(async ([id, url]) => {
    try {
      const img = new Image();
      img.src = url!;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = size.w; c.height = size.h;
      const k = Math.max(size.w / img.naturalWidth, size.h / img.naturalHeight); // cover
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      c.getContext('2d')!.drawImage(img, (size.w - w) / 2, (size.h - h) / 2, w, h);
      out[id as CardId] = c.toDataURL('image/jpeg', 0.9);
    } catch (err) { console.warn(`painted art for ${id} failed`, err); }
  }));
  return out;
}
