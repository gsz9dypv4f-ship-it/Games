// Ultra graphics update: every rebuilt model, keyed like UNIT_MODELS (these replace the old ones).
import type { ModelDef } from '../kit';
import { streetBrawler } from './brawler';
import { UNIT_MODELS_G1 } from './g1';
import { UNIT_MODELS_G2 } from './g2';
import { UNIT_MODELS_G3 } from './g3';
import { UNIT_MODELS_G4 } from './g4';
import { UNIT_MODELS_G5 } from './g5';

export const UNIT_MODELS_U: Record<string, ModelDef> = { streetBrawler, ...UNIT_MODELS_G1, ...UNIT_MODELS_G2, ...UNIT_MODELS_G3, ...UNIT_MODELS_G4, ...UNIT_MODELS_G5 };
