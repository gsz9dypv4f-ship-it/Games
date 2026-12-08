import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { LATEST_RELEASE } from './releaseNotes';

it('keeps the in-game note identical to the newest changelog entry', () => {
  const changelog = readFileSync(new URL('../../../../CHANGELOG.md', import.meta.url), 'utf8');
  const latest = changelog.split(/^## /m)[1]?.trim().split(/\r?\n/);
  expect(latest?.[0]).toBe(LATEST_RELEASE.heading);
  expect(latest?.filter((line) => line.startsWith('- ')).map((line) => line.slice(2))).toEqual(LATEST_RELEASE.bullets);
});
