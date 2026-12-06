import { expect, it } from 'vitest';
import { draftPairs, DRAFT_PICK_MS, EVENT_DAY_MS, EVENT_EPOCH, eventRotation, type Seat } from '@games/chaos-core';
import type { ServerMsg } from './protocol';
import { RoomCore, type VerifiedEventResult } from './room';
import { DECK_A, DECK_B, hello } from './testkit';

function fixture(mode:number,bot=false) {
 let id=0;const now=EVENT_EPOCH+mode*EVENT_DAY_MS+1000,msgs:[Seat,ServerMsg][]=[];
 const receipts:VerifiedEventResult[]=[];const io={rand32:()=>291,token:()=>String(++id),close:()=>{},send:(seat:Seat,m:ServerMsg)=>msgs.push([seat,m]),reportEvent:(r:VerifiedEventResult)=>receipts.push(r)};
 const room=new RoomCore(io);
 room.claim('ABCFGH',now,{rules:eventRotation(now).rules,bot});
 return {room,now,msgs,io,receipts};
}

it('only accepts draft picks owned by the issuing seat and persists intact across a hibernation restore',()=>{
 const {room,now,msgs,io}=fixture(1);
 expect(room.hello(hello('create',DECK_A),now).ok).toBe(true);
 expect(room.hello(hello('join',DECK_B),now+1).ok).toBe(true);
 const d=room.draft!, pair=draftPairs(d.seed,0);
 expect(room.status).toBe('drafting');
 expect(msgs.filter(([,m])=>m.type==='eventDraft')).toHaveLength(2);
 room.message(0,{type:'draftPick',round:0,choice:0},now+2);
 room.message(0,{type:'draftPick',round:0,choice:1},now+3);
 expect(d.choices).toEqual([0,null]);
 const copy=RoomCore.restore(JSON.parse(JSON.stringify(room.snapshot())),io);
 copy.message(1,{type:'draftPick',round:0,choice:1},now+4);
 expect(copy.draft?.decks).toEqual([[pair[0][0],pair[1][0]],[pair[1][1],pair[0][1]]]);
 for(let i=1;i<=3;i++)copy.tick(now+(i+1)*DRAFT_PICK_MS+25*i);
 expect(copy.status).toBe('playing');
 expect(copy.match?.options.event?.id).toBe('draftChaos');
 expect(copy.match?.options.decks.every(x=>x.length===8)).toBe(true);
});
it('validates new rotation, keeps a solo event to one connected human and never uses ordinary trophies',()=>{
 const {room,now,receipts}=fixture(2,true);
 expect(room.hello(hello('create',DECK_A,{size:4,accountId:'a'.repeat(32)}),now).ok).toBe(true);
 expect(room.match?.options.decks[0]).toEqual(room.match?.options.decks[1]);
 expect(room.match?.bots).toEqual([false,true]);
 expect(room.hello(hello('join',DECK_B),now+1)).toMatchObject({ok:false,code:'full'});
 room.message(0,{type:'leave'},now+2);
 expect(receipts).toHaveLength(0);
 const old=fixture(0);
 old.room.hello(hello('create',DECK_A),old.now);
 expect(old.room.hello(hello('join',DECK_B),old.now+EVENT_DAY_MS)).toMatchObject({ok:false,code:'expired'});
});
