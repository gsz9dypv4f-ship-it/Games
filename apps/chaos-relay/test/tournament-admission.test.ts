// A Mirror Match tournament week deals both sides the same random event deck. The Room must not
// turn the player away because that server-dealt deck has cards their account doesn't own
// (they would lose each round by timeout). Ordinary rounds still check ownership.
import {expect, it} from 'vitest';
import {STARTER_DECK, tournamentBotOptions, type ChaosEventRules, type BotMatchRecord} from '@games/chaos-core';
import {checksDeckOwnership} from '../src/tournament-admission';
import {pinnedRotation, WEEK, MONDAY} from '../src/tournament-ledger';

const record: Pick<BotMatchRecord, 'seed' | 'botTrophies' | 'deck' | 'levels' | 'towerLevel'> =
  {seed: 12345, botTrophies: 0, deck: [...STARTER_DECK], levels: {}, towerLevel: 1};

it('skips the ownership re-check only when the server dealt the decks for a Chaos-rule week', () => {
  // find the first week whose weekly rule is Mirror Match
  let rules: ChaosEventRules | undefined;
  for (let w = 0; w < 8 && !rules; w++) {
    const r = pinnedRotation(MONDAY + w * WEEK + 1);
    if (r?.id === 'mirrorMatch') rules = {id: r.id, rotation: r.rotation, v: 1};
  }
  expect(rules).toBeDefined();
  const mirror = tournamentBotOptions(record, rules);
  // the player's side is the event deck, not their own deck
  expect(mirror.options.decks[0]).not.toEqual(record.deck);
  expect(checksDeckOwnership({options: mirror.options})).toBe(false);
  // ordinary tournament rounds and ordinary rooms keep the check
  expect(checksDeckOwnership({options: tournamentBotOptions(record).options})).toBe(true);
  expect(checksDeckOwnership(undefined)).toBe(true);
});
