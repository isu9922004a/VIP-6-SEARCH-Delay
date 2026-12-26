'use strict';
const {chromium}=require('playwright-core');
const {readFile}=require('node:fs/promises');
const assert=require('node:assert/strict');
const {tradeDateIso:date}=require('../../data/market/latest.json');
const records=require('../../data/price-check/latest.json').records;
const selected=Object.values(records).find(r=>r.sameVolume&&r.entryGuard?.breakout&&!r.entryGuard.watch)||
  Object.values(records).find(r=>r.sameVolume&&r.entryGuard);
const example={...selected,code:Object.keys(records).find(code=>records[code]===selected)};
const base=process.env.ENTRY_LIVE_URL||'https://test.invalid/';
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
  try {
    for(const width of [375,1366]){
      const page=await browser.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      if(!process.env.ENTRY_LIVE_URL){
        await page.clock.setFixedTime(new Date(date+'T12:00:00Z'));
        await page.route('**/*',async route=>{
          const url=new URL(route.request().url());
          const path=url.pathname.slice(1);
          const type={html:'text/html',mjs:'text/javascript',css:'text/css',json:'application/json'}[path.split('.').at(-1)];
          if(!type||url.origin!==new URL(base).origin||path.includes('..'))return route.abort();
          await route.fulfill({body:await readFile(path),contentType:type});
        });
      }
      await page.goto(base+'entry-check.html?code='+example.code);
      await page.locator('#board').waitFor({timeout:18000});
      assert.ok((await page.innerText('#stock')).includes(example.code));
      await page.locator('[data-gap="3"]').click();
      assert.match(await page.innerText('#answer'),/開高達 3%/);
      if(example.entryGuard.breakout){
        await page.fill('#opening',String(example.entryGuard.priorHigh*.99));
        assert.match(await page.innerText('#answer'),/等站回/);
      }
      await page.locator('#query').fill('不存在');
      assert.equal(await page.locator('#details').isVisible(),false);
      await page.locator('#query').fill('2330');
      assert.match(await page.innerText('#stock'),/2330/);
      await page.locator('#tabs button').last().click();
      await page.selectOption('#sector',{index:1});
      assert.ok(await page.locator('.row').count());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.deepEqual(errors,[]);
      if(process.env.ENTRY_SHOT)await page.screenshot({path:process.env.ENTRY_SHOT+width+'.png',fullPage:true});
      console.log('Entry guard OK',width,await page.innerText('#session'));
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
