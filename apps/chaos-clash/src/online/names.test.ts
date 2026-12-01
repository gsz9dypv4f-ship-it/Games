import { describe, expect, it } from 'vitest';
import { friendlyNames } from './names';

describe('opponent names online', () => {
  it('a friend who never set a name shows as Friend, not You', () => {
    expect(friendlyNames(['You', 'You'], 0)).toEqual(['You', 'Friend']);
    expect(friendlyNames(['You', 'You'], 1)).toEqual(['Friend', 'You']);
    expect(friendlyNames(['Ana', '  '], 0)).toEqual(['Ana', 'Friend']);
  });
  it('real names are kept', () => {
    expect(friendlyNames(['Ana', 'Ben'], 0)).toEqual(['Ana', 'Ben']);
    expect(friendlyNames(['Ana', 'Ben'], 1)).toEqual(['Ana', 'Ben']);
  });
});
