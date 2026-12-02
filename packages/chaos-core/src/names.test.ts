import { describe, expect, it } from 'vitest';
import { cleanName, nameKey, nameProblem, parseFullName } from './names';

describe('player names', () => {
  it('lets normal names through, including ones with rude-looking parts inside real words', () => {
    for (const n of ['Milo', 'Classic', 'Grape', 'Egypt', 'Bassist', 'Cocktail', 'Dickens', 'Raccoon', 'Hancock', 'Analyst', 'Peacock', 'Therapist', 'Pakistan', 'Spicy', 'Cumberland', 'Assassin', 'Glass', 'Cocoon', 'Nutcracker', 'Nazir', 'Semenov', 'Torpedo', 'Montenegro', 'Nigam', 'Document', 'Titanic', 'Hello World', 'Sniper_99', 'xX.Pro-Gamer.Xx', 'Mississippi', 'Scrap Bot Fan', 'Devon', 'Essex', 'Middlesex']) {
      expect(nameProblem(n), n).toBeNull();
    }
  });
  it('blocks swearing (with l33t, spacing and stretched letters), staff / game names and bad shapes', () => {
    for (const n of ['Fuuuck', 'F u c k', 'sh1t', 'B1tch', 'BigAss', 'Big Ass', 'ADM1N', 'Admin', 'Chaos Clash', 'ChaosClash_Official', 'Moderator7', 'Mod', 'xx', '12345', 'Milo#1', 'way too long name here', 'Tab\tName<b>']) {
      expect(nameProblem(n), n).not.toBeNull();
    }
  });
  it('tidies spacing and compares without case; parses name#tag', () => {
    expect(cleanName('  Big   Milo ')).toBe('Big Milo');
    expect(nameKey('MiLo')).toBe(nameKey('milo'));
    expect(parseFullName('Milo # 4821')).toEqual({ name: 'Milo', tag: '4821' });
    expect(parseFullName('Big Milo#0042')).toEqual({ name: 'Big Milo', tag: '0042' });
    expect(parseFullName('Milo')).toBeNull();
  });
});
