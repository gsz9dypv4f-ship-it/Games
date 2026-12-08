const {chromium,webkit,devices}=require('@playwright/test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const out=process.env.SUNNY_CAPTURE_DIR||'/tmp/sunny-3d-captures';
const url='http://127.0.0.1:44229';
const cards={scrapBot:2,streetBrawler:3,alienSwarm:3,laserDrone:3,turret:3};
fs.mkdirSync(out,{recursive:true});
async function test(browser,width,height,touch,label,wide){
 const page=await browser.newPage({...touch?{...devices['iPhone 14'],deviceScaleFactor:1}:{},viewport:{width,height}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(url+'/?test'+(wide?'&wide':''));
 await page.waitForFunction(()=>window.__sunny3d?.state().tick>1);
 const state=()=>page.evaluate(()=>window.__sunny3d.state());
 const location=async (x,y)=>page.evaluate(([x,y])=>{
   const c=document.querySelector('#battle canvas').getBoundingClientRect();
   const p=window.__sunny3d.screen(x,y);return {x:c.x+p.x*c.width,y:c.y+p.y*c.height};
 },[x,y]);
 const tap=p=>touch?page.touchscreen.tap(p.x,p.y):page.mouse.click(p.x,p.y);
 const find=c=>page.locator('#hand button[data-card="'+c+'"]');
 const a=await state();
 assert.deepEqual([a.width,a.height,a.towers],wide?[33,60,6]:[29,52,6]);
 assert.equal(await page.locator('#hand button').count(),4);
 assert.equal(await page.locator('canvas').count(),1);
 const initial=a.hand.find(id=>cards[id]); assert.ok(initial);
 const b=await find(initial).boundingBox(); await tap({x:b.x+b.width/2,y:b.y+b.height/2});
 await tap(await location(10,a.height/2));
 assert.match(await page.locator('#status').innerText(),/deploy zone|deploy|side/i);
 assert.equal((await state()).log.some(c=>c.team===0&&c.type==='play'),false);
 const valid=wide?[31,26]:[6,18]; await tap(await location(...valid));
 await page.waitForFunction(()=>window.__sunny3d.state().log.some(c=>c.team===0&&c.type==='play'));
 const first=(await state()).log.find(c=>c.team===0&&c.type==='play');
 assert.equal(first.card,initial);
 assert.ok(Math.abs(first.x-valid[0])<.3&&Math.abs(first.y-valid[1])<.3,JSON.stringify(first));
 if(!touch){
  const next=(await state()).hand.find(c=>cards[c]===2);
  if(next){
   const from=await find(next).boundingBox(),to=await location(8,18);
   await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:10});await page.mouse.up();
   await page.waitForFunction(()=>window.__sunny3d.state().log.filter(c=>c.team===0&&c.type==='play').length>1);
  }
 }
 await page.waitForFunction(()=>window.__sunny3d.state().log.some(c=>c.team===1&&c.type==='play'),null,{timeout:25000});
 const field=await page.locator('#battle').boundingBox(),hand=await page.locator('#hand').boundingBox();
 assert.ok(field.y+field.height<=hand.y);
 assert.ok(hand.y+hand.height<=height);
 assert.deepEqual(errors,[]);
 await page.screenshot({path:path.join(out,label+(wide?'-33x60':'-29x52')+'.png')});
 await page.close();
 console.log('PASS',label,wide?'33×60':'29×52',first.x,first.y);
}
(async()=>{
 if(!process.env.SUNNY_WEBKIT_ONLY){
  const browser=await chromium.launch({executablePath:process.env.SUNNY_CHROMIUM_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
  try{for(const wide of [false,true])await test(browser,1366,768,false,'chromebook',wide);}finally{await browser.close();}
 }
 if(!process.env.SUNNY_CHROMIUM_ONLY){
  const browser=await webkit.launch();
  try{for(const wide of [false,true])await test(browser,390,845,true,'webkit-iphone',wide);}finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exit(1);});
