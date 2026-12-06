'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
const base='https://chips-v942.test/';
const manifest=require('../../data/research/manifest.json');
const chipManifest=require('../../data/chips/manifest.json');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json'};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await page.clock.setFixedTime(new Date(chipManifest.tradeDate+'T13:30:00Z'));
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());if(url.origin!==new URL(base).origin)return route.abort();
      const name=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
      if(!name.startsWith(root+path.sep)||!fs.existsSync(name)||!fs.statSync(name).isFile())return route.fulfill({status:404,body:''});
      return route.fulfill({contentType:mime[path.extname(name)]||'application/octet-stream',body:fs.readFileSync(name)});
    });
    await page.goto(base);
    const next=()=>page.evaluate(()=>ShitouWorkspaceV831.select('filters','chips'));
    const verifyList=async list=>{
      await list.first().waitFor();
      const entries=await list.evaluateAll(els=>els.map(a=>({tag:a.tagName,href:a.getAttribute('href'),code:a.dataset.chipsStockLink,text:a.textContent})));
      for (const row of entries){
        assert.equal(row.tag,'A');assert.match(row.code,/^[1-9]\d{3}$/);
        assert.equal(new URL(row.href,base).searchParams.get('stock'),row.code);
        assert.ok(row.text.includes(row.code));
      }
      return entries;
    };
    await next();
    const sidebar=page.locator('#chipsSectorSidebar a[data-chips-stock-link]');
    const sector=page.locator('#chipsSectorDetail a[data-chips-stock-link]');
    const buyers=await verifyList(sidebar);await verifyList(sector);
    await page.locator('[data-mover-tab="sell"]').tap();const sellers=await verifyList(sidebar);
    assert.notDeepEqual(sellers.map(s=>s.code),buyers.map(s=>s.code));
    await page.locator('[data-side-range="5d"]').tap();await verifyList(sidebar);await verifyList(sector);
    const leaders=page.locator('#chipsConcentrationV935');
    await leaders.locator(':scope > summary').tap();
    await leaders.getByText('近 5 日買超 TOP 8',{exact:true}).tap();
    const leader=leaders.locator('details[open] a[data-chips-stock-link]');
    await verifyList(leader);
    if(chipManifest.files.institutionStocks){
      const institutions=page.locator('#chipsInstitutionsV935');
      await institutions.locator(':scope > summary').tap();
      const group=institutions.getByLabel('法人統計範圍');
      await group.selectOption({index:1});
      await institutions.getByRole('button',{name:'核對所選產業個股'}).tap();
      const symbols=institutions.getByLabel('個股法人統計');
      await symbols.locator('option').nth(1).waitFor({state:'attached'});
      await symbols.selectOption({index:1});
      await verifyList(institutions.locator('[data-institution-summary] a[data-chips-stock-link]'));
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const chosen=(await verifyList(sidebar)).find(row=>manifest.stocks[row.code]?.ready);
    assert.ok(chosen,'a chip mover must have verifiable archived stock data');
    await sidebar.filter({hasText:chosen.code}).first().tap();
    await page.waitForURL(url=>url.searchParams.get('stock')===chosen.code);
    const check=()=>page.waitForFunction(c=>String(globalThis.ShitouResearchIntegration?.getCurrentStock()?.analysis?.code)===c,chosen.code,{timeout:35000});
    await check();
    assert.match(await page.locator('#stockInput').inputValue(),new RegExp('(?:^|\\D)'+chosen.code+'$'));
    await page.reload();await check(); // Shared deep link also opens stock on load.
    assert.deepEqual(errors,[]);
    console.log('V942_CHIPS_LINKS_PASS',chipManifest.tradeDate,chosen.code);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
