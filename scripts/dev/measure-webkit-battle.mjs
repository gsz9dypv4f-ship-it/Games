// Usage: npm run build -w @games/chaos-clash && node scripts/dev/measure-webkit-battle.mjs [proof.json]
// Runs a built, offline fixture, Playwright Linux WebKit (not a physical iPhone).
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { devices, webkit } from 'playwright';

const dir=resolve(process.env.CHAOS_DIST || 'apps/chaos-clash/dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg','.glb':'model/gltf-binary','.ktx2':'image/ktx2'};
const http=createServer(async(req,res)=>{
  try {
    const u=new URL(req.url,'http://localhost');
    const file=resolve(dir,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
    if(!file.startsWith(dir+sep)){res.writeHead(403).end();return;}
    const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cache-Control':'no-store'});res.end(data);
  } catch {res.writeHead(404).end();}
});
await new Promise(r=>http.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+http.address().port;
let browser;
const results=[];
try {
  browser=await webkit.launch({headless:true, ...(process.env.WEBKIT_BIN?{executablePath:process.env.WEBKIT_BIN}:{})});
  for(let run=0;run<Number(process.env.CHAOS_RUNS??3);run++){
    const ctx=await browser.newContext({...devices['iPhone 14'],viewport:{width:390,height:845},deviceScaleFactor:1,serviceWorkers:'block'});
    try{
      await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
      const page=await ctx.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        localStorage.setItem('chaos-clash.settings.v1',JSON.stringify({quality:'medium',sound:true,music:true,models:'scan'}));
        const trace={stage:'boot',last:0,frames:[],async:[],errors:[]};
        window.__frameStudy=trace;
        const stamp=(kind,ts)=>trace.async.push({kind,start:ts,ms:+(performance.now()-ts).toFixed(2),stage:trace.stage});
        const db=globalThis.indexedDB;
        if(db) {
          const original=db.open.bind(db);
          db.open=(...args)=>{const ts=performance.now();const q=original(...args);q.addEventListener('success',()=>stamp('indexeddb open',ts),{once:true});return q;};
        }
        const ac=globalThis.AudioContext??globalThis.webkitAudioContext;
        if(ac) {
          const decode=ac.prototype.decodeAudioData;
          ac.prototype.decodeAudioData=function(...args) {
            const ts=performance.now();const done=decode.apply(this,args);
            if(done?.then)void done.then(()=>stamp('audio decode',ts),()=>{});
            return done;
          };
        }
        requestAnimationFrame(function step(now){
          if(trace.last&&trace.frames.length<24000)trace.frames.push({stage:trace.stage,dt:+(now-trace.last).toFixed(2),end:+now.toFixed(2)});
          trace.last=now;requestAnimationFrame(step);
        });
      });
      await page.goto(origin+'/?debug&preload',{waitUntil:'domcontentloaded',timeout:90000});
      await page.waitForFunction(()=>window.__chaos?.frames>2||window.__chaos?.error,null,{timeout:160000});
      await page.evaluate(()=>{
        if(window.__chaos.error)throw Error(window.__chaos.error);
        const c=window.__chaos, t=window.__frameStudy;
        if(c.quality()!=='medium')throw Error('Wrong tier: '+c.quality());
        c.setAdaptive(false);
        const v=c.view(), old=v.warmUp.bind(v);
        v.warmUp=async(...a)=>{const start=performance.now();try{return await old(...a)}finally{t.async.push({kind:'battle shader warm-up',start,ms:performance.now()-start,stage:t.stage});}};
        for(const fn of ['warmObject','render']) {
          const original=v[fn].bind(v);
          if(fn==='warmObject')v[fn]=async(...a)=>{const start=performance.now();try{return await original(...a)}finally{t.async.push({kind:'on-demand shader warm-up',start,ms:performance.now()-start,stage:t.stage});}};
          else v[fn]=(...a)=>{const start=performance.now();try{return original(...a)}finally{const ms=performance.now()-start;if(ms>34)t.async.push({kind:'render submit',start,ms,stage:t.stage});}};
        }
        t.stage='menu';
      });
      await page.waitForTimeout(800);
      await page.evaluate(()=>{window.__frameStudy.stage='enter';});
      const start=await page.getByRole('button',{name:'Battle vs Bot'}).evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
      await page.touchscreen.tap(start.x,start.y);
      await page.waitForFunction(()=>window.__chaos.screen()==='match',null,{timeout:45000});
      const spawn=()=>page.evaluate(()=>{
        const c=window.__chaos, m=c.match(); if(!m)throw Error('match missing');
        window.__frameStudy.stage='busy';
        const sim=m.sim, ids=['scrapBot','laserDrone','streetBrawler','alienSwarm','hacker','mechTitan','raptorRider','gooMonster'];
        let n=sim.entities.filter(e=>e.alive&&e.kind!=='tower').length, i=n;
        while(n<30){const team=i%2,x=4+((i*5)%15)*1.38,y=team===0?20.5+i%3:31.5-i%3;n+=sim.debugSpawn(team,ids[i%ids.length],x,y).length;i++;}
        return n;
      });
      let min=Infinity;
      for(let s=0;s<5;s++){min=Math.min(min,await spawn());await page.waitForTimeout(1600);}
      const data=await page.evaluate(()=>({viewport:[innerWidth,innerHeight],backend:window.__chaos.backend(),viewQuality:window.__chaos.quality(),scanCount:window.__chaos.scansReady?.(),frames:window.__frameStudy.frames,async:window.__frameStudy.async,loads:performance.getEntriesByType('measure').map(({name,duration})=>({name,duration}))}));
      if(!data.frames.some(f=>f.stage==='busy'))throw Error('no active battle frames');
      const stages={};
      for(const p of ['boot','menu','enter','busy']){
        const a=data.frames.filter(f=>f.stage===p).map(f=>f.dt).sort((x,y)=>x-y);
        if(a.length)stages[p]={samples:a.length,longest:a.at(-1),p95:a[Math.floor((a.length-1)*.95)]};
      }
      const result={run,stages,minBusyUnits:min,errors,...data};results.push(result);
      console.log(JSON.stringify({run,stages,backend:data.backend,scanCount:data.scanCount,min,errors}));
      await writeFile(process.argv[2]??'webkit-battle-proof.json',JSON.stringify(results,null,2)+'\n');
      if(process.env.CHAOS_SHOT)await page.screenshot({path:process.env.CHAOS_SHOT,timeout:90000});
    }finally{await ctx.close();}
  }
}finally{if(browser)await browser.close();await new Promise(r=>http.close(r));}
