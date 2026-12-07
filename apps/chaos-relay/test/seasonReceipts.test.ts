import { expect, it } from 'vitest';
import { seasonAt } from '@games/chaos-core';
import { configuredSeasonStart, verifiedBotCrowns, verifiedRoomCrowns } from '../src/seasonReceipts';

it('leaves the calendar disabled until a valid UTC release date is explicitly configured',()=>{
  expect(configuredSeasonStart()).toBeUndefined();
  for(const bad of ['2026-02-31','2027-04-31','2027-01-19T08:00:00+00:00','yesterday','2027-01-19 ']) {
    expect(configuredSeasonStart(bad)).toBeUndefined();
  }
  const launch=configuredSeasonStart('2027-01-19')!;
  expect(seasonAt(launch-1,launch)).toBeNull();
  expect(seasonAt(launch,launch)?.startsAt).toBe(launch);
});

it('uses the signed bot ticket and verifier output, never an unconfirmed result',()=>{
  const ticket={id:'from-server',player:'ana',created:912};
  expect(verifiedBotCrowns(ticket,{ok:false,reason:'bad replay'})).toBeNull();
  expect(verifiedBotCrowns(ticket,{ok:true,winner:0,stars:[3,0],tick:42})).toEqual({
    owner:'ana',battle:'from-server',source:'ranked-bot',startedAt:912,crowns:3,
  });
});

it('does not award for a forfeit and issues independent crown receipts from normal Room play',()=>{
  const result={roomResultKey:'room:4',players:['ana','ben'] as [string,string],startedAt:25};
  expect(verifiedRoomCrowns(result)).toEqual([]);
  expect(verifiedRoomCrowns({...result,players:['ana','ana'],completedCrownScore:[3,2]})).toEqual([]);
  expect(verifiedRoomCrowns({...result,completedCrownScore:[4,1]})).toEqual([]);
  expect(verifiedRoomCrowns({...result,completedCrownScore:[3,2]})).toEqual([
    {owner:'ana',battle:'room:4',source:'ranked-room',startedAt:25,crowns:3},
    {owner:'ben',battle:'room:4',source:'ranked-room',startedAt:25,crowns:2},
  ]);
});
