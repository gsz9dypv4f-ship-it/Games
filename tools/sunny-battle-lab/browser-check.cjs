const {chromium,webkit,devices}=require('@playwright/test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const out=process.env.SUNNY_CAPTURE_DIR??'/tmp/sunny-captures';
const base=process.env.SUNNY_URL??'http://127.0.0.1:44228';
const costs={scrapBot:2,alienSwarm:3,streetBrawler:3,laserDrone:3,turret:3};
fs.mkdirSync(out,{recursive:true});
async function run(browser,width,height,mobile,name,wide){
 const page=await browser.newPage({...mobile?{...devices['iPhone 14'],deviceScaleFactor:1}:{},viewport:{width,height}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/?test'+(wide?'&wide':''));await page.waitForFunction(()=>window.__sunnyLab?.state().tick>2);
 const state=()=>page.evaluate(()=>window.__sunnyLab.state());
 const spec=(await state()).geometry;
 assert.deepEqual([spec.width,spec.height],wide?[33,60]:[29,52]);
 const coords=(x,y)=>page.evaluate(([x,y])=>{
   const f=document.querySelector('#field'),r=f.getBoundingClientRect(),p=window.__sunnyLab.screen(x,y);
   return {x:r.left+f.clientLeft+p.x*f.clientWidth,y:r.top+f.clientTop+p.y*f.clientHeight};
 },[x,y]);
 const tap=p=>mobile?page.touchscreen.tap(p.x,p.y):page.mouse.click(p.x,p.y);
 const locate=id=>page.locator(`#hand button[data-id="${id}"]`);
 assert.equal((await state()).towers,6);
 assert.equal(await page.locator('#hand button').count(),4);
 assert.equal(await page.locator('#next .card').count(),1);
 assert.equal(await page.locator('#hand img').count(),4);
 assert.equal(await page.locator('#hand img').evaluateAll(images=>images.filter(i=>i.complete&&i.naturalWidth).length),4);
 assert.equal(await page.locator('#units .tower').count(),6);
 await page.screenshot({path:path.join(out,`prototype-${name}.png`)});
 const start=await state(),chosen=start.hand.find(id=>costs[id]&&costs[id]<=start.energy);
 assert.ok(chosen);
 const r=await locate(chosen).boundingBox();await tap({x:r.x+r.width/2,y:r.y+r.height/2});
 const myPlays=s=>s.log.filter(c=>c.team===0&&c.type==='play');
 await tap(await coords(10,35));assert.equal(myPlays(await state()).length,0);
 assert.equal(await page.locator('#pin').evaluate(e=>e.classList.contains('bad')),true);
 await tap(await coords(spec.bridges[0],spec.riverCenter));assert.equal(myPlays(await state()).length,0);
 const legal=wide?[31,26]:[6,18];
 await tap(await coords(...legal));await page.waitForFunction(()=>window.__sunnyLab.state().log.some(c=>c.team===0&&c.type==='play'));
 const now=await state(),played=myPlays(now)[0];
 assert.equal(played.card,chosen);assert.ok(Math.abs(played.x-legal[0])<.2&&Math.abs(played.y-legal[1])<.2);
 assert.equal(now.hand.length,4);assert.ok(!now.hand.includes(chosen));
 if(!mobile){
  const second=now.hand.find(id=>costs[id]);assert.ok(second);
  await page.waitForFunction(n=>window.__sunnyLab.state().energy>=n,costs[second]);
  const b=await locate(second).boundingBox(),pt=await coords(22,20);
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(pt.x,pt.y,{steps:8});await page.mouse.up();
  await page.waitForFunction(()=>window.__sunnyLab.state().log.filter(c=>c.team===0&&c.type==='play').length>=2);
  const secondPlay=myPlays(await state())[1];assert.equal(secondPlay.card,second);
  assert.ok(Math.abs(secondPlay.x-22)<.15&&Math.abs(secondPlay.y-20)<.15);
 }
 for(const [a,b] of [['header','#field'],['#field','#tools'],['#tools','#tray'],['#tray','.energy']]){
  const A=await page.locator(a).boundingBox(),B=await page.locator(b).boundingBox();assert.ok(A.y+A.height<=B.y+1,`overlap: ${a}, ${b}`);
 }
 const boxes=await page.locator('#hand button').evaluateAll(e=>e.map(x=>x.getBoundingClientRect().toJSON()));
 for(let i=1;i<boxes.length;i++)assert.ok(boxes[i-1].right<=boxes[i].left);
 assert.deepEqual(errors,[]);
 await page.waitForFunction(()=>window.__sunnyLab.state().log.some(c=>c.team===1&&c.type==='play'),null,{timeout:25000});
 const metric=await page.evaluate(()=>{
  const w=innerWidth,h=innerHeight,f=document.querySelector('#field'),r=f.getBoundingClientRect();
  const p=(x,y)=>{const q=window.__sunnyLab.screen(x,y);return [(r.left+f.clientLeft+q.x*f.clientWidth)/w,(r.top+f.clientTop+q.y*f.clientHeight)/h];};
  const hand=document.querySelector('#hand').getBoundingClientRect();
  const {width,height,mid,riverMin,riverMax,riverCenter,bridges,homeTowers}=window.__sunnyLab.state().geometry;
  const river=document.querySelector('#river').getBoundingClientRect();
  const bridgeBoxes=[...document.querySelectorAll('.bridge')].map(b=>b.getBoundingClientRect());
  return {viewport:[w,h],board:[width,height],bridges:bridges.map(x=>p(x,riverCenter)),banks:[p(mid,riverMax),p(mid,riverMin)],kings:[p(mid,height-homeTowers[0].y),p(mid,homeTowers[0].y)],river:[river.y,river.bottom],bridgeCenters:bridgeBoxes.map(b=>b.x+b.width/2),hand:[hand.left/w,hand.right/w,hand.top/h,hand.bottom/h]};

 });
 metric.banks.forEach((p,i)=>assert.ok(Math.abs(p[1]*height-metric.river[i])<1));
 metric.bridges.forEach((p,i)=>assert.ok(Math.abs(p[0]*width-metric.bridgeCenters[i])<1));
 await page.close();return metric;
}
(async()=>{
 const metrics={};
 if (!process.env.SUNNY_WEBKIT_ONLY) {
 const c=await chromium.launch({executablePath:process.env.SUNNY_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const wide of [false,true])metrics['chromebook-'+wide]=await run(c,1366,768,false,'chromebook-'+wide,wide);}finally{await c.close();}
 }
 if(!process.env.SUNNY_CHROMIUM_ONLY){
 const w=await webkit.launch();
 try{for(const wide of [false,true])metrics['iphone-'+wide]=await run(w,390,845,true,'webkit-iphone-'+wide,wide);}finally{await w.close();}
 }
 fs.writeFileSync(path.join(out,'prototype-metrics.json'),JSON.stringify(metrics,null,2));
 console.log('Arena geometry, 6 towers, 4-card cycle and next, invalid troop drops, valid touch/click drops, desktop drag, Chrome/WebKit screen nonoverlap and console checks passed.');
})().catch(e=>{console.error(e);process.exit(1);});
