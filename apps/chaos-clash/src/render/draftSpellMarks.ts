export type DraftSpell = 'checkoutChaos'|'stampSlam';
type Team=0|1;
type Mark={card:DraftSpell; team:Team; x:number;y:number; radius:number; impactTick:number; queuedTick:number; beat:number; laneHalfWidth?:number};
type Impact=Mark & {confirmedTick:number};
export type DraftSpellEvent={type:string;card?:unknown;team?:unknown;x?:unknown;y?:unknown;radius?:unknown;phase?:unknown;impactTick?:unknown;beat?:unknown;laneHalfWidth?:unknown};
export type Board={width:number;height:number;mid:number;riverMin:number;riverMax:number;bridges:readonly number[]};
export type StampVisual={tile:0|1|2|3; x:number;y:number; halfX:number;halfY:number; spin:number; opacity:number; beat:number; impact:boolean};
export const DRAFT_SPELL_CAP=24;
const MAX_PENDING=16, MAX_ACTIVE=8, MAX_LOOKAHEAD=80;
const approx=(a:number,b:number)=>Math.abs(a-b)<.01;
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));

/** Cosmetic-only. No hit, pull or placement logic; never schedule an impact from a forecast. */
export class DraftSpellMarks {
 private pending:Mark[]=[];
 private active:Impact[]=[];
 private lastTick=-1;
 constructor(private board:Board){}
 reset(){this.pending.length=0;this.active.length=0;this.lastTick=-1;}
 receive(events:readonly DraftSpellEvent[], processedTick:number){
  if(!Number.isInteger(processedTick)||processedTick<0)return;
  if(processedTick<this.lastTick)this.reset();
  this.lastTick=processedTick;
  this.pending=this.pending.filter(p=>p.impactTick>=processedTick);
  this.active=this.active.filter(p=>processedTick-p.confirmedTick<=10);
  for(const e of events){
   if(e.card!=='checkoutChaos'&&e.card!=='stampSlam')continue;
   if((e.team!==0&&e.team!==1)||!finite(e.x)||!finite(e.y)||!finite(e.radius)||e.radius<=0)continue;
   if(e.x<0||e.x>this.board.width||e.y<0||e.y>this.board.height)continue;
   const {card,team,x,y}=e;
   if(e.type==='next-spell-mark'){
    if(!finite(e.impactTick)||!Number.isInteger(e.impactTick)||e.impactTick<=processedTick||e.impactTick>processedTick+MAX_LOOKAHEAD||
       !finite(e.beat)||!Number.isInteger(e.beat)||e.beat<0||e.beat>3)continue;
    if(card==='checkoutChaos'&&(!finite(e.laneHalfWidth)||e.laneHalfWidth<=0||e.laneHalfWidth>5||e.beat!==0||
       (y>this.board.riverMin&&y<this.board.riverMax)))continue;
    if(this.pending.length>=MAX_PENDING)this.pending.shift();
    this.pending.push({card,team,x,y,radius:Math.min(e.radius,8),queuedTick:processedTick,impactTick:e.impactTick,
      beat:e.beat,laneHalfWidth:finite(e.laneHalfWidth)?e.laneHalfWidth:undefined});
    continue;
   }
   if(e.type!=='spell'||e.phase!=='impact')continue;
   // The published Checkout impact still carries the aim x, while the mark
   // carries the accepted bridge/lane center. Match only that same lane.
   const centerX=card==='checkoutChaos'?this.board.bridges[x<this.board.mid?0:1]:x;
   if(!finite(centerX))continue;
   const i=this.pending.findIndex(p=>p.card===card&&p.team===team&&p.impactTick===processedTick&&approx(p.x,centerX)&&approx(p.y,y)&&
      (card==='checkoutChaos'||approx(p.radius,e.radius as number)));
   if(i<0)continue;
   const p=this.pending.splice(i,1)[0]!;
   if(this.active.length>=MAX_ACTIVE)this.active.shift();
   this.active.push({...p,confirmedTick:processedTick});
  }
 }
 visuals(now:number,reduced:boolean):StampVisual[]{
  const list:StampVisual[]=[];
  for(const p of this.pending){
   if(now<p.queuedTick||now>=p.impactTick)continue;
   const alpha=reduced?.57:clamp(.61+.20*(now-p.queuedTick)/Math.max(1,p.impactTick-p.queuedTick),.61,.81);
   if(p.card==='checkoutChaos'){
    const bank=p.y<=this.board.riverMin, low=bank?0:this.board.riverMax, high=bank?this.board.riverMin:this.board.height;
    const lo=clamp(p.y-p.radius,low,high),hi=clamp(p.y+p.radius,low,high);
    list.push({x:p.x,y:(lo+hi)*.5,halfX:p.laneHalfWidth!,halfY:(hi-lo)*.5,
      tile:0,spin:p.team===0?0:Math.PI,opacity:alpha,beat:p.beat,impact:false});
   }else{
    list.push({x:p.x,y:p.y,halfX:p.radius,halfY:p.radius,tile:2,spin:0,opacity:alpha*(p.beat===3?.67:1),beat:p.beat,impact:false});
   }
  }
  for(const p of this.active){
   const age=now-p.confirmedTick;
   const receipt=p.card==='checkoutChaos',life=reduced?8:10;
   if(age<0||age>=life)continue;
   const amount=reduced?1:.86+.14*((Math.min(age,3))/3);
   const alpha=(reduced?.66:.89)*clamp((life-age)/4,0,1)*(p.beat===3?.65:1);
   // Just one receipt at the published lane/aim position, never one per moved soldier.
   const half=receipt?1.33:p.radius*amount;
   const y=receipt ? (p.y<=this.board.riverMin
     ? clamp(p.y,half,this.board.riverMin-half)
     : clamp(p.y,this.board.riverMax+half,this.board.height-half)) : p.y;
   list.push({x:p.x,y,halfX:half,halfY:half,tile:receipt?1:3,spin:receipt?-.10:0,opacity:alpha,beat:p.beat,impact:true});
  }
  return list;
 }
}
