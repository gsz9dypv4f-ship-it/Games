// Arena looks. Every arena uses the same clean, readable layout as Sunny Park
// (calm checkered field, clear lanes, a river with two bridges, props only
// outside the play area); a theme only swaps colours and prop shapes.
import type { ArenaDef } from '@games/chaos-core';
import type { Dressing } from './props';

export type ArenaId = ArenaDef['id'];
export type BaseArenaId = 'sunny' | 'neon' | 'junkyard' | 'alien' | 'lab';
const baseForFrontier = {
  'glacier-relay':'lab', 'sunken-foundry':'junkyard', 'crownfall-citadel':'sunny',
  'thunder-mesa':'junkyard', 'celestial-observatory':'lab',
} as const satisfies Record<Exclude<ArenaId,BaseArenaId>,BaseArenaId>;
export const proceduralBase = (id:ArenaId):BaseArenaId => Object.hasOwn(baseForFrontier,id)
  ? baseForFrontier[id as keyof typeof baseForFrontier] : id as BaseArenaId;
/** shapes used for the big props around the field (instead of trees) */
export type TallProp = 'tree' | 'box' | 'tires' | 'crystal' | 'tank';
export type SmallProp = 'bush' | 'box' | 'pod';

export interface ArenaTheme {
  id: ArenaId;
  sky: string; fog: string;
  hemi: [string, string, number]; sun: [string, number];
  /** ground outside the field */
  meadow: string; meadowSpots: [string, string]; meadowBlades: [string, string];
  /** the 1x1 checker of the field (light readable tones) */
  checker: [string, string];
  /** "r,g,b" of the lighter lane / tower strips */
  lane: string;
  /** "r,g,b" of trampled patches */
  worn: [number, number, number];
  /** tuft / fine texture strokes: dark and light "r,g,b" */
  tuftDark: string; tuftLight: string;
  water: [string, string]; waterEmissive: string; waterGlow: number;
  bank: string;
  plank: [string, string]; woodDark: string; stone: string; neon: string;
  curb: string;
  tall: TallProp; trunk: string; crowns: string[];
  small: SmallProp; smallColor: string;
  dots: string[];
  fence: string;
  rock: [number, number, number];
  mushStem: string; mushCap: string;
  lamp: string;
  crate: string; band: string; barrel: string;
  cloud: string | null;
  birds: boolean;
  /** Tripo props around the field (render/props.ts) */
  dress: Dressing;
}

