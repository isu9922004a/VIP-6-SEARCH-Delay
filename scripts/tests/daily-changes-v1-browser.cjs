'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),origin='https://daily-changes.test',artifact=require('../../data/daily-changes/latest.json');
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.clock.setFixedTime(new Date(artifact.date+'T12:00:00Z'));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),f=path.resolve(root,'.'+u.pathname);
   if(u.origin!==origin||!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.abort();
   return r.fulfill({contentType:types[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
  });
  await page.goto(origin+'/daily-changes.html',{waitUntil:'domcontentloaded'});
  const verified=page.locator('#change-status[data-change-status="VERIFIED"]');
  const index=require('../../data/index/TAIEX.json');
  if(artifact.date!==index.closeDate){await page.locator('#change-status[data-change-status="PENDING"]').waitFor({timeout:15000});await page.close();continue;}
  await verified.waitFor({timeout:15000});
  assert.equal(await page.locator('#change-release').textContent(),require('../../version-v50.js').displayCode);
  assert.equal(await page.locator('#change-results article').count(),14);
  await page.locator('[data-change-tab=chips]').click();
  assert.match(await page.locator('#change-results').innerText(),/買賣超不代表持股變動/);
  const rowList=page.locator('#change-results li');assert.ok(await rowList.count()<=30);
  await page.locator('#change-search').fill(artifact.institutional.rows[0]?.code||'2330');
  assert.ok(await rowList.count()<=1);
  await page.locator('#change-clear').click();await page.locator('[data-change-tab=events]').click();
  assert.match(await page.locator('#change-results').innerText(),/官方重大訊息/);
  assert.match(await page.locator('#change-results').innerText(),/不推測|不推估/);
  await page.locator('[data-change-tab=strategy]').click();
  assert.equal(await page.locator('#change-results article').count(),14);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);
  if(process.argv[2]){fs.mkdirSync(process.argv[2],{recursive:true});await page.screenshot({path:path.join(process.argv[2],'daily-changes-'+width+'.png'),fullPage:true});}
  console.log('DAILY_CHANGES_BROWSER_PASS',width);await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
