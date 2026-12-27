'use strict';
const {chromium}=require('playwright-core');
const {readFile}=require('node:fs/promises');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const {tradeDateIso:date}=require('../../data/market/latest.json');
const records=require('../../data/price-check/latest.json').records;
const selected=Object.values(records).find(r=>r.sameVolume&&r.entryGuard?.breakout&&!r.entryGuard.watch)||
  Object.values(records).find(r=>r.sameVolume&&r.entryGuard);
const example={...selected,code:Object.keys(records).find(code=>records[code]===selected)};
const base=process.env.ENTRY_LIVE_URL||'https://test.invalid/';
const admission=require('../../data/strategy-liquidity/latest.json').records;
const nonAdmittedCode=Object.keys(records).find(code=>records[code].state==='ALIGNED'&&!admission[code]?.swing.pass&&!records[code].entryGuard);
// Exercise both release formats through the real integrity checks without writing data/.
function priceFixture(withAtr){
  const {contentSha256,...release}=structuredClone(require('../../data/price-check/latest.json'));
  const record=release.records[example.code],g=record.entryGuard;
  delete record.atr14;delete g.atr14;delete g.atrPct;
  if(withAtr){
    if(nonAdmittedCode)release.records[nonAdmittedCode].atr14=2;
    record.atr14=g.atr14=2;
    g.atrPct=Number((200/g.close).toFixed(4));
  }
  release.contentSha256=createHash('sha256').update(JSON.stringify(release)).digest('hex');
  return JSON.stringify(release);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
  try {
    for(const width of [375,1366]){
      const page=await browser.newPage({viewport:{width,height:820},isMobile:width<600,hasTouch:width<600});
      const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
      page.on('request',r=>requests.push(r.url()));
      let withAtr=false;
      if(!process.env.ENTRY_LIVE_URL){
        await page.clock.setFixedTime(new Date(date+'T12:00:00Z'));
        await page.route('**/*',async route=>{
          const url=new URL(route.request().url());
          const path=url.pathname.slice(1);
          const type={html:'text/html',mjs:'text/javascript',css:'text/css',json:'application/json'}[path.split('.').at(-1)];
          if(!type||url.origin!==new URL(base).origin||path.includes('..'))return route.abort();
          const body=path==='data/price-check/latest.json'?priceFixture(withAtr):await readFile(path);
          await route.fulfill({body,contentType:type});
        });
      }
      await page.goto(base+'entry-check.html?code='+example.code);
      await page.locator('#board').waitFor({timeout:18000});
      assert.ok((await page.innerText('#stock')).includes(example.code));
      await page.waitForFunction(()=>document.querySelector('#openingForecast')?.textContent.includes('AI 預估開盤'));
      assert.match(await page.innerText('#openingPlan'),/先別在開盤直接買|先不買/);
      const initialCount=requests.length;
      assert.equal(await page.inputValue('#entryPrice'),String(example.entryGuard.close));
      await page.locator('[data-gap="3"]').click();
      assert.match(await page.innerText('#answer'),/開高達 3%/);
      assert.equal(await page.inputValue('#entryPrice'),await page.inputValue('#opening'));
      await page.fill('#opening','');
      assert.equal(await page.inputValue('#entryPrice'),String(example.entryGuard.close));
      if(!process.env.ENTRY_LIVE_URL){
        assert.equal(await page.innerText('#metrics div:last-child b'),'—');
        assert.equal(await page.locator('[data-atr]:disabled').count(),2);
      }
      await page.fill('#opening','100');
      await page.fill('#stopPrice','94');
      await page.fill('#riskBudget','10,000');
      assert.match(await page.innerText('#sizeAnswer'),/最多約 1,666 股（1 張 666 股）/);
      assert.match(await page.innerText('#sizeAnswer'),/每股風險 6.00 元（-6.0%）/);
      assert.match(await page.innerText('#sizeAnswer'),/預估投入 166,600 元\s*預估最大虧損 9,996 元/);
      await page.click('[data-capital="10"]');
      assert.match(await page.innerText('#sizeAnswer'),/1,000 股[\s\S]*本金上限/);
      await page.click('[data-risk="1"]');
      assert.match(await page.innerText('#sizeAnswer'),/最多約 166 股/);
      await page.click('[data-capital="50"]');
      assert.equal(await page.inputValue('#riskBudget'),'5000');
      await page.click('[data-risk="2"]');
      assert.equal(await page.inputValue('#riskBudget'),'10000');
      await page.fill('#riskBudget','500');
      await page.click('[data-capital="100"]');
      assert.equal(await page.inputValue('#riskBudget'),'500');
      await page.fill('#stopPrice','100');
      assert.match(await page.innerText('#sizeAnswer'),/低於進場價/);
      assert.equal(requests.length,initialCount);
      if(example.entryGuard.breakout){
        await page.fill('#opening',String(example.entryGuard.priorHigh*.99));
        assert.match(await page.innerText('#answer'),/等站回/);
      }
      await page.locator('#query').fill('不存在');
      assert.equal(await page.locator('#details').isVisible(),false);
      await page.locator('#query').fill('2330');
      assert.match(await page.innerText('#stock'),/2330/);
      assert.equal(await page.inputValue('#stopPrice'),'');
      assert.ok(await page.isVisible('#sizing'));
      await page.locator('#tabs button').last().click();
      await page.selectOption('#sector',{index:1});
      assert.ok(await page.locator('.row').count());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.deepEqual(errors,[]);
      if(process.env.ENTRY_SHOT)await page.screenshot({path:process.env.ENTRY_SHOT+width+'.png',fullPage:true});
      if(!process.env.ENTRY_LIVE_URL){
        withAtr=true;
        await page.reload();
        await page.locator('#board').waitFor();
        await page.waitForFunction(()=>document.querySelector('#openingForecast')?.textContent.includes('AI 預估開盤'));
        const count=requests.length;
        assert.match(await page.innerText('#metrics'),/日均波動 ATR\(14\)\s*2\.00 元（[\d.]+%・(平穩|適中|波動較大)）/);
        await page.fill('#entryPrice','100');
        await page.fill('#riskBudget','10000');
        await page.click('[data-atr="2"]');
        assert.equal(await page.inputValue('#stopPrice'),'96');
        assert.match(await page.innerText('#sizeAnswer'),/約 2.0 倍 ATR/);
        await page.click('[data-atr="3"]');
        assert.equal(await page.inputValue('#stopPrice'),'94');
        await page.fill('#stopPrice','99');
        assert.match(await page.innerText('#sizeAnswer'),/正常震盪洗出場/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        if(process.env.ENTRY_SIZE_SHOT)await page.locator('#sizing').screenshot({path:process.env.ENTRY_SIZE_SHOT+width+'.png'});
        await page.fill('#opening','101');
        assert.equal(await page.inputValue('#entryPrice'),'101');
        assert.equal(await page.inputValue('#stopPrice'),'99');
        assert.doesNotMatch(await page.innerText('#sizeAnswer'),/洗出場/);
        assert.equal(requests.length,count);
        assert.deepEqual(errors,[]);
        if(nonAdmittedCode){
          await page.locator('#query').fill(nonAdmittedCode);
          assert.match(await page.innerText('#stock'),new RegExp(nonAdmittedCode));
          assert.equal(await page.locator('#scenario').isVisible(),false,'ATR must not change admission');
          assert.match(await page.innerText('#metrics'),/日均波動 ATR\(14\)\s*2\.00 元/);
          await page.fill('#entryPrice','100'); await page.fill('#riskBudget','10000');
          await page.click('[data-atr="2"]');
          assert.equal(await page.inputValue('#stopPrice'),'96');
          assert.match(await page.innerText('#sizeAnswer'),/2,500 股/);
        }
      }
      console.log('Entry guard OK',width,await page.innerText('#session'));
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
