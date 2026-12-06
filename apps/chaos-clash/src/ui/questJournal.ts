import { JOURNAL_QUESTS, QUEST_LOGIN_REWARDS, questDay, questWeek, questResetAt, streakStatus, type Profile, type QuestCadence, type QuestJournal, type QuestReward } from '@games/chaos-core';
import { api, isError } from '../online/account';
import { progressSync } from '../online/progressSync';
import { el } from './dom';
import { kitIcon } from './kit';
import './questJournal.css';

type ClaimRequest = { action: 'quest'; quest: string; period: number } | { action: 'login'; period: number };
type ClaimReply = { journal: QuestJournal; now: number; reward: QuestReward };

export async function claimVerifiedJournal(p: Profile, action: ClaimRequest) {
  const r = await api<ClaimReply>(p, 'quest-journal', action);
  if (isError(r)) { progressSync.soon(100); return r; }
  // The endpoint has already committed the reward. Coins and gems remain part of the
  // main sync so pending offline gameplay is never overwritten by a separate balance write.
  p.questJournal = r.journal;
  progressSync.soon(40);
  return r;
}

export const formatJournalReward = (r: QuestReward) => [r.coins ? `${r.coins.toLocaleString('en-GB')} ${r.coins === 1 ? 'coin' : 'coins'}` : '', r.gems ? `${r.gems} ${r.gems === 1 ? 'gem' : 'gems'}` : ''].filter(Boolean).join(' + ');
const timer = (ms: number) => {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  const hours = Math.floor(minutes / 60);
  return hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
};
export function updateJournalClock(page: HTMLElement, now: number) {
  for (const node of page.querySelectorAll<HTMLElement>('[data-quest-clock]')) {
    const scope = node.dataset.questClock as QuestCadence;
    node.textContent = `Resets in ${timer(questResetAt(scope, now) - now)}`;
  }
}

export function buildQuestJournal(p: Profile, now: number, onClaim: (r: ClaimRequest, status: HTMLElement) => Promise<void>) {
  const view = el('section', 'cc-journal');
  view.setAttribute('aria-label', 'Verified Quest Journal');
  const head = el('div', 'journal-head');
  head.append(el('span', 'journal-icon', kitIcon('trophy')), el('h2', '', 'Quest Journal'));
  view.append(head, el('p', 'journal-intro', 'Finish replay-verified bot battles or online 1v1s. Daily reset: midnight UTC. Weekly reset: Monday.'));
  const status = el('p', 'journal-status');
  status.setAttribute('role', 'status');
  view.append(status);
  const journal = p.questJournal;
  const today = questDay(now);
  const eligible = !!journal && p.tutorial === 'done';
  const claim = (name: string, request: ClaimRequest, enabled: boolean) => {
    const b = el('button', 'journal-claim', 'Claim');
    b.type = 'button';
    b.setAttribute('aria-label', name);
    b.disabled = !enabled;
    b.addEventListener('click', async () => {
      b.disabled = true;
      status.textContent = 'Checking with the server…';
      try { await onClaim(request, status); } finally { b.disabled = !enabled; }
    });
    return b;
  };
  if (!journal) status.textContent = 'Connect to load your verified progress.';
  else if (!eligible) status.textContent = 'Finish the tutorial to start claiming rewards.';
  const streak = el('section', 'journal-streak');
  const state = journal ? streakStatus(journal, now) : null;
  const todayIndex = (state?.streak ?? 1) - 1;
  streak.append(el('h3', '', '7-day login streak'));
  const tiles = el('div', 'journal-tiles');
  QUEST_LOGIN_REWARDS.forEach((r, i) => {
    const day = el('div', `journal-day${i === 6 ? ' finale' : ''}${i === todayIndex ? ' current' : ''}`);
    day.setAttribute('aria-label', `Day ${i + 1}: ${formatJournalReward(r)}${i < todayIndex || (i === todayIndex && state?.claimed) ? ', claimed' : ''}`);
    day.append(el('small', '', `Day ${i + 1}`), el('b', '', i === 6 ? 'Grand reward' : i < todayIndex || (i === todayIndex && state?.claimed) ? '✓' : `+${r.coins}`));
    tiles.append(day);
  });
  const current = el('div', 'journal-reward-line');
  current.append(el('span', '', state?.claimed ? 'Today’s reward collected' : `Day ${todayIndex + 1}: ${formatJournalReward(QUEST_LOGIN_REWARDS[todayIndex])}`));
  if (!state?.claimed) current.append(claim('Claim today’s login reward', { action: 'login', period: today }, eligible));
  streak.append(tiles, current);
  if (todayIndex !== 6) streak.append(el('small', 'journal-jackpot', `Day 7: ${formatJournalReward(QUEST_LOGIN_REWARDS[6])}`));
  view.append(streak);
  for (const scope of ['daily', 'weekly'] as const) {
    const bucket = el('section', 'journal-period');
    const title = el('div', 'journal-period-head');
    const clock = el('small');
    clock.dataset.questClock = scope;
    title.append(el('h3', '', scope === 'daily' ? 'Daily Quests' : 'Weekly Quests'), clock);
    bucket.append(title);
    const key = scope === 'daily' ? today : questWeek(today);
    const d = journal?.[scope];
    for (const q of JOURNAL_QUESTS.filter(q => q.scope === scope)) {
      const progress = Math.min(q.goal, d?.key === key ? d.counts[q.metric] : 0);
      const claimed = d?.key === key && d.claimed.includes(q.id);
      const row = el('article', 'journal-goal');
      const gauge = el('progress');
      gauge.max = q.goal; gauge.value = progress;
      gauge.setAttribute('aria-label', q.title);
      const desc = el('div', 'journal-desc');
      desc.append(el('b', '', q.title), gauge, el('small', '', `${progress}/${q.goal} · ${formatJournalReward(q.reward)}`));
      row.append(desc, claimed ? el('small', 'journal-claimed', 'Claimed') : claim(`Claim ${q.title}`, { action: 'quest', quest: q.id, period: key }, eligible && progress >= q.goal));
      bucket.append(row);
    }
    view.append(bucket);
  }
  updateJournalClock(view, now);
  return view;
}
