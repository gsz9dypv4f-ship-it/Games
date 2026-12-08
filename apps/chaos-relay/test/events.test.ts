import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Bot, eventRotation, newProfile, progressOf, type CardId, type ChaosEventRules } from '@games/chaos-core';
import { LockstepClient, PROTOCOL_VERSION, type ClientMsg, type Hello, type MoveRequest, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';

const DECK:CardId[]=['octoOverlord','mechTitan','rocketKid','meteorStrike','ratPack','teslaCoil','freezePulse','hacker'];
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const hex=(n:number)=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,'0')).join('');
let relay:LocalRelay;
// Both real accounts represent existing collectors. Match the established
// owned-deck fixture's legacy cutoff; the production policy and the
// separate fresh-account anti-cheat regressions stay unchanged.
beforeAll(async()=>{ relay=await startLocalRelay(8876,{COUNTDOWN_MS:100,REPLAY_WAIT_MS:10_000,CREATES_PER_DEVICE:1000,CREATES_PER_IP:1000,MIGRATE_BEFORE:9e15}); },120_000);
afterAll(()=>relay?.stop());

type Account={id:string;key:string};
const sync=async(account:Account,migrate=false)=>{
  const p=newProfile(82);p.tutorial='done';p.coins=100;p.gems=3;
  for (const card of DECK) p.cards[card] ??= { level: 1, count: 0 };
  const r=await fetch(relay.url+'/api/sync',{method:'POST',body:JSON.stringify({cv:PROTOCOL_VERSION,...account,ops:[],...(migrate?{migrate:progressOf(p)}:{})})});
  expect(r.ok).toBe(true);
  const canonical=await r.json() as {progress:ReturnType<typeof progressOf>};
  if(migrate) for(const card of DECK) expect(canonical.progress.cards[card]?.level).toBe(1);
  return canonical;
};
class Player {
  ws!:WebSocket;
  inbox:ServerMsg[]=[];
  lock?:LockstepClient;
  timer?:ReturnType<typeof setInterval>;
  bot?:Bot;
  last=0;
  sent=false;
  id=hex(8);
  constructor(readonly account?:Account){ }
  async open(path:string,params:Partial<Hello>={}){
    this.ws=new WebSocket(relay.url.replace('http','ws')+path+(path.includes('?')?'&':'?')+'device='+this.id);
    this.ws.onmessage=(e)=>{
      const m=JSON.parse(String(e.data)) as ServerMsg;this.inbox.push(m);
      if(m.type==='eventDraft'&&!m.picked)this.send({type:'draftPick',round:m.round,choice:0});
      if(m.type==='start'){this.lock=new LockstepClient(m.match,m.options,m.you,x=>this.send(x));this.bot=new Bot(m.you,'strong',41+m.you);}
      if(m.type==='frame')this.lock?.onFrame(m);
    };
    await new Promise<void>((res,rej)=>{this.ws.onopen=()=>res();this.ws.onerror=rej;});
    this.send({type:'hello',mode:'create',v:PROTOCOL_VERSION,code:'',deck:DECK,levels:{},towerLevel:1,name:'Event Tester',account:this.account,...params});
  }
  send(m:ClientMsg){if(this.ws.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify(m));}
  play(attack=true){
    this.timer=setInterval(()=>{
      const c=this.lock;if(!c)return;
      if(c.sim.result){if(!this.sent){this.sent=true;this.send({type:'replay',match:c.match,data:c.replayText()});}return;}
      for(const cmd of attack ? this.bot!.think(c.sim) : []){
        if(Date.now()-this.last<240)continue;
        this.last=Date.now();
        const {tick:_tick,team:_team,...move}=cmd;
        c.issue(move as MoveRequest);
      }
      c.delay=12;for(let i=0;i<12&&c.canStep();i++)c.step();c.flush();
    },20);
  }
  async until<T extends ServerMsg['type']>(type:T,ms=20_000){
    const end=Date.now()+ms;
    while(Date.now()<end){
      const m=this.inbox.find((v):v is Extract<ServerMsg,{type:T}> => v.type===type);
      if(m)return m;
      if(this.inbox.find(x=>x.type==='void'||x.type==='error')&&type!=='error')break;
      await sleep(20);
    }
    throw new Error(`${type} not received; tick ${this.lock?.sim.tick}; ${JSON.stringify(this.inbox.slice(-3))}`);
  }
  close(){clearInterval(this.timer);this.ws?.close();}
}
const current=async()=>await (await fetch(relay.url+'/events')).json() as ReturnType<typeof eventRotation>;
const startPath=(rules:ChaosEventRules,opponent:'bot'|'friend')=>`/ws/create?event=${rules.id}&rotation=${rules.rotation}&opponent=${opponent}`;
describe('Chaos Events on the real Worker',()=>{
  it('serves one UTC active rotation and rejects a forged or stale room request',async()=>{
    const c=await current();
    expect(c.rules).toEqual(eventRotation(c.serverNow).rules);
    expect(c.endsAt).toBeGreaterThan(c.serverNow);
    const a=new Player();
    try{await a.open(startPath({...c.rules,rotation:c.rules.rotation-1},'bot'));expect((await a.until('error')).code).toBe('expired');}finally{a.close();}
  });
  it('confirms an event bot result without mutating server progress, including after rejoining',async()=>{
    const acc={id:hex(16),key:hex(32)}, before=await sync(acc,true), phone=new Player(acc);
    try{
      const c=await current();await phone.open(startPath(c.rules,'bot'));
      const start=await phone.until('start');expect(start.options.event).toEqual(c.rules);expect(start.bots).toEqual([false,true]);phone.play();
      const result=await phone.until('result',90_000);
      expect(result.verified).toBe(true);expect(result.replays).toEqual(['ok','missing']);
      expect(phone.inbox.some(m=>m.type==='trophies')).toBe(false);
      const after=await sync(acc);
      expect(after.progress).toEqual(before.progress);
      phone.send({type:'replay',match:start.match,data:phone.lock!.replayText()});
      const saved=await phone.until('room'), resumed=new Player(acc);
      try{
        await resumed.open('/ws/rejoin/'+saved.code,{mode:'rejoin',code:saved.code,token:saved.token});
        expect(await resumed.until('result')).toEqual(result);
        expect(resumed.inbox.some(m=>m.type==='trophies')).toBe(false);
        expect((await sync(acc)).progress).toEqual(before.progress);
      }finally{resumed.close();}
      console.log(JSON.stringify({mode:c.rules.id,result:result.result,verified:true,progressChanged:false,tick:phone.lock!.sim.tick}));
    }finally{phone.close();}
  },110_000);
  it('hosts a true friend event; both replays agree without either account’s progress changing',async()=>{
    const a0={id:hex(16),key:hex(32)},b0={id:hex(16),key:hex(32)};
    const before=await Promise.all([sync(a0,true),sync(b0,true)]);
    const a=new Player(a0),b=new Player(b0);
    try{
      const c=await current();await a.open(startPath(c.rules,'friend'));
      const room=await a.until('room');expect(room.event).toEqual({rules:c.rules,bot:false});
      await b.open('/ws/join/'+room.code,{mode:'join',code:room.code});
      const [sa,sb]=await Promise.all([a.until('start'),b.until('start')]);
      expect(sa.options).toEqual(sb.options);
      // Keep the second real peer connected and replaying, but avoid a random
      // evenly matched stall when this test only needs a completed result.
      a.play();b.play(false);
      const [resultA,resultB]=await Promise.all([a.until('result',90_000),b.until('result',90_000)]);
      expect(resultA.result).toEqual(resultB.result);
      expect(resultA.result.reason).not.toBe('opponent left');
      expect([a.ws.readyState, b.ws.readyState]).toEqual([WebSocket.OPEN, WebSocket.OPEN]);
      expect(resultA.verified).toBe(true);expect(resultA.replays).toEqual(['ok','ok']);
      expect(a.lock!.sim.hash()).toBe(b.lock!.sim.hash());
      expect([...a.inbox, ...b.inbox].some(m=>m.type==='trophies')).toBe(false);
      const after=await Promise.all([sync(a0),sync(b0)]);
      expect(after.map(x=>x.progress)).toEqual(before.map(x=>x.progress));
      console.log(JSON.stringify({mode:c.rules.id,result:resultA.result,verified:true,replays:resultA.replays,progressChanged:false,hash:a.lock!.sim.hash()}));
    }finally{a.close();b.close();}
  },110_000);
});
