import { CARDS, EVENT_DEFINITIONS, EVENT_IDS, EVENT_LEVEL, eventRotation, isChaosEventRules, normalizeRoomCode, type ChaosEventId, type ChaosEventRules } from '@games/chaos-core';
import type { ServerMsg } from '@games/chaos-online';
import { relayUrl } from '../online/connection';
import { ASTRA_CARDS } from './astraArt';
import { button, el, esc } from './dom';
import { kitIcon } from './kit';
import neonCity from './kit/events/arena-world-neon.webp?url';
import allUnstoppable from './kit/events/allUnstoppable.svg?url';
import draftChaos from './kit/events/draftChaos.svg?url';
import mirrorMatch from './kit/events/mirrorMatch.svg?url';
import suddenDeath from './kit/events/suddenDeath.svg?url';
import tripleElixir from './kit/events/tripleElixir.svg?url';
import './chaosEvents.css';

const BANNERS:Record<ChaosEventId,string>={allUnstoppable,draftChaos,mirrorMatch,suddenDeath,tripleElixir};
const ART_COLOR:Record<ChaosEventId,string>={allUnstoppable:'#ffbe79',draftChaos:'#85d8ff',mirrorMatch:'#a5f3df',suddenDeath:'#ffa086',tripleElixir:'#e7b2ff'};
type Rotation=ReturnType<typeof eventRotation>;
type DraftPrompt=Extract<ServerMsg,{type:'eventDraft'}>;
export interface EventsActions { create(rules:ChaosEventRules,bot:boolean):void; join(code:string):void; tournaments?(from: HTMLElement):void; seasonPass?(from: HTMLElement):void; }
const time = (ms:number) => {
  const seconds=Math.max(0,Math.ceil(ms/1000));
  const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=seconds%60;
  return h ? `${h}h ${String(m).padStart(2,'0')}m` : `${m}:${String(s).padStart(2,'0')}`;
};

