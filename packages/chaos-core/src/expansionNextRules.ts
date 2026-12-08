/** Deterministic frontier expansion mechanics shared by clients and the relay. */
import { clamp, dist2, forward, type Team } from './arena';
import { bindArena, STOCK_GEOMETRY } from './arenaSpec';
import { TICK_RATE } from './simTypes';

export { NEXT_EXPANSION, type NextExpansionId } from './expansionNextIdentity';

type Point={[K in 'x'|'y']:number};
type Mover=Point & { id:number; team:Team; kind:'unit'|'building'|'tower'; flying:boolean; radius:number; alive:boolean };
type StampTrack = Point & {id:number;vx:number;vy:number;radius:number;value:number;hp:number};

export function bindExpansionNextRules(arena: ReturnType<typeof bindArena>) {
  const { spec: ARENA, inRiver, laneOf, sideOf, towerSpots } = arena;
  const round = (v:number) => Math.round(v*100)/100;
  const inBoard = (x:number,y:number):boolean => Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=ARENA.width&&y>=0&&y<=ARENA.height;
  const stable=(value:number,b:number)=>value===b?0:value<b?-1:1;
  function groundY(y:number,bank:Team) {
    return round(bank===0?clamp(y,.5,ARENA.riverMin-.35):clamp(y,ARENA.riverMax+.35,ARENA.height-.5));
  }
  function playX(x:number){return round(clamp(x,.5,ARENA.width-.5))}
  const bases = [...towerSpots(0),...towerSpots(1)];
  /** Prefer a nearby safe spot rather than a teleport landing into a tower footprint. */
  function safeLanding(x:number,y:number,bank:Team,radius:number):Point|null {
    for (const [dx,dy] of [[0,0],[.9,0],[-.9,0],[0,.85],[0,-.85],[1.25,.85],[-1.25,-.85],[0,1.8],[0,-1.8]] as const) {
      const px=playX(x+dx),py=groundY(y+dy,bank);
      if (!bases.some(base=>dist2(px,py,base.x,base.y)<(radius+(base.type==='main'?1.6:1.45))**2))return {x:px,y:py};
    }
    return null;
  }
  const movable=(e:Mover,team:Team,bank:Team)=>e.alive&&e.team!==team&&e.kind==='unit'&&!e.flying&&
    inBoard(e.x,e.y)&&sideOf(e.y)===bank&&(e.y<=ARENA.riverMin||e.y>=ARENA.riverMax);

  function checkoutWindow(delayTicks:number, cut=0) {
    return Math.max(12,delayTicks-Math.max(0,Math.min(4,cut)));
  }
  function checkoutHalfWidth(add=0) { return 2+Math.max(0,Math.min(.55,add)); }
  function checkoutTargets(team:Team, aim:Point, entities:readonly Mover[], {laneAdd=0,batch=false}={}) {
    if(!inBoard(aim.x,aim.y)||(aim.y>ARENA.riverMin&&aim.y<ARENA.riverMax))return [];
    const bank=sideOf(aim.y), lane=ARENA.bridges[aim.x<ARENA.mid?0:1]!;
    const y=groundY(aim.y+forward(team)*2.7,bank);
    return entities.filter(e=>movable(e,team,bank)&&e.radius<=.8&&laneOf(e.x)===laneOf(lane)&&Math.abs(e.x-lane)<=checkoutHalfWidth(laneAdd)&&Math.abs(e.y-aim.y)<=3.8)
      .sort((a,b)=>stable(dist2(a.x,a.y,aim.x,aim.y),dist2(b.x,b.y,aim.x,aim.y))||a.id-b.id)
      .slice(0,batch?6:4).flatMap((e,i)=>{
        const dest=safeLanding(lane+[-.72,.72,-.25,.25,-.72,.72][i]!,y-forward(team)*Math.floor(i/2)*.67,bank,e.radius);
        return dest?[{id:e.id,...dest}]:[];
      });
  }

  /** At most one stationary collision per cast; don't chain through the convoy. */
  function checkoutBystander(team:Team, moves:readonly ({id:number}&Point)[], entities:readonly Mover[]) {
    const carried=new Set(moves.map(m=>m.id));
    for (const m of moves) {
      const hit=entities.filter(e=>!carried.has(e.id)&&movable(e,team,sideOf(m.y))&&e.radius<=.8&&
        laneOf(e.x)===laneOf(m.x)&&dist2(e.x,e.y,m.x,m.y)<=(e.radius+.45)**2)
        .sort((a,b)=>stable(dist2(a.x,a.y,m.x,m.y),dist2(b.x,b.y,m.x,m.y))||a.id-b.id)[0];
      if(hit)return hit.id;
    }
    return undefined;
  }

  /** Returns a plan, not an immediate game mutation. Collision and damage happen in sim on impact tick. */
  function bumperTargets(team:Team, origin:Point, source:Mover, others:readonly Mover[], extend=0, second=false) {
    const bank=sideOf(origin.y);
    if (!inBoard(origin.x,origin.y)||!movable(source,team,bank)||source.radius>.85||
      dist2(origin.x,origin.y,source.x,source.y)>3.6*3.6) return null;
    const side=source.x===ARENA.mid?(source.id%2===0?-1:1):source.x<ARENA.mid?1:-1;
    // Rebound toward midfield, never closer to the defender's towers.
    const end=safeLanding(source.x+side*(2.5+Math.max(0,Math.min(.65,extend))),source.y+forward(team)*.85,bank,source.radius);
    if(!end)return null;
    // First real collision along the throw, not only the endpoint. Pick one
    // and break ties by entity id so input ordering never changes a replay.
    const dx=end.x-source.x,dy=end.y-source.y,range=dx*dx+dy*dy;
    const hits=others.flatMap(e=>{
      if(e.id===source.id||!movable(e,team,bank)||range<.02)return [];
      const along=((e.x-source.x)*dx+(e.y-source.y)*dy)/range;
      if(along<.08||along>1.08)return [];
      const step=Math.min(1,along), tolerance=Math.min(.9,(source.radius+e.radius)*.72);
      return dist2(source.x+step*dx,source.y+step*dy,e.x,e.y)<=tolerance*tolerance?[{id:e.id,along}]:[];
    }).sort((a,b)=>stable(a.along,b.along)||a.id-b.id);
    const hit=hits[0]?.id;
    return {id:source.id,end,hit,...(second&&hits[1]?{extra:hits[1].id}:{})};
  }

  function sneakQuakeTarget(team:Team, origin:Point, entities:readonly Mover[], reachAdd=0) {
    if(!inBoard(origin.x,origin.y)||(origin.y>ARENA.riverMin&&origin.y<ARENA.riverMax))return null;
    const bank=sideOf(origin.y), lane=origin.x<ARENA.mid;
    const list=entities.filter(e=>movable(e,team,bank)&&(e.x<ARENA.mid)===lane
        &&forward(team)*(e.y-origin.y)>=1.25&&dist2(origin.x,origin.y,e.x,e.y)<=(6+Math.max(0,Math.min(.5,reachAdd)))**2);
    const front=Math.min(...list.map(e=>forward(team)*(e.y-origin.y)));
    return list.filter(e=>forward(team)*(e.y-origin.y)>=front+1.1)
      .sort((a,b)=>stable(dist2(origin.x,origin.y,a.x,a.y),dist2(origin.x,origin.y,b.x,b.y))||a.id-b.id)[0]??null;
  }

  function sneakLanding(team:Team,origin:Point,target:Mover,radius:number):Point|null {
    if(!movable(target,team,sideOf(origin.y))||!inBoard(origin.x,origin.y)||laneOf(target.x)!==laneOf(origin.x))return null;
    return safeLanding(target.x,target.y+forward(team)*.45,sideOf(origin.y),radius);
  }

  /** Aim for a short shove on the original lane and bank; if terrain/towers
   * block it, leave the target alone rather than finding a farther landing. */
  function sneakQuakeShove(team:Team,origin:Point,target:Mover):Point|null {
    const bank=sideOf(origin.y),lane=laneOf(origin.x);
    if(!movable(target,team,bank)||laneOf(target.x)!==lane||target.radius>.82)return null;
    const dx=target.x-origin.x||.001, dy=target.y-origin.y,d=Math.sqrt(dx*dx+dy*dy);
    const x=round(clamp(target.x+dx/d*.56,lane===0?.4:ARENA.mid+.05,lane===0?ARENA.mid-.05:ARENA.width-.4));
    const y=groundY(target.y+dy/d*.56,bank);
    // Edge clamping may move an outlying body by itself; never exceed the move budget.
    if((x-target.x)*dx+(y-target.y)*dy<=0||dist2(x,y,target.x,target.y)>.58**2||dist2(x,y,target.x,target.y)<.02**2||
       bases.some(b=>dist2(x,y,b.x,b.y)<(target.radius+(b.type==='main'?1.6:1.45))**2))return null;
    return {x,y};
  }

  function stampSlamMarks(team:Team, aim:Point, castTick:number, rush=false) {
    if(!inBoard(aim.x,aim.y)||!Number.isSafeInteger(castTick)||castTick<0||castTick>Number.MAX_SAFE_INTEGER-100)return [];
    const y=clamp(aim.y,2.9,ARENA.height-2.9);
    return [0,1,2].map(i=>({x:playX(aim.x),y:round(y+forward(team)*(i-1)*2.4),
      tick:castTick+TICK_RATE/2+i*(TICK_RATE*2/5)-(rush&&i>0?2:0),damage:105+35*i,towerNumerator:1,towerDenominator:3}));
  }


  /** Predict only the next 1.3 seconds from visible velocity. Enumerate a few
   * candidate aim points, then price the three real circles rather than a wide
   * average circle that may miss the entire moving group. */
  function predictStampAim(team:Team, input:readonly StampTrack[], radius:number, firstDamage:number, rush=false) {
    const tracks=input.slice().sort((a,b)=>b.value-a.value||a.id-b.id).slice(0,14);
    const project=(a:StampTrack,t:number)=>({
      x:clamp(a.x+clamp(a.vx,-.13,.13)*t,.5,ARENA.width-.5),
      y:clamp(a.y+clamp(a.vy,-.13,.13)*t,.5,ARENA.height-.5),
    });
    const stepTick=[10,18-(rush?2:0),26-(rush?2:0)];
    let best:{x:number;y:number;value:number}|null=null;
    for(const target of tracks)for(const [beat,t] of stepTick.entries()){
      const at=project(target,t), y=round(clamp(at.y-forward(team)*(beat-1)*2.4,2.9,ARENA.height-2.9)),x=round(at.x);
      const marks=stampSlamMarks(team,{x,y},0,rush);
      let value=0;
      for(const unit of tracks){
        let expectedDamage=0;
        for(const [j,mark] of marks.entries()){
          const future=project(unit,mark.tick), reach=radius+unit.radius*.75;
          if(dist2(future.x,future.y,mark.x,mark.y)<=reach**2)expectedDamage+=firstDamage+35*j;
        }
        // A tank with 3,000 HP doesn't justify the same commitment as
        // finishing two smaller threats of the same cost.
        const fraction=Math.min(1,expectedDamage/Math.max(1,unit.hp));
        value+=unit.value*(fraction+(fraction===1?.2:0));
      }
      if(!best||value>best.value)best={x,y,value};
    }
    return best;
  }

  function jetSkateThreshold(waxed=false) { return waxed?1.2:1.6; }

  /** Lateral displacement: never invert it, hop a bank or slide into a tower. */
  function jetRailLanding(team:Team,origin:Point,heading:Point,target:Mover):Point|null {
    const bank=sideOf(origin.y),lane=laneOf(origin.x),len=Math.sqrt(heading.x*heading.x+heading.y*heading.y);
    if(!len||!movable(target,team,bank)||laneOf(target.x)!==lane||target.radius>.84)return null;
    const nx=-heading.y/len,ny=heading.x/len;
    const dot=(target.x-origin.x)*nx+(target.y-origin.y)*ny;
    const sign=dot>0?1:dot<0?-1:target.id%2?1:-1;
    const x=round(clamp(target.x+nx*sign*.70,lane===0?.4:ARENA.mid+.05,lane===0?ARENA.mid-.05:ARENA.width-.4));
    const y=groundY(target.y+ny*sign*.70,bank);
    if((x-target.x)*nx*sign+(y-target.y)*ny*sign<=0||dist2(x,y,target.x,target.y)>.75**2||dist2(x,y,target.x,target.y)<.02**2||
      bases.some(b=>dist2(x,y,b.x,b.y)<(target.radius+(b.type==='main'?1.6:1.45))**2))return null;
    return {x,y};
  }

  function finaleWaves(startTick:number) {
    if(!Number.isSafeInteger(startTick)||startTick<0||startTick>Number.MAX_SAFE_INTEGER-100)return [];
    return [
      {tick:startTick+14,range:4.2,halfWidth:1.45,damage:120,interruptTicks:0},
      {tick:startTick+27,range:5.5,halfWidth:1.8,damage:150,interruptTicks:5},
      {tick:startTick+44,range:6.8,halfWidth:2.2,damage:280,interruptTicks:0},
    ];
  }

  /** Extras neither enter a crossing nor jump a blocker. Starting overlaps can only
   * be released away from the other center, not used to tunnel through one. */
  function clippedBankStep(origin:Point, dx:number,dy:number, requested:number, radius:number,
    obstacles:readonly (Point & { radius:number })[]):Point {
   if(inRiver(origin.y)||requested<=0)return origin;
   const length=Math.sqrt(dx*dx+dy*dy);
   if(length<1e-8)return origin;
   const ux=dx/length,uy=dy/length;
   const yLo=sideOf(origin.y)===0?.4:ARENA.riverMax, yHi=sideOf(origin.y)===0?ARENA.riverMin:ARENA.height-.4;
   let limit=requested;
   if(ux>0)limit=Math.min(limit,(ARENA.width-.4-origin.x)/ux);
   if(ux<0)limit=Math.min(limit,(.4-origin.x)/ux);
   if(uy>0)limit=Math.min(limit,(yHi-origin.y)/uy);
   if(uy<0)limit=Math.min(limit,(yLo-origin.y)/uy);
   for(const o of obstacles){
    const x=o.x-origin.x,y=o.y-origin.y,front=x*ux+y*uy,zone=radius+o.radius+.02,origin2=x*x+y*y;
    if(front<=0)continue;
    const side2=Math.max(0,origin2-front*front);
    if(side2>=zone*zone)continue;
    limit=Math.min(limit,Math.max(0,front-Math.sqrt(zone*zone-side2)));
   }
   const d=Math.max(0,limit);
   return {x:origin.x+ux*d,y:origin.y+uy*d};
  }
  return Object.freeze({ checkoutWindow, checkoutHalfWidth, checkoutTargets, checkoutBystander, bumperTargets, sneakQuakeTarget, sneakLanding, sneakQuakeShove, stampSlamMarks, predictStampAim, jetSkateThreshold, jetRailLanding, finaleWaves, clippedBankStep });
}

// Existing external callers use the stock-only helpers.
export const { checkoutWindow, checkoutHalfWidth, checkoutTargets, checkoutBystander, bumperTargets, sneakQuakeTarget, sneakLanding, sneakQuakeShove, stampSlamMarks, predictStampAim, jetSkateThreshold, jetRailLanding, finaleWaves, clippedBankStep } = bindExpansionNextRules(bindArena(STOCK_GEOMETRY.geometryId));
