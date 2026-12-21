'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),base='https://short-acceptance.test';
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json'};
// Fixed real 12/18 ranking receipt paired with the original official archive (d774d9ce).
const receipt=fs.readFileSync(path.join(root,'scripts/fixtures/nextday-short-20261218-original.json'));
const data=JSON.parse(receipt);
// Match the official frozen close replay to the dated release, not the rolling market pointer.
const marketForRelease=fs.readFileSync(path.join(root,'scripts/fixtures/official-market-20261218-daytrade-original.json'));
const marketAfterCorrection=fs.readFileSync(path.join(root,'scripts/fixtures/official-market-20261218-weekend-recovery.json'));
const corrected=JSON.parse(marketAfterCorrection);
assert.equal(corrected.tradeDateIso,data.date);
assert.notEqual(corrected.contentSha256,data.marketSha256);
const revisedProof={
 '/data/index/TAIEX.json':{completed:true,closeDate:data.date,tradingCalendar:{verified:true,coverageYear:2026,source:'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule',dates:['2026-12-17',data.date,'2026-12-21']}},
 '/data/market/research-calendar.json':{verified:true,schema:'TW_RESEARCH_SESSIONS_V1',source:'https://www.twse.com.tw/exchangeReport/FMTQIK',sourceSnapshotDate:data.date,sourceSnapshotHash:corrected.contentSha256,dates:['2026-12-17',data.date]},
 '/data/research/manifest.json':{verified:true,date:data.date,snapshotContentSha256:corrected.contentSha256,universe:corrected.rows.length}
};
const verifiedMarket=JSON.parse(marketForRelease);
assert.equal(verifiedMarket.tradeDateIso,data.date);
assert.equal(verifiedMarket.contentSha256,data.marketSha256);
const originalManifest=JSON.stringify({verified:true,date:data.date,snapshotContentSha256:verifiedMarket.contentSha256,universe:verifiedMarket.rows.length});
const liquidity=require('../fixtures/liquidity-v957-ui.cjs').makeLiquidityFixture(verifiedMarket,originalManifest);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  let requests=[],errors=[],stale=false,revised=false;page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(data.date+'T12:45:00Z'));
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());requests.push(u.href);if(u.origin!==base)return route.abort();
   if(u.pathname==='/data/market/latest.json')return route.fulfill({contentType:'application/json',body:revised?marketAfterCorrection:marketForRelease});
   if(!revised&&u.pathname==='/data/research/manifest.json')return route.fulfill({contentType:'application/json',body:originalManifest});
   if(!revised&&u.pathname==='/data/strategy-liquidity/latest.json')return route.fulfill({contentType:'application/json',body:JSON.stringify(liquidity)});
   if(revised&&Object.hasOwn(revisedProof,u.pathname))return route.fulfill({contentType:'application/json',body:JSON.stringify(revisedProof[u.pathname])});
   const p=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(u.pathname==='/data/nextday-short/latest.json')return route.fulfill({contentType:'application/json',body:stale?JSON.stringify({...data,date:'2000-01-01'}):receipt});
   if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:mime[path.extname(p)]||'application/octet-stream',body:fs.readFileSync(p)});
  });
  await page.goto(base,{waitUntil:'load'});
  await page.waitForFunction(()=>globalThis.ShitouWorkspaceV831&&document.querySelector('[data-nextday-direction="long"]'));
  await page.evaluate(()=>ShitouWorkspaceV831.select('filters','daytrade'));
  const long=page.getByRole('button',{name:'當沖多',exact:true}),short=page.getByRole('button',{name:'當沖空',exact:true});
  const results=page.locator('#nextdayShortResultsV940'),longButton=page.locator('#dayTradeScanButton');
  assert.ok(await longButton.isVisible());assert.equal(await short.getAttribute('aria-pressed'),'false');
  assert.ok(!requests.some(u=>u.includes('/data/nextday-short/')),'Short must not automatically fetch in long mode');
  await short.click();
  await page.waitForFunction(()=>document.querySelector('#nextdayShortResultsV940 .nextday-short-v940-status')?.textContent.includes('候選'));
  assert.equal(await short.getAttribute('aria-pressed'),'true');assert.equal(await longButton.isVisible(),false);
  const status=await results.locator('[role=status]').first().innerText();
  assert.match(status,/候選 \d+ 檔/);
  const {filterDaytradeScanLiquidity}=await import('../../strategy-liquidity-v957.mjs');
  const scan=filterDaytradeScanLiquidity(JSON.parse(fs.readFileSync(path.join(root,data.path))).scan,liquidity);
  assert.equal(await results.locator('article').count(),scan.candidates.length);
  if(scan.candidates.length){
   const code=scan.candidates[0].code;
   const link=results.locator('article').first().getByRole('link',{name:'查看個股詳情：'+code,exact:true});
   assert.equal(new URL(await link.getAttribute('href')).searchParams.get('stock'),code);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  await long.click();assert.ok(await longButton.isVisible());assert.equal(await results.isVisible(),false);
  stale=true;
  await short.click();
  await page.waitForFunction(()=>document.querySelector('#nextdayShortResultsV940 .nextday-short-v940-status')?.textContent.includes('不使用舊榜單'));
  assert.equal(await results.locator('article').count(),0);
  // Fresh browser state: the real corrected market passes the recovery proof,
  // but the exact old same-date receipt still cannot open its archived ranks.
  stale=false;revised=true;requests=[];
  await page.clock.setFixedTime(new Date('2026-12-20T09:00:00Z'));
  await page.reload({waitUntil:'load'});
  await page.waitForFunction(()=>globalThis.ShitouWorkspaceV831&&document.querySelector('[data-nextday-direction="long"]'));
  await page.evaluate(()=>ShitouWorkspaceV831.select('filters','daytrade'));
  await short.click();
  await page.waitForFunction(()=>document.querySelector('#nextdayShortResultsV940 .nextday-short-v940-status')?.textContent.includes('不使用舊榜單'));
  assert.equal(await results.locator('article').count(),0);
  assert.ok(requests.some(u=>u.includes('/data/research/manifest.json')));
  assert.ok(!requests.some(u=>u.includes(data.path)),'Old archive bytes are not loaded');
  assert.ok(!requests.some(u=>u.includes('mis.twse.com.tw')));
  console.log('V940_SHORT_BROWSER_PASS',scan.date,scan.candidates.length,scan.skippedPendingCount);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
