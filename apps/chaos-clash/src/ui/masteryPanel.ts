import {
  MASTERY_PLAYS, MASTERY_WINS, MASTERY_COINS, masteryRank, type MasteryTally,
} from '../../../../packages/chaos-core/src/masteryTrack';
import './masteryPanel.css';

export interface MasteryPanelModel {
  tally: MasteryTally;
  claim(): Promise<MasteryTally | null>;
  equip(star: number): Promise<MasteryTally | null>;
}

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, cls = '', contents = '') => {
  const node = document.createElement(name); node.className = cls; node.textContent = contents; return node;
};

export function createMasteryPanel(model: MasteryPanelModel, maxLevel: boolean, showStars?: (star:number)=>void): HTMLElement {
  let tally = model.tally;
  const details = tag('details', 'cc-mastery');
  const summary = tag('summary', 'cc-mastery-summary');
  const heading = tag('strong', '', 'Mastery & star levels');
  const badge = tag('span', 'cc-mastery-badge');
  summary.append(heading, badge);
  const body = tag('div', 'cc-mastery-body');
  const status = tag('p', 'cc-mastery-status');
  status.setAttribute('role', 'status');
  details.append(summary, body, status);
  details.addEventListener('toggle',()=>{
    // The collapsed bar is down the Card Info page. On expansion, show the
    // reward controls instead of leaving them below the bottom of the sheet.
    if(details.open&&details.isConnected)requestAnimationFrame(()=>details.scrollIntoView({block:'nearest'}));
  });
  let pending = false;
  function render() {
    const n = masteryRank(tally);
    showStars?.(tally.star);
    badge.textContent = tally.claimed ? `Rank ${tally.claimed}` : 'Unranked';
    body.replaceChildren();
    if (tally.claimed < 3) {
      const next = tally.claimed;
      for (const [title, value, max] of [
        ['Ranked plays', tally.plays, MASTERY_PLAYS[next]!],
        ['Ranked wins using this card', tally.wins, MASTERY_WINS[next]!],
      ] as const) {
        const row = tag('div', 'cc-mastery-progress');
        const progress = tag('progress');
        progress.value = Math.min(value, max); progress.max = max;
        progress.setAttribute('aria-label', title);
        row.append(tag('strong', '', title), tag('span', '', `${Math.min(value, max)}/${max}`), progress);
        body.append(row);
      }
      const claim = tag('button', 'cc-mastery-action', `Claim ${MASTERY_COINS[next]} coins`);
      claim.type = 'button'; claim.disabled = pending || n <= tally.claimed;
      claim.addEventListener('click', () => void apply(() => model.claim(), 'Mastery reward claimed.', '.cc-mastery-action'));
      body.append(claim);
    } else body.append(tag('p', 'cc-mastery-note', 'All three mastery ranks complete.'));
    body.append(tag('p', 'cc-mastery-note', maxLevel
      ? 'Star levels change the look, not the stats.'
      : 'Reach this card’s maximum level to equip stars.'));
    if (maxLevel && tally.claimed > 0) {
      const row = tag('div', 'cc-mastery-stars');
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Equipped star level');
      for (let i = 0; i <= tally.claimed; i++) {
        const button = tag('button', '', i === 0 ? 'Off' : `★ ${i}`);
        button.type = 'button'; button.disabled = pending;
        button.setAttribute('aria-label', i === 0 ? 'No stars' : `Star level ${i}`);
        button.setAttribute('aria-pressed', String(i === tally.star));
        button.addEventListener('click', () => void apply(() => model.equip(i), i ? `Star level ${i} equipped.` : 'Star levels cleared.', '.cc-mastery-stars button[aria-pressed="true"]'));
        row.append(button);
      }
      body.append(row);
    }
  }
  async function apply(action: () => Promise<MasteryTally | null>, done: string, focus: string) {
    if (pending) return;
    pending = true; body.setAttribute('aria-busy', 'true');
    body.querySelectorAll('button').forEach((node) => { node.disabled = true; });
    status.textContent = 'Saving…';
    try {
      const next = await action();
      if (!next) throw Error('Unavailable');
      tally = next; status.textContent = done;
    } catch {
      status.textContent = 'Couldn’t save. Try again.';
    } finally {
      pending = false; body.removeAttribute('aria-busy'); render();
      (body.querySelector<HTMLElement>(focus + ':not([disabled])') ?? summary).focus({ preventScroll: true });
    }
  }
  render(); return details;
}
