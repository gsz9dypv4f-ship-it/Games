import { ARENA, CARDS, TICK_RATE, type Simulation, type Team } from '@games/chaos-core';
import { makeReplayRunner, readHistory, type HistoryEntry } from '../matchHistory';
import { button, el } from './dom';
import type { Menus } from './menus';
import './historyScreen.css';

export function openHistory(m: Menus, profile: ()=>void) {
  const box=el('div','box cc-history'); box.append(el('h2','','Recent battles'),el('p','history-caption','Only on this device. A verified mark comes from the match server.'));
  const rows=readHistory(m.p.account?.id);
  if (!rows.length) box.append(el('p','history-caption','No completed battles recorded yet.'));
  for(const e of rows) {
    const row=el('article','history-row');
    const summary=el('div');
    const opponent=el('b'); opponent.textContent=e.opponent;
    const details=el('small'); details.textContent=(e.source==='local'?'Local replay':e.verified?'Server verified':'Online · not verified')+' · '+new Date(e.when).toLocaleDateString('en-GB');
    summary.append(opponent,details);
    const result=el('strong','history-result '+e.result, e.result==='win'?'Win':e.result==='loss'?'Loss':'Draw');
    row.append(result,summary);
    if(e.replay) row.append(button('Watch replay','small blue',()=>openReplay(m,e,()=>openHistory(m,profile))));
    else row.append(el('small','history-unavailable','Replay unavailable'));
    box.append(row);
  }
  box.append(button('Back to profile','sun',profile));m.openSheet(box,'Match history');
}

function openReplay(m: Menus,e:HistoryEntry,back:()=>void) {
  const box=el('div','box cc-history');box.append(el('h2','','Watch replay'));
  let runner:ReturnType<typeof makeReplayRunner>;
  try { runner=makeReplayRunner(e.replay!); }
  catch(err){box.append(el('p','history-caption','This replay cannot be opened on this game version.'),button('Back','sun',back));m.openSheet(box,'Watch replay');return;}
  const canvas=document.createElement('canvas');canvas.className='history-map';canvas.width=540;canvas.height=660;canvas.setAttribute('aria-label','Replay battlefield, with team-coloured units and towers');
  const controls=el('div','history-controls'), status=el('p','history-caption');
  const speed=document.createElement('select');speed.setAttribute('aria-label','Playback speed');
  for(const n of [.5,1,2,4]) {const o=document.createElement('option');o.value=String(n);o.textContent=n+'×';speed.append(o);} speed.value='1';
  let playing=true, done=false, last=0, carry=0;
  const pause=button('Pause','small blue',()=>{if(done)return;playing=!playing;pause.textContent=playing?'Pause':'Play';});
  controls.append(pause,speed,button('Back','small sun',back));box.append(canvas,controls,status);m.openSheet(box,'Watch replay');
  const paint=(ts:number)=>{
    if(!canvas.isConnected)return;
    const dt=last?Math.min((ts-last)/1000,.15):0;last=ts;
    if(playing&&!done) {
      carry+=dt*TICK_RATE*Number(speed.value);
      const ticks=Math.floor(carry);carry-=ticks;
      if(ticks>0) try {
        const verdict=runner.run(ticks);
        if(verdict){done=true;pause.disabled=true;status.textContent=verdict.ok?'Replay ended.':'Replay stopped: state differs from recording.';}
      }catch{done=true;pause.disabled=true;status.textContent='Replay could not continue.';}
    }
    if(!done) status.textContent='Tactical replay · '+Math.floor(runner.sim.tick/TICK_RATE)+' s';
    draw(canvas,runner.sim,e.team);
    if(!done) requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
}

function draw(canvas: HTMLCanvasElement,sim:Simulation,team:Team){
 const c=canvas.getContext('2d');if(!c)return;
 const w=canvas.width,h=canvas.height,x=(n:number)=>n/ARENA.width*w,y=(n:number)=>(team===0?1-n/ARENA.height:n/ARENA.height)*h;
 c.fillStyle='#31595c';c.fillRect(0,0,w,h);
 for(let j=0;j<10;j++) {c.fillStyle=j%2?'#48785b':'#528764';c.fillRect(11,10+j*(h-20)/10,w-22,(h-20)/10);}
 const riverTop=Math.min(y(ARENA.riverMin),y(ARENA.riverMax)),riverSize=Math.abs(y(ARENA.riverMax)-y(ARENA.riverMin));
 c.fillStyle='#367f9f';c.fillRect(11,riverTop,w-22,riverSize);
 c.strokeStyle='#61b5cb';c.lineWidth=1.5;
 for(let i=1;i<8;i++){const sx=i*w/8;c.beginPath();c.moveTo(sx-16,riverTop+riverSize*.35);c.quadraticCurveTo(sx,riverTop+riverSize*.6,sx+16,riverTop+riverSize*.37);c.stroke();}
 for(const bridge of ARENA.bridges){const xx=x(bridge), span=x(ARENA.bridgeHalfWidth);
  c.fillStyle='#d6ab69';c.fillRect(xx-span,riverTop-3,2*span,riverSize+6);
  c.strokeStyle='#8a593e';c.strokeRect(xx-span,riverTop-3,2*span,riverSize+6);
  for(let i=1;i<4;i++){c.beginPath();c.moveTo(xx-span,riverTop+riverSize*i/4);c.lineTo(xx+span,riverTop+riverSize*i/4);c.stroke();}
 }
 for(const z of sim.entities) {
  if(!z.alive) continue;
  const xx=x(z.x),yy=y(z.y),r=z.kind==='tower'?23:Math.max(7,z.radius*w/ARENA.width);
  c.fillStyle=z.team===team?'#58b8fd':'#ff7b91';c.strokeStyle='#15294e';c.lineWidth=3;
  c.beginPath(); if(z.kind==='tower'||z.kind==='building')c.roundRect(xx-r,yy-r,r*2,r*2,6);else c.arc(xx,yy,r,0,Math.PI*2);
  c.fill();c.stroke();
  if(z.kind==='tower'){c.fillStyle=z.team===team?'#c7e8ff':'#ffc3cc';c.fillRect(xx-r+5,yy-r+5,2*r-10,5);c.fillStyle='#263960';c.fillRect(xx-r*.34,yy+1,r*.68,r*.58);}
  c.fillStyle='#111e35';c.fillRect(xx-r,yy-r-6,r*2,4);c.fillStyle='#c7ff97';c.fillRect(xx-r,yy-r-6,r*2*Math.max(0,z.hp)/z.maxHp,4);
  if(z.card && r>=9){c.font='bold 11px system-ui';c.fillStyle='#142346';c.textAlign='center';c.fillText(CARDS[z.card].name.split(/\s+/).map(x=>x[0]).slice(0,2).join(''),xx,yy+4);}
 }
}
