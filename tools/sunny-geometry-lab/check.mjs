import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

const SRC = new URL('../../packages/chaos-core/src/', import.meta.url);
const source = process.env.CHAOS_CORE_SOURCE_STREAM === '1'
  ? new Map(readFileSync(0,'utf8').trim().split('\n').filter(Boolean).map(line=>{
      const row=JSON.parse(line);return [row.path.replace(/^packages\/chaos-core\/src\//,''),Buffer.from(row.content,'base64').toString('utf8')];
    }))
  : null;
const raw = name => source ? source.get(name) : readFileSync(new URL(name,SRC),'utf8');
const exactBase='743db58efec2d1b09cc50c751fd4a61e155b7286';
const swaps=[
  ['width: 29,','width: 33,'],['height: 52,','height: 60,'],
  ['riverMin: 25,','riverMin: 28,'],['riverMax: 27,','riverMax: 32,'],
  ['riverCenter: 26,','riverCenter: 30,'],['bridges: [5.8, 23.2],','bridges: [6.6, 26.4],'],
  ['bridgeHalfWidth: 1.0,','bridgeHalfWidth: 1.2,'],['mid: 14.5,','mid: 16.5,'],['pocketDepth: 6.1,','pocketDepth: 7.05,'],
  ['x: 14.5, y: 4.75,','x: 16.5, y: 5.5,'],['x: 5.8, y: 10.2,','x: 6.6, y: 11.75,'],['x: 23.2, y: 10.2,','x: 26.4, y: 11.75,'],
];
const hooks=registerHooks({
  resolve(specifier,ctx,next) {
    if(specifier.startsWith('sunny-geo:'))return {url:specifier,shortCircuit:true};
    if(ctx.parentURL?.startsWith('sunny-geo:')&&specifier.startsWith('.')){
      return {url:new URL(specifier.endsWith('.ts')?specifier:specifier+'.ts',ctx.parentURL).href,shortCircuit:true};
    }
    return next(specifier,ctx);
  },
  load(url,ctx,next) {
    if(!url.startsWith('sunny-geo:'))return next(url,ctx);
    const u=new URL(url), name=u.pathname.slice(1);
    let text=raw(name);assert.ok(text,'Exact source missing: '+name);
    if(u.hostname==='wide'&&name==='arena.ts')for(const [a,b] of swaps){
      assert.equal(text.split(a).length,2,'Arena baseline drift at '+a);
      text=text.replace(a,b);
    }
    return {format:'module',source:stripTypeScriptTypes(text,{mode:'transform'}),shortCircuit:true};
  }
});
const load=async mode=>{
  const mod=name=>import('sunny-geo://'+mode+'/'+name+'.ts');
  const [arena,sim,bot,replay,balance]=await Promise.all(['arena','sim','bot','replay','balance'].map(mod));
  return {...arena,...sim,...bot,...replay,...balance};
};
const ordinary=['scrapBot','alienSwarm','streetBrawler','laserDrone','turret','plasmaBomb','freezePulse','raptorRider'];
const historical={seed:20261201,decks:[
  ['octoOverlord','mechTitan','rocketKid','meteorStrike','ratPack','teslaCoil','freezePulse','hacker'],
  ['junkGolem','cyberYeti','gravityWell','gooMonster','turret','alienSwarm','plasmaBomb','raptorRider'],
],levels:[{octoOverlord:3,mechTitan:5,rocketKid:7},{junkGolem:2,cyberYeti:4,gooMonster:6}],towerLevels:[6,5]};
const elapsed=(tick,hz)=>Number((tick/hz).toFixed(2));
const expectedStockReplay = process.env.SUNNY_STOCK_REPLAY_SHA256 || 'fa6ae70047472beda142ab6801484bdd762aca8c69f76d33482546e4a93d0db1';
const record=(m,options)=>{
  const rec=new m.ReplayRecorder(options), bot=m.botController([new m.Bot(0,'strong',11),new m.Bot(1,'strong',12)]);
  while(!rec.sim.result&&rec.sim.tick<m.MAX_MATCH_TICKS){bot(rec.sim);rec.step();}
  return rec.finish();
};
function geometry(m){
  const a=m.ARENA,s=new m.Simulation({seed:22,decks:[ordinary,ordinary]});
  assert.equal(s.entities.filter(e=>e.kind==='tower').length,6);
  assert.equal(a.riverCenter,a.height/2);assert.equal(a.mid,a.width/2);
  assert.equal(a.riverMin+a.riverMax,a.height);assert.ok(Math.abs(a.bridges[0]+a.bridges[1]-a.width)<1e-8);
  for(let i=0;i<3;i++){
    const l=m.towerSpots(0)[i],r=m.towerSpots(1)[i];
    assert.equal(l.x,r.x);assert.equal(l.y+r.y,a.height);
    assert.ok(l.x>1&&l.x<a.width-1&&l.y>1&&l.y<a.riverMin);
  }
  for(const [i,b] of a.bridges.entries()){
    assert.equal(m.laneOf(b),i);assert.ok(m.onBridge(b));assert.ok(m.inRiver(a.riverCenter));
    assert.equal(m.towerSpots(0)[i+1].x,b);
  }
  let symmetric=0,near=0,resolved=0;
  for(let x=.5;x<=a.width-.5;x+=.5)for(let y=.5;y<=a.height-.5;y+=.5){
    const ok=s.canDeployUnitAt(0,x,y);
    assert.equal(ok,s.canDeployUnitAt(1,x,a.height-y),[a.width,a.height,x,y]);
    if(m.inRiver(y))assert.equal(ok,false);
    if(ok)near++;symmetric++;
  }
  for(const side of [0,1])for(let x=0;x<=a.width;x+=1)for(let y=0;y<=a.height;y+=1){
    const v=s.snapDeploy(side,x,y);
    assert.ok(v&&s.canDeployUnitAt(side,v.x,v.y),'No snap destination at '+[side,x,y]);
    resolved++;
  }
  const side=m.towerSpots(0)[1],rival=s.entities.find(e=>e.kind==='tower'&&e.team===1&&e.x===side.x);
  const pocketY=a.riverMax+.51;
  assert.equal(s.canDeployUnitAt(0,side.x,pocketY),false);
  assert.ok(rival);rival.alive=false;rival.hp=0;
  assert.equal(s.canDeployUnitAt(0,side.x,pocketY),true);
  assert.equal(s.canDeployUnitAt(0,a.bridges[1],pocketY),false);
  return {symmetric,legalHalfSamples:near,resolved};
}
function pace(m){
  const a=m.ARENA,out=[];
  for(const card of ['scrapBot','streetBrawler','raptorRider'])for(const side of [0,1])for(const lane of [0,1]){
    const s=new m.Simulation({seed:9,decks:[ordinary,ordinary]});
    const b=a.bridges[lane],front=m.towerSpots(0)[lane+1].y+4;
    const [e]=s.debugSpawn(side,card,b+(lane===0?2:-2),side===0?front:a.height-front);
    const other=s.entities.find(v=>v.kind==='tower'&&v.team!==side&&v.x===b);
    assert.ok(e&&other);const eh=e.hp,th=other.hp;
    let enter,mid,leave,incoming,outgoing;
    for(let i=0;i<30*m.TICK_RATE&&(e.alive||!incoming);i++){
      s.step();const y=side===0?e.y:a.height-e.y;
      if(enter===undefined&&y>=a.riverMin)enter=s.tick;
      if(mid===undefined&&y>=a.riverCenter){
        mid=s.tick;
        assert.ok(m.onBridge(e.x),'Ground midpoint not on a bridge '+[card,side,lane,e.x]);
      }
      if(leave===undefined&&y>=a.riverMax)leave=s.tick;
      if(incoming===undefined&&e.hp<eh)incoming=s.tick;
      if(outgoing===undefined&&other.hp<th)outgoing=s.tick;
      if(leave!==undefined&&incoming!==undefined&&(outgoing!==undefined||!e.alive))break;
    }
    assert.ok(enter!==undefined&&mid!==undefined&&leave!==undefined,[card,side,lane]);
    out.push({card,side,lane,bridged:elapsed(leave,m.TICK_RATE),river:elapsed(leave-enter,m.TICK_RATE),
      firstIncoming:incoming===undefined?null:elapsed(incoming,m.TICK_RATE),
      firstOutgoing:outgoing===undefined?null:elapsed(outgoing,m.TICK_RATE)});
  }
  return out;
}
function layout(m,width,height,panelTop,top,phone){
  // Analytical ray/project fit only; no renderer/app or browser is used.
  const a=m.ARENA, fov=phone?18:22, e=phone?60:50, sin=Math.sin(e*Math.PI/180),cos=Math.cos(e*Math.PI/180);
  const f=1/Math.tan(fov*Math.PI/360),aspect=width/height;
  const high=1-2*(top+4)/height,low=1-2*(panelTop-6)/height;
  const crown=m.towerSpots(1)[0];
  const anchors=[[0,0,0],[a.width,0,0],[0,a.height,0],[a.width,a.height,0],[crown.x,crown.y+1.1,8.6]];
  function project(x,y,h,d,t){
    const z=a.riverCenter-y-t, depth=d-sin*h-cos*z;
    return [(x-a.mid)*f/(aspect*depth),(cos*h-sin*z)*f/depth];
  }
  function inverse(px,py,d,t){
    const z=py*d/(py*cos-f*sin), depth=d-cos*z;
    return [a.mid+px*aspect*depth/f,a.riverCenter-z-t];
  }
  function centered(d){
    let lo=-70,hi=70;
    for(let i=0;i<36;i++){
      const t=(lo+hi)/2,p=anchors.map(([x,y,h])=>project(x,y,h,d,t)[1]);
      if(Math.min(...p)+Math.max(...p)<low+high)lo=t;else hi=t;
    }
    return (lo+hi)/2;
  }
  const meets=(d,t)=>anchors.every(([x,y,h])=>{
    const [px,py]=project(x,y,h,d,t);
    return Math.abs(px)<=.998 && py>=low&&py<=high;
  });
  let lo=70,hi=650;
  for(let i=0;i<44;i++){
    const d=(lo+hi)/2;
    if(meets(d,centered(d)))hi=d;else lo=d;
  }
  const d=hi+.001,t=centered(d);assert.ok(meets(d,t));
  const point=(x,y)=>{const [px,py]=project(x,y,0,d,t);return [width*(1+px)/2,height*(1-py)/2];};
  for(let x=0;x<=a.width;x++)for(let y=0;y<=a.height;y++){
    const p=project(x,y,0,d,t),q=inverse(...p,d,t);
    assert.ok(Math.abs(x-q[0])<1e-6&&Math.abs(y-q[1])<1e-6);
    assert.ok(Math.abs(p[0])<=.998&&p[1]>=low&&p[1]<=high);
  }
  return {width,height,kingSpanPx:Number(Math.abs(point(crown.x,crown.y)[1]-point(crown.x,a.height-crown.y)[1]).toFixed(2)),
   bridgeSpreadPx:Number((point(a.bridges[1],a.riverCenter)[0]-point(a.bridges[0],a.riverCenter)[0]).toFixed(2)),
   riverPx:Number(Math.abs(point(a.mid,a.riverMin)[1]-point(a.mid,a.riverMax)[1]).toFixed(2)),analyticOnly:true};
}
const median=a=>{const s=a.slice().sort((a,b)=>a-b),n=s.length;return n?s.length%2?s[n>>1]:(s[n/2-1]+s[n/2])/2:null;};
function tournament(m,n){
  const set=[ordinary,ordinary.map(c=>c==='raptorRider'?'titan':c),ordinary.map(c=>c==='raptorRider'?'reactorRex':c)];
  const picks=[[0,0],[1,0],[2,1]];
  return picks.map(([a,b])=>{
    let wins=[0,0,0],cap=0;const ticks=[],plays=[];
    for(let i=0;i<n;i++)for(const flip of [0,1]){
      const s=new m.Simulation({seed:12000+i,decks:flip?[set[b],set[a]]:[set[a],set[b]]});
      const bot=m.botController([new m.Bot(0,'average',11+flip),new m.Bot(1,'average',12-flip)]);
      const r=s.runToEnd(bot);if(!s.result)cap++;
      wins[r.winner===null?2:r.winner^flip]++;
      ticks.push(s.tick/m.TICK_RATE);plays.push(s.log.filter(c=>c.type==='play').length);
    }
    return {matchup:['starter','titan','rex'][a]+' vs '+['starter','titan','rex'][b],games:n*2,winsA:wins[0],winsB:wins[1],draws:wins[2],cap,medianSeconds:median(ticks),medianPlays:median(plays)};
  });
}
try{
  const [stock,wide]=await Promise.all([load('stock'),load('wide')]);
  assert.deepEqual([stock.ARENA.width,stock.ARENA.height,stock.ARENA.riverMin,stock.ARENA.riverMax],[29,52,25,27]);
  assert.deepEqual([wide.ARENA.width,wide.ARENA.height,wide.ARENA.riverMin,wide.ARENA.riverMax],[33,60,28,32]);
  assert.equal(stock.FIELD_PACE,wide.FIELD_PACE);
  assert.deepEqual(stock.CARDS,wide.CARDS);
  const fixtures=JSON.parse(raw('fixtures/frontier-pre-card-replays.json'));
  const legacy=fixtures.map(({mode,replay})=>{
    const verdict=stock.playReplay(replay);
    assert.ok(verdict.ok,mode+' v'+replay.v+' historical replay did not validate: '+JSON.stringify(verdict.reason));
    return {mode,version:replay.v,final:verdict.sim.hash(),checkpoint:replay.checkpoints.at(-1)};
  });
  const r=record(stock,historical);assert.ok(r.result);
  const encoded=stock.encodeReplay(r), decoded=stock.decodeReplay(encoded);
  const ok=stock.playReplay(decoded),wrong=wide.playReplay(decoded);
  assert.ok(ok.ok);assert.equal(wrong.ok,false);
  const sha=createHash('sha256').update(encoded).digest('hex');
  if(expectedStockReplay)assert.equal(sha,expectedStockReplay);
  console.log(JSON.stringify({exactBase,legacy,
    unchangedStockReplay:{version:r.v,ticks:r.ticks,sha256:sha,last:r.checkpoints.at(-1),wideDivergence:wrong.divergedAt,recordedOnStock:true},
    stock:{arena:stock.ARENA,geometry:geometry(stock),pathing:pace(stock),fit:[layout(stock,390,845,705,50,true),layout(stock,461,768,628,50,false)]},
    wide:{arena:wide.ARENA,geometry:geometry(wide),pathing:pace(wide),fit:[layout(wide,390,845,705,50,true),layout(wide,461,768,628,50,false)]},
  },null,2));
  const n=Math.min(240,Math.max(0,Number(process.env.SUNNY_SEEDS??'0')||0));
  if(n)console.log(JSON.stringify({pairedSeedsPerMatchup:n,stock:tournament(stock,n),wide:tournament(wide,n)},null,2));
} finally { hooks.deregister(); }
