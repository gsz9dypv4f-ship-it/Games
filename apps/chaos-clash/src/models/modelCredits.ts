import { CARDS, type CardId } from '@games/chaos-core';
import manifest from './model-credits.json';

export interface ModelCredit {
  cardId: CardId;
  assetTitle: string;
  kind: 'model' | 'animation' | 'texture' | 'material';
  author: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  changes: string;
}

const kinds = new Set(['model', 'animation', 'texture', 'material']);
const https = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};

/** Metadata only. Verify publishing and modification permission with the source before shipping each asset. */
export function readModelCredits(input: unknown): readonly ModelCredit[] {
  if (!Array.isArray(input)) throw new Error('Model credits must be an array.');
  const seen = new Set<string>();
  return input.map((row: unknown, i: number) => {
    const error = () => new Error(`Invalid model credit in row ${i + 1}.`);
    if (!row || typeof row !== 'object') throw error();
    const r = row as Partial<ModelCredit>;
    const fields = [r.cardId, r.assetTitle, r.kind, r.author, r.sourceUrl, r.license, r.licenseUrl, r.changes];
    if (fields.some((s) => typeof s !== 'string' || !s.trim())) throw error();
    const credit = r as ModelCredit;
    if (!Object.hasOwn(CARDS, credit.cardId) || CARDS[credit.cardId].kind === 'spell'
      || !kinds.has(credit.kind) || !https(credit.sourceUrl) || !https(credit.licenseUrl)) throw error();
    const key = JSON.stringify([credit.cardId, credit.kind, credit.assetTitle, credit.sourceUrl]);
    if (seen.has(key)) throw new Error(`Duplicate model credit in row ${i + 1}.`);
    seen.add(key);
    return credit;
  });
}
export const MODEL_CREDITS = readModelCredits(manifest);
