import { CARDS, EVOLUTIONS, EVOLUTION_IDS, SHARDS_TO_UNLOCK, isEvolutionId, type EvolutionId, type OwnedEvolution, type Profile } from '@games/chaos-core';
import { api, isError } from '../online/account';
import { progressSync } from '../online/progressSync';
import { cardArt } from './art';
import { evolutionMark } from './evolutionMark';
import { button, el } from './dom';
import './evolutionPanel.css';

type Wallet = OwnedEvolution & {shards:number};
type Action = 'read' | 'unlock' | 'equip';

export class EvolutionPanel {
  readonly root=el('div','box cc-aw-evolutions');
  private readonly balance=el('p','cc-evo-wallet');
  private readonly status=el('p','cc-evo-status');
  private readonly list=el('ul','cc-evo-roster');
  private wallet?: Wallet;
  private loading=false;

  constructor(private readonly profile: Profile, close:()=>void) {
    const head=el('header','cc-evo-head');
    head.append(el('h2','','Evolutions'),button('Close','small aw-quiet',close));
    this.status.setAttribute('role','status');
    this.root.append(head,this.balance,el('p','cc-evo-note','Equip one unlocked evolution. It activates when you cycle that card in an eligible battle.'),this.status,this.list);
  }

  async load() { await this.send('read'); }

  private async send(action: Action, card?: EvolutionId | null) {
    if(this.loading)return;
    this.loading=true; this.root.setAttribute('aria-busy','true'); this.status.textContent=action==='read'?'Checking your shards…':'Saving…';
    for(const control of this.list.querySelectorAll<HTMLButtonElement>('button'))control.disabled=true;
    let reply=await api<{wallet:Wallet}>(this.profile,'evolutions',{action,card});
    if(action==='read'&&isError(reply)&&reply.error==='sync_first'){
      await progressSync.sync();
      reply=await api<{wallet:Wallet}>(this.profile,'evolutions',{action});
    }
    this.loading=false; this.root.setAttribute('aria-busy','false');
    if(!this.root.isConnected||this.root.closest('[hidden]'))return;
    if(isError(reply))this.status.textContent=reply.message;
    else if(!reply.wallet || !Number.isSafeInteger(reply.wallet.shards) || reply.wallet.shards<0 ||
      !Array.isArray(reply.wallet.unlocked) || !reply.wallet.unlocked.every(isEvolutionId))this.status.textContent='Could not read your wallet.';
    else{
      this.wallet=reply.wallet;
      this.status.textContent=action==='unlock'?'Evolution unlocked. You can now equip it.':action==='equip'?'Evolution selection saved.':'';
    }
    this.render();
    if(card)this.list.querySelector<HTMLElement>(`[data-evolution="${card}"] button:not([disabled])`)?.focus({preventScroll:true});
  }

  private render() {
    const wallet=this.wallet;
    this.list.replaceChildren();
    this.balance.textContent=wallet?`${wallet.shards} evolution shards · ${SHARDS_TO_UNLOCK} to unlock`:'Evolution shards';
    if(!wallet){
      const retry=el('li','cc-evo-retry');
      retry.append(button('Try again','small aw-quiet',()=>void this.load()));this.list.append(retry);return;
    }
    for(const id of EVOLUTION_IDS) {
      const definition=EVOLUTIONS[id], name=CARDS[id].name, owned=Object.hasOwn(this.profile.cards,id);
      const ready=owned&&wallet.unlocked.includes(id), equipped=ready&&wallet.equipped===id;
      const row=el('li','cc-evo-row');row.dataset.evolution=id;row.style.setProperty('--evo-colour',definition.colour);
      const art=el('div','cc-evo-portrait');const src=cardArt(id);
      if(src){const img=el('img');img.src=src;img.alt='';img.loading='lazy';art.append(img);}
      art.append(evolutionMark(id));
      const label=el('div','cc-evo-description');
      label.append(el('h3','',name),el('small','',`${definition.name} · Every ${definition.copies===2?'3rd':'2nd'} play`),el('p','',definition.effect));
      const text=!owned?'Own base card':equipped?'Unequip':ready?'Equip':`Unlock · ${SHARDS_TO_UNLOCK} shards`;
      const control=button(text,equipped?'small aw-quiet':'small cc-evo-action',()=>void this.send(ready?'equip':'unlock',equipped?null:id));
      control.disabled=!owned||(!ready&&wallet.shards<SHARDS_TO_UNLOCK);
      control.setAttribute('aria-label',`${text}: ${name}`);
      if(ready)control.setAttribute('aria-pressed',String(equipped));
      row.append(art,label,control); this.list.append(row);
    }
  }
}
