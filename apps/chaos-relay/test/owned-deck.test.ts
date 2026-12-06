import { afterAll, beforeAll, expect, it } from 'vitest';
import { newProfile, progressOf, STARTER_DECK, type CardId } from '@games/chaos-core';
import { LockstepClient, PROTOCOL_VERSION, type ServerMsg } from '@games/chaos-online';
import { startLocalRelay, type LocalRelay } from './local';

let relay: LocalRelay;
beforeAll(async () => { relay = await startLocalRelay(8817, { API_PER_IP:1000, CREATES_PER_IP:1000, COUNTDOWN_MS:100, MIGRATE_BEFORE:9e15 }); },120_000);
afterAll(() => relay?.stop());
const hex = (n:number) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('hex');
async function account(owned:boolean) {
  const a={id:hex(16),key:hex(32)};
  const p=newProfile(24); p.tutorial='done';
  if(owned){p.cards.stormWyrm={level:1,count:0};p.deck[0]='stormWyrm';}
  const r=await fetch(relay.url+'/api/sync',{method:'POST',headers:{'content-type':'text/plain'},body:JSON.stringify({cv:PROTOCOL_VERSION,...a,ops:[],migrate:progressOf(p)})});
  expect(r.ok).toBe(true);
  const v=await r.json() as {progress:{cards:Record<string,unknown>; deck:string[]; trophies:number}};
  expect(v.progress.trophies).toBe(0);
  expect(!!v.progress.cards.stormWyrm).toBe(owned);
  return a;
}
function open(deck:CardId[], a:Awaited<ReturnType<typeof account>>, code?:string) {
  const path=code?'/ws/join/'+code:'/ws/create';
  const ws=new WebSocket(relay.url.replace('http','ws')+path+'?device=owned-deck-'+hex(8));
  const inbox:ServerMsg[]=[];
  let lock: LockstepClient | null = null;
  ws.onopen=()=>ws.send(JSON.stringify({type:'hello',v:PROTOCOL_VERSION,mode:code?'join':'create',code,name:'Sunny QA',deck,levels:{stormWyrm:10},towerLevel:8,trophies:0,equal:false,account:a}));
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as ServerMsg;
    inbox.push(m);
    if (m.type === 'start') {
      lock = new LockstepClient(m.match, m.options, m.you, (input) => ws.send(JSON.stringify(input)));
      lock.delay = 12;
    }
    if (m.type === 'frame') lock?.onFrame(m);
  };
  async function wait<T extends ServerMsg['type']>(...types:T[]):Promise<Extract<ServerMsg,{type:T}>>{
    const until=Date.now()+8000;
    while(Date.now()<until){const x=inbox.find(m=>(types as string[]).includes(m.type));if(x)return x as never;await new Promise(r=>setTimeout(r,20));}
    throw Error('no '+types.join('/')+': '+inbox.map(x=>x.type));
  }
  return { ws, wait, client: () => lock! };
}
it('keeps an owned Mythic in a Sunny Park fresh 1v1 loadout, with verified card levels',async()=>{
  const a=await account(true), b=await account(false);
  const cards=STARTER_DECK.slice(); cards[0]='stormWyrm';
  const host=open(cards,a); let join:ReturnType<typeof open>|undefined;
  try{
    const room=await host.wait('room'); join=open(STARTER_DECK.slice(),b,room.code);
    const start=await host.wait('start');
    await join.wait('start');
    expect(start.options.decks[0]).toEqual(cards);
    expect(start.options.levels?.[0]?.stormWyrm).toBe(1);
    // Advance both stock lockstep clients through Worker-confirmed frames, without
    // changing their hands, energy or simulation. Cycle cheaper cards if needed.
    const h = host.client(), j = join.client();
    const until = Date.now() + 12_000;
    const hasWyrm = (c: LockstepClient) => c.sim.entities.some((e) => e.owner === 0 && e.card === 'stormWyrm');
    while (Date.now() < until && !hasWyrm(j)) {
      if (!h.inFlight().some((p) => p.type === 'play') && !hasWyrm(h)) {
        const player = h.sim.players[0];
        const xy = { x: 10 + (h.sim.players[0].cardsPlayed % 4) * 3, y: 14 };
        const card = player.hand.includes('stormWyrm') ? 'stormWyrm' : player.hand.find((c) => h.sim.canPlay(0, c, xy.x, xy.y).ok);
        if (card && h.sim.canPlay(0, card, xy.x, xy.y).ok) h.issue({ type: 'play', card, ...xy });
      }
      for (const c of [h, j]) {
        for (let i = 0; i < 12 && c.canStep(); i++) c.step();
        c.flush();
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(hasWyrm(h) && hasWyrm(j), JSON.stringify({ticks:[h.sim.tick,j.sim.tick], hand:h.sim.players[0].hand, energy:h.sim.players[0].energy, moves:h.sim.log.length})).toBe(true);
    console.log('OWNED ONLINE Sunny/0t deck retained and deployed on both peers');
  }finally{host.ws.close();join?.ws.close();}
});
it('rejects a known account’s unowned Mythic without replacing its deck',async()=>{
  const a=await account(false);
  const cards=STARTER_DECK.slice();cards[0]='stormWyrm';
  const host=open(cards,a);
  try{
    const m=await host.wait('room','error');
    console.log('UNOWNED ONLINE observation',m.type,m.type==='error'?m.code:'accepted');
    expect(m).toMatchObject({type:'error',code:'bad_deck'});
  }finally{host.ws.close();}
});
