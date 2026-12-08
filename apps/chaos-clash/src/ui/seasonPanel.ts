import { eligibleSeasonClaim, seasonAt, seasonTrack, SEASON_LENGTH, type SeasonProgress, type SeasonTheme, type SeasonWindow } from '@games/chaos-core';
import { button, el } from './dom';
import { kitIcon } from './kit';
import { menuBackdropUrl } from './menuBackdrop';
import './seasonPanel.css';
import neonPremiere from './kit/seasons/neon-afterdark-sigil.svg?url&no-inline';
import junkyardSigil from './kit/seasons/junkyard-jamboree-sigil.svg?url&no-inline';
import alienSigil from './kit/seasons/alien-bloom-sigil.svg?url&no-inline';
import labSigil from './kit/seasons/lab-breakout-sigil.svg?url&no-inline';

const seasonSigil: Record<SeasonTheme, string> = {
  'neon-afterdark': neonPremiere,
  'junkyard-jamboree': junkyardSigil,
  'alien-bloom': alienSigil,
  'lab-breakout': labSigil,
};

export type SeasonView = { window: SeasonWindow; current: SeasonProgress; previous: SeasonProgress | null };
type Mode = 'track' | 'catch-up';
type Api = {
  read(): Promise<SeasonView>;
  claim(season: number, milestone: number): Promise<SeasonView>;
};
const names: Record<SeasonTheme, string> = {
  'neon-afterdark':'Neon Afterdark', 'junkyard-jamboree':'Junkyard Jamboree',
  'alien-bloom':'Alien Bloom', 'lab-breakout':'Lab Breakout',
};
const arena: Record<SeasonTheme, string> = {
  'neon-afterdark':'neon', 'junkyard-jamboree':'junkyard', 'alien-bloom':'alien', 'lab-breakout':'lab',
};
const rewardIcons: Record<ReturnType<typeof seasonTrack>[number]['reward']['kind'], string> = {
  chest:'chest-brass', emote:'chaos-mark', 'tower-skin':'tower-skin', gold:'coin', gems:'gem', cards:'deck',
};
const deadline = new Intl.DateTimeFormat('en-GB', {timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});

export function seasonPanelState(view: SeasonView, mode: Mode) {
  const progress = mode === 'track' ? view.current : view.previous;
  if (!progress) return null;
  const window = mode === 'track' ? view.window : seasonAt(view.window.startsAt-SEASON_LENGTH,view.window.startsAt-view.window.id*SEASON_LENGTH);
  if (!window || progress.season !== window.id) return null;
  const tiers = seasonTrack(window.theme,window.id);
  const next = tiers.find(t => eligibleSeasonClaim(progress,view.window,t.crowns));
  return { progress, window, tiers, next };
}

function rewardLabel(item: ReturnType<typeof seasonTrack>[number]['reward']) {
  const emotes=['Arcade Salute','Scrap Bonk','Alien Blinks','Lab Boil'];
  const towerSkins=['Arcade Crown Tower Skin','Copper Shift Tower Skin','Spore Night Tower Skin','Ionic Leak Tower Skin'];
  switch (item.kind) {
    case 'chest': return item.chest[0].toUpperCase() + item.chest.slice(1) + ' Chest';
    case 'emote': return emotes[item.edition] ?? names[item.theme] + ' Emote';
    case 'tower-skin': return towerSkins[item.edition] ?? names[item.theme] + ' Tower Skin';
    case 'gold': return item.count + ' Gold';
    case 'gems': return item.count + ' Gems';
    case 'cards': return item.count + ' Cards';
  }
}

/** Render-only panel. The API must return the actual updated server view after each claim. */
export class SeasonPanel {
  readonly root = el('div','box cc-aw-season');
  private view?: SeasonView;
  private busy = false;
  private mode: Mode = 'track';
  private message = '';
  constructor(private readonly api: Api, private readonly battle: () => void, private readonly close: () => void) {}

  async load() {
    if (this.busy) return;
    this.busy = true;
    this.message = 'Checking your season…';
    this.render();
    try { this.view = await this.api.read(); this.message = ''; }
    catch (error) { this.message = error instanceof Error ? error.message : 'Could not load the season. Try again.'; }
    this.busy = false;
    this.render();
    this.root.querySelector<HTMLButtonElement>('.cc-aw-season-header button')?.focus({preventScroll:true});
  }

