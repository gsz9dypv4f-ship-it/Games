import { describe, expect, it } from 'vitest';
import {
  JOURNAL_QUESTS, MOD_BY_ID, applyOp, claimJournalLogin, claimJournalQuest, countQuestEvents,
  newProfile, profileFromProgress, progressOf, questDay, questResetAt, questWeek, recordQuestBattle,
  refreshJournal, streakStatus,
} from './index';

const DAY = 86_400_000;
const sunday = Date.UTC(2026, 11, 6, 23, 59, 59);
const monday = sunday + 1000;

describe('verified quest calendar', () => {
  it('starts weekly buckets Monday UTC, rolls both independently, and disallows stale or duplicate claims', () => {
    const p = newProfile(1);
    recordQuestBattle(p, sunday, true, false, { deploys: 13, unstoppable: 1 });
    expect(questResetAt('daily', sunday)).toBe(monday);
    expect(questResetAt('weekly', sunday)).toBe(monday);
    const d = questDay(sunday);
    expect(claimJournalQuest(p, sunday, 'daily-win', d)).toMatchObject({ ok: true, reward: JOURNAL_QUESTS[0].reward });
    const balance = p.coins;
    expect(claimJournalQuest(p, sunday, 'daily-win', d)).toEqual({ ok: false, reason: 'Already claimed' });
    expect(claimJournalQuest(p, monday, 'daily-win', d)).toEqual({ ok: false, reason: 'This quest has reset' });
    expect(refreshJournal(p, monday)).toMatchObject({ daily: { key: d + 1, counts: { wins: 0, deploys: 0 } }, weekly: { key: questWeek(d) + 1, counts: { unstoppable: 0 } } });
    recordQuestBattle(p, monday, false, true, { deploys: 9, unstoppable: 1 });
    expect(refreshJournal(p, monday + DAY)).toMatchObject({ daily: { counts: { deploys: 0 } }, weekly: { counts: { deploys: 9, unstoppable: 1 } } });
    expect(p.coins).toBe(balance);
  });

  it('counts successful troop/building plays and manually picked UNSTOPPABLE for the correct seat', () => {
    const id = Object.values(MOD_BY_ID).find(m => m.rarity === 'unstoppable')!.id;
    const evidence = { deploys: 0, unstoppable: 0 };
    countQuestEvents([
      { type: 'played', team: 0, seat: 0, card: 'scrapBot', x: 1, y: 2 },
      { type: 'played', team: 0, seat: 0, card: 'plasmaBomb', x: 1, y: 2 },
      { type: 'played', team: 1, seat: 1, card: 'scrapBot', x: 1, y: 2 },
      { type: 'modPicked', team: 0, modId: id, auto: true },
      { type: 'modPicked', team: 0, modId: id, auto: false },
      { type: 'modPicked', team: 1, modId: id, auto: false },
    ], 0, evidence);
    expect(evidence).toEqual({ deploys: 1, unstoppable: 1 });
  });

  it('awards exactly one login per UTC date, resets after a missed day, and gives a guaranteed day-seven reward', () => {
    const p = newProfile(2);
    const d = questDay(monday);
    expect(claimJournalLogin(p, monday, d + 1)).toMatchObject({ ok: false });
    for (let i = 0; i < 7; i++) {
      const at = monday + DAY * i;
      const r = claimJournalLogin(p, at, d + i);
      expect(r.ok).toBe(true);
      expect(claimJournalLogin(p, at + DAY - 1, d + i)).toMatchObject({ ok: false });
      if (i === 6) expect(r).toEqual({ ok: true, reward: { coins: 1200, gems: 30 } });
    }
    expect(streakStatus(p.questJournal!, monday + DAY * 7)).toMatchObject({ streak: 1, claimed: false });
    claimJournalLogin(p, monday + DAY * 7, d + 7);
    expect(streakStatus(p.questJournal!, monday + DAY * 9)).toMatchObject({ streak: 1, claimed: false });
    expect(profileFromProgress(progressOf(p)).questJournal).toEqual(p.questJournal);
  });

  it('does not let a legacy quest or login op bypass the new relay grants', () => {
    const p = newProfile(3);
    expect(applyOp(p, { t: 'quest', id: 'win2', at: monday, tz: 840 }, { verify: true })).toMatchObject({ ok: false });
    expect(applyOp(p, { t: 'login', at: monday, tz: -840 }, { verify: true })).toMatchObject({ ok: false });
    expect(p.questJournal).toBeUndefined();
  });
});
