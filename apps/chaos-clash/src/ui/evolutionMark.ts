import type { EvolutionId } from '@games/chaos-core';
import atlas from './evolutionArt/marks.webp';
import { el } from './dom';

const cells: Record<EvolutionId,readonly [number,number]> = {
  scrapBot:[0,0], streetBrawler:[1,0], cyberYeti:[2,0], woollyMammoth:[3,0], freezePulse:[0,1], stormWyrm:[1,1],
};

/** An original 19px silhouette; six 64px cells share one lazily requested atlas. */
export function evolutionMark(id: EvolutionId):HTMLElement {
  const mark=el('i','cc-evo-glyph');
  const [column,row]=cells[id];
  mark.style.backgroundImage=`url("${atlas}")`;
  mark.style.backgroundPosition=`${column/3*100}% ${row*100}%`;
  mark.setAttribute('aria-hidden','true');
  return mark;
}