const bases: Record<BaseArenaId, ArenaTheme> = {
  sunny: {
    id: 'sunny', sky: '#9fdcff', fog: '#bfe8ff', hemi: ['#fff3dc', '#7a9a4e', 1.65], sun: ['#ffe6bf', 2.5],
    meadow: '#63b84b', meadowSpots: ['60,140,45', '150,210,90'], meadowBlades: ['40,120,40', '175,225,115'],
    checker: ['#86c95c', '#8fd165'], lane: '240,255,200', worn: [196, 170, 112], tuftDark: '62,128,44', tuftLight: '214,248,150',
    water: ['#3cc0ee', '#1f93d8'], waterEmissive: '#0b4a7a', waterGlow: 0.3, bank: '#8f8a7c',
    plank: ['#c58a4f', '#b27943'], woodDark: '#7d5131', stone: '#d7d0c0', neon: '#45f0ff', curb: '#e3dccd',
    tall: 'tree', trunk: '#8a5a33', crowns: ['#3f9e3a', '#4fb247', '#5cbf4a', '#3a8f45'], small: 'bush', smallColor: '#4caa43',
    dots: ['#ff6a8a', '#ffd23d', '#ffffff', '#b98bff', '#ff9f3d'], fence: '#f6f1e6', rock: [0.08, 0.1, 0.7],
    mushStem: '#f3ead6', mushCap: '#ff5a5a', lamp: '#3a4256', crate: '#b8834c', band: '#5b5a60', barrel: '#9c6638', cloud: '#ffffff', birds: true,
    dress: { trees: 34, rocks: 10, lamps: 8, banners: 8 },
  },
  neon: {
    id: 'neon', sky: '#3a2a78', fog: '#4a3a8a', hemi: ['#d8c8ff', '#3a3a6a', 1.75], sun: ['#ffd0f0', 2.2],
    meadow: '#454e6a', meadowSpots: ['40,44,70', '110,120,160'], meadowBlades: ['50,56,80', '130,140,180'],
    checker: ['#8a8fb4', '#969bc0'], lane: '255,235,255', worn: [120, 112, 150], tuftDark: '70,76,104', tuftLight: '200,206,230',
    water: ['#e85ad8', '#6a24b8'], waterEmissive: '#ff2fd0', waterGlow: 0.32, bank: '#4f566e',
    plank: ['#6c7690', '#5d6680'], woodDark: '#3a4256', stone: '#8c93a6', neon: '#ff4fd8', curb: '#5b6276',
    tall: 'box', trunk: '#3a4256', crowns: ['#c9cfe0', '#aab2c8', '#d8dcea'], small: 'box', smallColor: '#7a84a0',
    dots: ['#ff4fd8', '#2ff3ff', '#ffe14d'], fence: '#8c93a6', rock: [0.65, 0.12, 0.55],
    mushStem: '#ffffff', mushCap: '#ff9f2e', lamp: '#2a3046', crate: '#4a5a80', band: '#2a3046', barrel: '#2ff3ff', cloud: '#7a68b8', birds: false,
    dress: { trees: 0, rocks: 4, lamps: 12, banners: 10, rockTint: '#9a8acc', night: true },
  },
  junkyard: {
    id: 'junkyard', sky: '#f2c98c', fog: '#e8bc80', hemi: ['#ffe9c8', '#7a5a3a', 1.6], sun: ['#ffd9a0', 2.5],
    meadow: '#8a7350', meadowSpots: ['100,80,50', '180,150,100'], meadowBlades: ['110,90,60', '190,165,110'],
    checker: ['#cdb07f', '#d6ba8a'], lane: '255,245,220', worn: [140, 108, 70], tuftDark: '120,100,60', tuftLight: '226,206,150',
    water: ['#4a7a6a', '#2a4a44'], waterEmissive: '#14302a', waterGlow: 0.25, bank: '#7a6a5a',
    plank: ['#a8663e', '#925634'], woodDark: '#5a4030', stone: '#8a8070', neon: '#ffb13d', curb: '#9a8a70',
    tall: 'tires', trunk: '#3a3530', crowns: ['#2a2a30', '#34343a', '#26262c'], small: 'box', smallColor: '#a8663e',
    dots: ['#c0c0c0', '#ffb13d', '#8a8a8a'], fence: '#8a6a4a', rock: [0.07, 0.35, 0.45],
    mushStem: '#3a6a9a', mushCap: '#3a6a9a', lamp: '#3a3a40', crate: '#8a6a4a', band: '#3a3a40', barrel: '#c0392b', cloud: '#f0dcc0', birds: true,
    dress: { trees: 0, rocks: 14, lamps: 6, banners: 8, rockTint: '#d9b48a' },
  },
  alien: {
    id: 'alien', sky: '#1f6a7a', fog: '#2a8a88', hemi: ['#c8fff0', '#4a2a70', 1.7], sun: ['#e8ffd8', 2.3],
    meadow: '#4e2f78', meadowSpots: ['60,30,100', '120,90,180'], meadowBlades: ['70,40,110', '150,120,210'],
    checker: ['#8c6ccc', '#9776d4'], lane: '210,255,240', worn: [90, 70, 140], tuftDark: '84,52,130', tuftLight: '170,240,220',
    water: ['#8af03a', '#2a9a3a'], waterEmissive: '#46c010', waterGlow: 0.32, bank: '#5a3a90',
    plank: ['#e8dcc0', '#d8caa8'], woodDark: '#8a7a60', stone: '#6a4aa0', neon: '#9dff3d', curb: '#5a3a90',
    tall: 'crystal', trunk: '#3a2a60', crowns: ['#2ff3ff', '#ff6ae0', '#7dff9a', '#a07bff'], small: 'pod', smallColor: '#2fd0b0',
    dots: ['#9dff3d', '#2ff3ff', '#ff6ae0'], fence: '#9a7ae0', rock: [0.75, 0.3, 0.5],
    mushStem: '#e8dcc0', mushCap: '#2ff3ff', lamp: '#3a2a60', crate: '#5a3a90', band: '#2a1a50', barrel: '#3a8a6a', cloud: '#a8f0e4', birds: false,
    dress: { trees: 0, rocks: 12, lamps: 8, banners: 8, rockTint: '#7fd9c8', night: true },
  },
  lab: {
    id: 'lab', sky: '#1c2440', fog: '#222c4a', hemi: ['#eef6ff', '#3a4460', 1.55], sun: ['#fff4e8', 2.25],
    meadow: '#2e3850', meadowSpots: ['30,38,56', '80,92,120'], meadowBlades: ['40,48,66', '90,104,130'],
    checker: ['#9aa6bc', '#8c99b0'], lane: '255,226,110', worn: [120, 132, 156], tuftDark: '110,122,146', tuftLight: '200,214,236',
    water: ['#5af0ff', '#1a8ad8'], waterEmissive: '#1a7ac0', waterGlow: 0.4, bank: '#6a7488',
    plank: ['#8a94a8', '#7a8498'], woodDark: '#3a4256', stone: '#9aa4b8', neon: '#3df0ff', curb: '#ffd84a',
    tall: 'tank', trunk: '#4a5470', crowns: ['#7dff3a', '#3df0ff', '#ff6ae0'], small: 'box', smallColor: '#5a6478',
    dots: ['#3df0ff', '#ff4a5a', '#7dff3a'], fence: '#ffd84a', rock: [0.6, 0.1, 0.6],
    mushStem: '#cfe8ff', mushCap: '#7dff3a', lamp: '#2a3046', crate: '#9aa4b8', band: '#3a4256', barrel: '#ffd84a', cloud: null, birds: false,
    dress: { trees: 0, rocks: 0, lamps: 12, banners: 10, night: true },
  },
};