  private async claim(season: number, milestone: number) {
    if (this.busy) return;
    this.busy = true;
    this.message = 'Checking your reward…';
    this.render();
    try { this.view = await this.api.claim(season,milestone); this.message = 'Reward added to your account.'; }
    catch (error) { this.message = error instanceof Error ? error.message : 'Could not confirm that reward. Try again.'; }
    this.busy = false;
    this.render();
  }

  private render() {
    const root = this.root;
    root.setAttribute('aria-busy',String(this.busy));
    const view = this.view, active = view ? seasonPanelState(view,this.mode) : null;
    const title = el('h2','','Season Pass');
    const header = el('header','cc-aw-season-header');
    header.append(title,button('Close','small aw-quiet',this.close));
    root.replaceChildren(header);
    if (active) {
      root.dataset.theme = active.window.theme;
      const hero = el('section','cc-aw-season-hero');
      hero.style.setProperty('--season-art',`url("${menuBackdropUrl(arena[active.window.theme])}")`);
      const season = el('h3');
      season.textContent = names[active.window.theme];
      const caption = el('p');
      caption.textContent = this.mode === 'track'
        ? 'Free track · Ends ' + deadline.format(active.window.endsAt) + ' UTC'
        : 'Unclaimed rewards from the previous season';
      hero.append(season,caption);
      const mark=el('img','cc-aw-season-mark');
      mark.src=seasonSigil[active.window.theme];
      mark.alt='';
      mark.decoding='async';
      hero.append(mark);
      root.append(hero);
      if (this.mode === 'catch-up' || (view && seasonPanelState(view,'catch-up')?.next)) {
        const tabs = el('div','cc-aw-season-tabs');
        tabs.setAttribute('role','group'); tabs.setAttribute('aria-label','Season reward period');
        for (const mode of ['track','catch-up'] as const) {
          const tab = button(mode === 'track' ? 'Current season' : 'Catch up','small aw-quiet',() => {
            if (this.busy) return;
            this.mode=mode; this.message=''; this.render();
            this.root.querySelector<HTMLButtonElement>('.cc-aw-season-tabs [aria-pressed=true]')?.focus({preventScroll:true});
          });
          tab.setAttribute('aria-pressed',String(this.mode===mode)); tab.disabled=this.busy;
          tabs.append(tab);
        }
        root.append(tabs);
      }
      const crown = el('p','cc-aw-season-total');
      crown.textContent = `${active.progress.crowns} / 90 crowns`;
      const bar = el('progress','cc-aw-season-meter');
      bar.max=90;bar.value=active.progress.crowns;bar.setAttribute('aria-label','Season crowns');
      const list=el('ol','cc-aw-season-rewards');
      list.tabIndex=0;list.setAttribute('aria-label','Season reward milestones');
      for (const tier of active.tiers) {
        const row=el('li');
        const earned = active.progress.crowns >= tier.crowns;
        const claimed = active.progress.claimed.includes(tier.crowns);
        row.dataset.state = claimed ? 'claimed' : earned ? 'ready' : 'locked';
        const t=el('strong'), meta=el('small');
        t.textContent=rewardLabel(tier.reward);
        meta.textContent = claimed ? 'Claimed' : `${tier.crowns} crowns${earned ? ' · Ready' : ''}`;
        const mark=el('span','cc-aw-season-token',kitIcon(rewardIcons[tier.reward.kind]));
        mark.setAttribute('aria-hidden','true'); mark.dataset.reward=tier.reward.kind;
        const text=el('span','cc-aw-season-reward-name');
        text.append(t,meta); row.append(mark,text);
        list.append(row);
      }
      const cue=el('p','cc-aw-season-cue');
      cue.textContent=this.mode==='track'?'Earn crowns in verified 1v1 and Battle vs Bot.':'Catch-up rewards come from the previous season.';
      root.append(crown,bar,cue,list);
    }
    const status=el('p','cc-aw-season-status');
    status.setAttribute('role','status');
    status.textContent=this.message || (this.mode==='catch-up' && active && !active.next ? 'No unclaimed rewards this season.' : '');
    const controls=el('div','cc-aw-season-controls');
    const claim = active?.next;
    const cta = claim && active ? button('Claim '+rewardLabel(claim.reward),'green aw-primary',() => void this.claim(active.progress.season,claim.crowns))
      : !view ? button('Refresh','green aw-primary',() => void this.load())
      : this.mode === 'catch-up' ? button('Back to current season','green aw-primary',() => { this.mode='track'; this.render(); })
      : button('Back to Battle','green aw-primary',this.battle);
    cta.disabled=this.busy;
    controls.append(cta);
    root.append(status,controls);
  }
}
