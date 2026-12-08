import { Bot, CARDS, MOD_BY_ID, RULES, STARTER_DECK, Simulation, TICK_RATE, type CardId } from '../../packages/chaos-core/src';
import { SUNNY_WIDE_GEOMETRY } from '../../packages/chaos-core/src/arenaSpec';
import { makeProjection } from './geometry.mjs';
if (!import.meta.env.DEV || !['127.0.0.1','localhost','[::1]'].includes(location.hostname)) throw new Error('Sunny Park lab is loopback developer-only');
const wide=new URLSearchParams(location.search).has('wide');
const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
const field=get('field'),pin=get('pin'),units=get('units'),hint=get('hint'),choices=get('choices'),reset=get('reset'),snap=get<HTMLButtonElement>('snap'),result=get('result');
const hand=get('hand'),next=get('next'),progress=document.querySelector('progress')!;
const TITAN='titan' as CardId,REX='reactorRex' as CardId;
const decks:[CardId[],CardId[]]=[[...STARTER_DECK.slice(0,7),TITAN],[...STARTER_DECK.slice(0,7),REX]];
const portrait=import.meta.glob<string>('../../apps/chaos-clash/public/cards/{scrapBot,alienSwarm,streetBrawler,laserDrone,turret,plasmaBomb,raptorRider,freezePulse,titan,reactorRex}.webp',{eager:true,query:'?url',import:'default'});
const art=Object.fromEntries(Object.entries(portrait).map(([path,url])=>[path.split('/').at(-1)!.replace('.webp',''),url]));
const symbols:Record<string,string>={scrapBot:'⚙',alienSwarm:'✦',laserDrone:'◈',streetBrawler:'◆',raptorRider:'R',titan:'T',reactorRex:'Rₓ',turret:'▣'};
let sim:Simulation,bot:Bot,projection:ReturnType<typeof makeProjection>,picked:CardId|null=null,buttons:HTMLButtonElement[]=[],markers=new Map<number,HTMLDivElement>();
let handKey='',nextKey:CardId|null=null,offerKey=-1,last=0,bank=0,cursor={x:14.5,y:18};
let drag:{id:number,x:number,y:number,moved:boolean,card:CardId}|null=null;
const place=(element:HTMLElement,x:number,y:number)=>{const p=projection.screen(x,y);element.style.left=`${p.x*100}%`;element.style.top=`${p.y*100}%`;};
function fromPointer(x:number,y:number){
  const r=field.getBoundingClientRect();
  const a=(x-r.left-field.clientLeft)/field.clientWidth,b=(y-r.top-field.clientTop)/field.clientHeight;
  const p=projection.world(a,b), {width,height}=sim.arena.spec;
  return p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height?p:null;
}
function preview(at:{x:number,y:number}|null) {
  if(!picked||!at){pin.hidden=true;return;}
  pin.hidden=false;pin.classList.toggle('bad',!sim.canPlay(0,picked,at.x,at.y).ok);
  place(pin,at.x,at.y);
}
function select(card:CardId) {
  picked=picked===card?null:card;
  hint.textContent=picked?`Place ${CARDS[picked].name}.`:'Tap or drag a card onto your side.';preview(null);
}
function drop(at:{x:number,y:number}|null){
  if(!picked||!at){preview(null);return;}
  const c=picked,r=sim.canPlay(0,c,at.x,at.y);
  if(!r.ok){hint.textContent=r.reason??'Invalid placement';preview(at);return;}
  sim.queue({tick:sim.tick,team:0,type:'play',card:c,...at});
  picked=null;preview(null);hint.textContent=`${CARDS[c].name} deployed.`;
}
function makeCard(card:CardId,small=false){
  const b=document.createElement(small?'span':'button');
  b.className=small?'card next':'card';b.dataset.id=card;b.setAttribute('aria-label',`${CARDS[card].name}, ${CARDS[card].cost} elixir`);
  if(art[card]){const image=document.createElement('img');image.alt='';image.src=art[card];b.append(image);}
  const cost=document.createElement('span');cost.className='cost';cost.textContent=String(CARDS[card].cost);b.append(cost,document.createTextNode(CARDS[card].name));
  if(b instanceof HTMLButtonElement){
    b.type='button';
    b.addEventListener('click',e=>{if(e.detail===0)select(card);});
    b.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      e.preventDefault();b.focus({preventScroll:true});b.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,card};
    });
    b.addEventListener('pointermove',e=>{
      if(drag?.id!==e.pointerId)return;
      if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7){drag.moved=true;picked=drag.card;}
      if(drag.moved)preview(fromPointer(e.clientX,e.clientY));
    });
    b.addEventListener('pointerup',e=>{
      if(drag?.id!==e.pointerId)return;
      const moved=drag.moved;drag=null;
      if(moved)drop(fromPointer(e.clientX,e.clientY));else select(card);
    });
    b.addEventListener('pointercancel',()=>{drag=null;picked=null;preview(null);});
  }
  return b;
}
field.addEventListener('pointermove',e=>preview(fromPointer(e.clientX,e.clientY)));
field.addEventListener('pointerleave',()=>preview(null));
field.addEventListener('pointerup',e=>{if(e.isPrimary)drop(fromPointer(e.clientX,e.clientY));});
field.addEventListener('keydown',e=>{
  const delta:Record<string,number[]>={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]},d=delta[e.key];
  if(d){e.preventDefault();cursor={x:Math.max(.4,Math.min(sim.arena.spec.width-.4,cursor.x+d[0])),y:Math.max(.4,Math.min(sim.arena.spec.height-.4,cursor.y+d[1]))};preview(cursor);}
  if(e.key==='Enter'||e.key===' '){e.preventDefault();drop(cursor);}
  if(e.key==='Escape'){picked=null;preview(null);}
});
document.addEventListener('keydown',e=>{const i=Number(e.key)-1,c=sim.players[0].hand[i];if(/^[1-4]$/.test(e.key)&&c){select(c);field.focus();}});
snap.addEventListener('click',()=>{if(sim.canUseAbility(0,TITAN).ok)sim.queue({tick:sim.tick,team:0,type:'ability',card:TITAN});});
reset.addEventListener('click',start);
function start(){
  sim=new Simulation({seed:20261208,decks},wide?SUNNY_WIDE_GEOMETRY.geometryId:undefined);
  const {spec}=sim.arena;
  projection=makeProjection(spec);bot=new Bot(1,'average',112);
  get('dimension').textContent=`${spec.width}×${spec.height} · local bot`;
  const rect=(el:HTMLElement,x0:number,x1:number,y0:number,y1:number)=>{
    const a=projection.screen(x0,y1),b=projection.screen(x1,y0);
    el.style.cssText=`left:${100*a.x}%;top:${100*a.y}%;width:${100*(b.x-a.x)}%;height:${100*(b.y-a.y)}%`;
  };
  rect(get('play-surface'),0,spec.width,0,spec.height);
  rect(get('river'),0,spec.width,spec.riverMin,spec.riverMax);
  for (const [i,x] of spec.bridges.entries()) rect(get('bridge-'+i),x-spec.bridgeHalfWidth,x+spec.bridgeHalfWidth,spec.riverMin,spec.riverMax);
  picked=null;drag=null;cursor={x:spec.mid,y:spec.riverMin-7};markers.clear();units.replaceChildren();handKey='';offerKey=-2;nextKey=null;last=bank=0;
  preview(null);hint.textContent='Tap or drag a card onto your side.';draw();
}
function draw(){
  const p=sim.players[0],energy=sim.energyOf(0),elapsed=Math.floor(sim.tick/TICK_RATE);
  const remaining=sim.overtime?elapsed-RULES.matchSeconds:Math.max(0,RULES.matchSeconds-elapsed);
  get('energy').textContent=String(Math.floor(energy));progress.value=energy;
  get('time').textContent=`${sim.overtime?'OT ':''}${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;
  get('blue').textContent=String(p.stars);get('red').textContent=String(sim.players[1].stars);
  result.hidden=!sim.result;
  if(sim.result)result.textContent=sim.result.winner===0?'Blue wins':sim.result.winner===1?'Red wins':'Draw';
  const h=p.hand.join(',');
  if(h!==handKey){handKey=h;buttons=p.hand.map(c=>makeCard(c) as HTMLButtonElement);hand.replaceChildren(...buttons);}
  if(nextKey!==p.queue[0]){nextKey=p.queue[0];next.querySelector('.next')?.remove();if(nextKey)next.append(makeCard(nextKey,true));}
  buttons.forEach((b,i)=>{const c=p.hand[i];b.classList.toggle('selected',picked===c);b.setAttribute('aria-pressed',String(picked===c));b.classList.toggle('unfunded',energy<CARDS[c].cost);});
  snap.hidden=!sim.entities.some(e=>e.alive&&e.owner===0&&e.card===TITAN);snap.disabled=!sim.canUseAbility(0,TITAN).ok;
  const offer=p.offer;
  if((offer?.id??-1)!==offerKey){
    offerKey=offer?.id??-1;choices.replaceChildren();
    offer?.options.forEach((id,i)=>{
      const b=document.createElement('button');b.type='button';b.textContent=MOD_BY_ID[id]?.name??'Upgrade';
      b.addEventListener('click',()=>sim.queue({tick:sim.tick,team:0,type:'pickMod',offerId:offer.id,choice:i as 0|1|2}));choices.append(b);
    });
  }
  hint.hidden=reset.hidden=!!offer;choices.hidden=!offer;
  const live=new Set<number>();
  for(const e of sim.entities){
    if(!e.alive)continue;
    live.add(e.id);let m=markers.get(e.id);
    if(!m){
      m=document.createElement('div');
      m.className=['token',e.kind,e.towerType??'',e.team?'enemy':'',e.card===TITAN||e.card===REX?'god':''].join(' ');
      const bar=document.createElement('i'), fill=document.createElement('b');
      bar.className='health';bar.append(fill);
      m.append(document.createTextNode(e.kind==='tower'?(e.towerType==='main'?'♜':'♟'):(symbols[e.card!]??'•')),bar);
      units.append(m);markers.set(e.id,m);
    }
    place(m,e.x,e.y);(m.querySelector('.health b') as HTMLElement).style.width=`${100*Math.max(0,Math.min(1,e.hp/e.maxHp))}%`;
  }
  for(const [id,m] of markers)if(!live.has(id)){m.remove();markers.delete(id);}
}
function frame(t:number){
  if(!last)last=t;bank+=Math.min(100,t-last);last=t;
  while(bank>=1000/TICK_RATE&&!sim.result){
    for(const c of bot.think(sim))sim.queue(c);sim.step();bank-=1000/TICK_RATE;
  }
  if(sim.result)bank=0;draw();requestAnimationFrame(frame);
}
start();requestAnimationFrame(frame);
if(import.meta.env.DEV && new URLSearchParams(location.search).has('test')) Object.assign(window,{
  __sunnyLab:{ screen:(x:number,y:number)=>projection.screen(x,y),state:()=>({geometry:sim.arena.spec,tick:sim.tick,hand:[...sim.players[0].hand],energy:sim.energyOf(0),log:[...sim.log],towers:sim.entities.filter(e=>e.kind==='tower').length}) },
});
