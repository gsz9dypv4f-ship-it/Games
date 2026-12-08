import * as T from 'three';
import { Bot, CARDS, Simulation, STARTER_DECK, TICK_RATE, type CardId } from '../../packages/chaos-core/src';
import { SUNNY_WIDE_GEOMETRY } from '../../packages/chaos-core/src/arenaSpec';
import { arenaProjection, fitArenaCamera, makeArenaScene, makeEntityMarker, unprojectToBoard } from './scene.mjs';

if(!import.meta.env.DEV||!['127.0.0.1','localhost','[::1]'].includes(location.hostname)) throw new Error('Developer loopback only');
const params=new URLSearchParams(location.search);
const sim=new Simulation({seed:20261208,decks:[STARTER_DECK,STARTER_DECK]},params.has('wide')?SUNNY_WIDE_GEOMETRY.geometryId:undefined);
const bot=new Bot(1,'average',112), spec=sim.arena.spec, map=arenaProjection(spec), scene=makeArenaScene(spec);
const get=(id:string)=>document.getElementById(id)!;
const field=get('battle'),tray=get('hand'),status=get('status');
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});field.append(renderer.domElement);
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
let camera:T.PerspectiveCamera;
function resize(){
 const w=field.clientWidth,h=field.clientHeight;if(w<=0||h<=0)return;
 renderer.setSize(w,h,false);camera=fitArenaCamera(spec,w/h);
}
resize();new ResizeObserver(resize).observe(field);
get('dimensions').textContent=spec.width+'×'+spec.height;
status.textContent='Select a card, then choose a tile.';

let selected:CardId|null=null, handKey='', now=0, elapsed=0;
let drag:{id:number; x:number; y:number; card:CardId}|null=null;
function deploy(px:number,py:number){
 if(!selected||!camera)return;
 const r=renderer.domElement.getBoundingClientRect();
 if(px<r.left||px>r.right||py<r.top||py>r.bottom)return;
 const p=unprojectToBoard(spec,camera,(px-r.left)/r.width,(py-r.top)/r.height);
 if(!p||!map.contains(p)){status.textContent='Outside arena';return;}
 const decision=sim.canPlay(0,selected,p.x,p.y);
 if(!decision.ok){status.textContent=decision.reason??'Not deployable';return;}
 sim.queue({type:'play',tick:sim.tick,team:0,card:selected,x:p.x,y:p.y});
 status.textContent=CARDS[selected].name+' deployed';selected=null;
}
field.addEventListener('pointerup',e=>{if(e.isPrimary)deploy(e.clientX,e.clientY);});
const pieces=new Map<number,T.Group>();
function draw(){
 const ids=new Set<number>();
 for(const e of sim.entities)if(e.alive){
   ids.add(e.id);let g=pieces.get(e.id);
   if(!g){g=makeEntityMarker(e,spec);scene.add(g);pieces.set(e.id,g);}
   g.position.copy(map.toWorld(e.x,e.y));
 }
 for(const [id,g] of pieces)if(!ids.has(id)){
   scene.remove(g);g.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose();});pieces.delete(id);
 }
 const hand=sim.players[0].hand;
 if(handKey!==hand.join(',')){
   handKey=hand.join(',');tray.replaceChildren(...hand.map(card=>{
     const b=document.createElement('button');b.dataset.card=card;b.textContent=CARDS[card].name+' · '+CARDS[card].cost;
     b.addEventListener('click',e=>{if(e.detail===0)selected=card;});
     b.addEventListener('pointerdown',e=>{
       if(!e.isPrimary||e.button!==0)return;
       b.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,card};
     });
     b.addEventListener('pointercancel',()=>{drag=null;});
     b.addEventListener('pointerup',e=>{
       if(drag?.id!==e.pointerId)return;
       const d=drag;drag=null;
       if(Math.hypot(d.x-e.clientX,d.y-e.clientY)>7){selected=d.card;deploy(e.clientX,e.clientY);}
       else {selected=selected===d.card?null:d.card;status.textContent=selected?'Place '+CARDS[selected].name:'Select a card, then choose a tile.';}
     });return b;
   }));
 }
 for(const b of tray.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.card===selected));
 get('elixir').textContent='Elixir '+sim.energyOf(0).toFixed(1)+' · Next '+CARDS[sim.players[0].queue[0]].name;
 get('clock').textContent=sim.result?(sim.result.winner===0?'Blue wins':'Red wins'):Math.ceil(sim.timeLeftTicks/TICK_RATE)+'s';
 if(camera)renderer.render(scene,camera);
}
function frame(t:number) {
 if(!now)now=t;elapsed+=Math.min(100,t-now);now=t;
 while(elapsed>=1000/TICK_RATE&&!sim.result){
   for(const c of bot.think(sim))sim.queue(c);sim.step();elapsed-=1000/TICK_RATE;
 }
 if(sim.result)elapsed=0;draw();requestAnimationFrame(frame);
}
if(params.has('test'))Object.assign(window,{__sunny3d:{
 state:()=>({width:spec.width,height:spec.height,tick:sim.tick,hand:sim.players[0].hand,log:sim.log,towers:[...pieces.values()].filter(x=>x.name.startsWith('tower-')).length}),
 screen:(x:number,y:number)=>{const p=map.toWorld(x,y).project(camera);return {x:(p.x+1)/2,y:(1-p.y)/2};},
}});
requestAnimationFrame(frame);