export class ChaosEventsPanel {
  private current: Rotation | null = null;
  private readAt=0;
  private controller: AbortController | null = null;
  private online=false;
  private loading=false;
  private seasonPassOpen=false;
  constructor(private readonly page: HTMLElement,private readonly cb: EventsActions,private readonly openJournal?: (streak:boolean)=>void) { this.render(); }
  refresh() {
    const url=relayUrl();
    this.controller?.abort();
    if(!url){this.online=false;this.seasonPassOpen=false;this.loading=false;this.render();return;}
    const request=new AbortController();
    this.controller=request;
    this.loading=true;
    if(!this.online)this.render();
    void fetch(`${url.replace(/^ws/,'http')}/events`,{signal:request.signal}).then(async r=>{
      if(!r.ok)throw new Error('Event relay unavailable');
      const v=await r.json() as Partial<Rotation> & { features?: {seasonPass?:boolean} };
      if(!isChaosEventRules(v.rules)||!Number.isFinite(v.serverNow)||!Number.isFinite(v.endsAt)||!EVENT_IDS.includes(v.next!))throw new Error('Invalid rotation');
      if(request.signal.aborted)return;
      this.current=v as Rotation;this.seasonPassOpen=v.features?.seasonPass===true;this.readAt=performance.now();this.online=true;this.loading=false;this.render();
    }).catch(()=>{if(!request.signal.aborted){this.online=false;this.seasonPassOpen=false;this.loading=false;this.render();}});
  }
  tick() {
    if(!this.current || !this.online)return;
    const remaining=this.current.endsAt-this.current.serverNow-(performance.now()-this.readAt);
    const timer=this.page.querySelector<HTMLElement>('[data-event-countdown]');
    if(timer)timer.textContent=time(remaining);
    if(remaining<=0){this.online=false;this.render();this.refresh();}
  }
  private render() {
    const current=this.current??eventRotation(Date.now()), rules=current.rules, info=EVENT_DEFINITIONS[rules.id];
    const page=this.page;
    page.classList.add('aw-events');
    page.innerHTML=`<header class="aw-page-title"><span>THE CHAOS CALENDAR</span><h2>Events</h2><p>Featured modes, daily and weekly quests.</p></header>
    <section class="cc-ce aw-event-body" style="--event-tone:${ART_COLOR[rules.id]}">
      <article class="aw-event-hero">
        <img class="aw-event-art" src="${rules.id==='tripleElixir'?neonCity:BANNERS[rules.id]}" alt="">
        <div class="aw-event-copy">
          <div class="cc-ce-title"><span class="cc-ce-status" role="status">${this.loading?'CHECKING ROTATION':this.online?'LIVE NOW':'ROTATION PREVIEW'}</span>
          <span class="cc-ce-time">${this.online?'ENDS IN':'RELAY REQUIRED'} <b data-event-countdown></b></span></div>
          <h2>${info.name}</h2><p class="cc-ce-desc">${info.line}</p>
          <div class="cc-ce-actions"></div>
        </div>
      </article>
      <div class="aw-event-journal"></div>
      <div class="cc-ce-facts"><span>Level ${EVENT_LEVEL} for all</span><span>No trophy changes</span></div>
      <form class="cc-ce-join"><label for="cc-event-room">Join a friend’s event</label><div><input id="cc-event-room" placeholder="ABC-DEF" maxlength="7" autocomplete="off" autocapitalize="characters" aria-label="Event room code"><button type="submit" disabled>Join</button></div></form>
      <aside class="cc-ce-next"><span>UP NEXT</span><b>${EVENT_DEFINITIONS[current.next].name}</b><p>Rotation changes at midnight UTC. Play for fun: no rewards or trophy changes.</p></aside>
    </section>`;
    const actions=page.querySelector('.cc-ce-actions')!;
    const bot=button('Play event','green aw-primary',()=>this.cb.create(rules,true));
    bot.setAttribute('aria-label','Play event vs Bot');
    const friend=button('Host online','small aw-quiet',()=>this.cb.create(rules,false));
    bot.disabled=!this.online;friend.disabled=!this.online;actions.append(bot,friend);
    const links=page.querySelector('.aw-event-journal')!;
    if(this.openJournal) for(const [title,sub,icon,streak] of [
      ['Quests','Daily and weekly progress','quests',false],['Login streak','Seven-day calendar','trophy',true],
    ] as const){
      const link=el('button','aw-event-link',`<span class="aw-event-link-ico" aria-hidden="true">${kitIcon(icon)}</span><span><strong>${title}</strong><small>${sub}</small></span><span aria-hidden="true">${kitIcon('chevron')}</span>`);
      link.type='button'; link.onclick=()=>this.openJournal?.(streak);
      links.append(link);
    }
    if (this.cb.tournaments) {
      const link=el('button','aw-event-link',`<span class="aw-event-link-ico" aria-hidden="true">${kitIcon('trophy')}</span><span><strong>Tournaments</strong><small>Free challenge runs and weekly Chaos</small></span><span aria-hidden="true">${kitIcon('chevron')}</span>`);
      link.type='button';
      link.onclick=()=>this.cb.tournaments?.(link);
      links.prepend(link);
    }
    if (this.seasonPassOpen && this.cb.seasonPass) {
      const link=el('button','aw-event-link',`<span class="aw-event-link-ico" aria-hidden="true">${kitIcon('trophy')}</span><span><strong>Season Pass</strong><small>Earn crowns on the free track</small></span><span aria-hidden="true">${kitIcon('chevron')}</span>`);
      link.type='button';link.onclick=()=>this.cb.seasonPass?.(link);links.prepend(link);
    }
    const form=page.querySelector<HTMLFormElement>('form')!, input=form.querySelector('input')!, submit=form.querySelector('button')!;
    input.disabled=!this.online;
    input.oninput=()=>{submit.disabled=!this.online||!normalizeRoomCode(input.value);};
    form.onsubmit=e=>{e.preventDefault();const code=normalizeRoomCode(input.value);if(code&&this.online)this.cb.join(code);};
    this.tick();
  }
}

export function drawDraft(root:HTMLElement,prompt:DraftPrompt,choose:(c:0|1)=>void){
  root.classList.add('cc-ce-draft');
  root.innerHTML=`<div class="cc-ce-draft-title"><span>ROUND ${prompt.round+1} / ${prompt.total}</span><b data-draft-time></b></div>
    <h2>Pick one</h2><p>The other card goes to your opponent. You’ll also get the card they pass.</p>
    <div class="cc-ce-draft-cards"></div><p class="cc-ce-draft-state" aria-live="polite">${prompt.picked?'Choice locked. Waiting for the other side…':'Pick before the timer runs out.'}</p>
    <div class="cc-ce-draft-deck" aria-label="Drafted cards">${prompt.deck.map(id=>`<img src="${ASTRA_CARDS[id]}" alt="${esc(CARDS[id].name)}">`).join('')}</div>`;
  const row=root.querySelector('.cc-ce-draft-cards')!;
  prompt.pair.forEach((id,i)=>{
    const c=CARDS[id], b=el('button','cc-ce-pick',`<img src="${ASTRA_CARDS[id]}" alt=""><strong>${esc(c.name)}</strong><small>${c.cost} elixir</small>`);
    b.type='button';b.disabled=prompt.picked;
    b.onclick=()=>{for(const but of row.querySelectorAll('button'))but.disabled=true;choose(i as 0|1);};
    row.append(b);
  });
}
export function setDraftClock(root:HTMLElement,deadline:number){
  const timer=root.querySelector<HTMLElement>('[data-draft-time]');
  if(timer)timer.textContent=time(deadline-performance.now());
}