function frontier(id:Exclude<ArenaId,BaseArenaId>,look:Partial<ArenaTheme>):ArenaTheme {
  return {...bases[proceduralBase(id)],...look,id};
}
export const THEMES: Record<ArenaId,ArenaTheme> = {
  ...bases,
  'glacier-relay':frontier('glacier-relay',{
    sky:'#8cb8ca',fog:'#99bbce',hemi:['#e5f6ff','#647798',1.58],sun:['#f3fbff',2.48],
    meadow:'#789eb1',checker:['#bed2d9','#adc6d1'],lane:'230,248,254',
    water:['#5aacc5','#2d6f96'],waterEmissive:'#3e869e',waterGlow:.23,
    curb:'#a0bed0',neon:'#81e9f6',
  }),
  'sunken-foundry':frontier('sunken-foundry',{
    sky:'#385953',fog:'#526c61',hemi:['#fff2ce','#4d6a61',1.42],sun:['#f5dfba',2.25],
    meadow:'#50695b',checker:['#97a68d','#879a87'],lane:'227,240,205',
    water:['#468e91','#28696e'],waterEmissive:'#427d6d',waterGlow:.22,neon:'#95efd4',
  }),
  'crownfall-citadel':frontier('crownfall-citadel',{
    sky:'#c3a58b',fog:'#bdab94',hemi:['#fff1df','#778695',1.62],sun:['#ffe7b8',2.4],
    meadow:'#ac886a',checker:['#a8b7b8','#97a9ac'],lane:'225,245,241',
    water:['#3f9ba6','#227481'],waterEmissive:'#367c83',waterGlow:.23,neon:'#ffe4a1',
  }),
  'thunder-mesa':frontier('thunder-mesa',{
    sky:'#9d7a80',fog:'#aa8080',hemi:['#fff3e6','#666e93',1.56],sun:['#ffe0bf',2.35],
    meadow:'#a16d5a',checker:['#9b9daa','#8c8e9e'],lane:'235,235,245',
    water:['#657a9b','#374f73'],waterEmissive:'#4a638a',waterGlow:.21,neon:'#f3c872',
  }),
  'celestial-observatory':frontier('celestial-observatory',{
    sky:'#383758',fog:'#494564',hemi:['#f2eaff','#505376',1.57],sun:['#f9f0ff',2.38],
    meadow:'#535478',checker:['#a6a4c0','#9593b1'],lane:'230,236,255',
    water:['#718bd9','#445c9a'],waterEmissive:'#4f6ac7',waterGlow:.27,neon:'#c8bdff',
  }),
};
