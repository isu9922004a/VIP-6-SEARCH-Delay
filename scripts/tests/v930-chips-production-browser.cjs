'use strict';
// Serve the actual frontend build output, with actual official published chips and current receipts.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium,webkit,devices}=require('playwright-core');
const engine=process.env.V935_CHIPS_ENGINE||'chromium';
assert.ok(['chromium','webkit'].includes(engine),'supported chips browser engine');
const {defaultBrowserType,...iphone}=devices['iPhone 12 Pro Max'];
assert.equal(iphone.viewport.width,428);
const root=path.resolve(__dirname,'../..'),site=path.resolve(process.argv[2]||root),out=path.resolve(process.argv[3]||'evidence/v930/chips-production');fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png'};
(async()=>{
 const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost'),f=path.resolve(site,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));if(!f.startsWith(site+path.sep)){res.writeHead(403);return res.end();}fs.readFile(f,(err,b)=>{res.writeHead(err?404:200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(err?'':b);});});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=process.env.V930_CHIPS_LIVE_URL||'http://127.0.0.1:'+server.address().port+'/',origin=new URL(base).origin,results=[];let browser;
 try{
  browser=engine==='webkit'?await webkit.launch({headless:true}):await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
  for(const width of engine==='webkit'?[428]:[375,390,428,768,1440]){
   const p=await browser.newPage({...engine==='webkit'?iphone:{viewport:{width,height:width>=1000?1000:926}},acceptDownloads:true}),errors=[],institutionPaths=new Map();
   let cohortRequests=0,relativeVerified=false,institutionVerified=false,institutionRequests=0,institutionStockRequests=0,institutionStockVerified=false,ma20BreadthVerified=false,industryCrossVerified=false,industryCrossUnavailableVerified=false,sectorCapVerified=false,sectorCapUnavailableVerified=false,stockIndustryTested=null,stockRelativeVerified=false,sentimentVerified=false,sentimentCoverageUnavailableVerified=false,resonanceVerified=false,relativeBubbleVerified=false,sentimentHistoryVerified=false,sectorRanksVerified=false,sectorPriceVerified=false,riskVerified=false,watchVerified=false,qualityVerified=false,reportsVerified=false,creditVerified=false,holdersVerified=false,borrowVerified=false,falseBreakVerified=false;
   const activate=loc=>engine==='webkit'?loc.tap():loc.click();
   p.on('request',r=>{const pathname=new URL(r.url()).pathname;if(pathname.endsWith('/institution-flow.json')){institutionRequests++;institutionPaths.set(pathname,(institutionPaths.get(pathname)||0)+1);}if(/\/institution-stocks\/\d\d\.json$/.test(new URL(r.url()).pathname))institutionStockRequests++;if(/\/data\/chips\/releases\/[a-f0-9]+\/stocks-latest\.json$/.test(new URL(r.url()).pathname))cohortRequests++;});p.on('pageerror',e=>errors.push(e.stack));await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await p.addInitScript(()=>{globalThis.chipsShareCalls=[];Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async x=>{globalThis.chipsShareCalls.push({keys:Object.keys(x),files:x.files?.map(f=>({name:f.name,size:f.size,type:f.type}))});}});});await p.goto(base,{waitUntil:'load'});
   await p.evaluate(()=>ShitouWorkspaceV831.select('filters','chips'));await p.waitForSelector('.chips-bubble-node',{timeout:25000});
   const info=await p.evaluate(()=>{const s=ShitouChipsUiV1.getState();return {date:s.sectorDoc.tradeDate,cohort:s.sectorDoc.completeCohortCount,sectors:s.sectorDoc.sectors.length,ready:s.sectorDoc.productionReady,overflow:document.documentElement.scrollWidth>innerWidth+1};});assert.equal(info.ready,true);assert.equal(info.overflow,false);
   await p.waitForFunction(()=>document.querySelector('#chipsHealthStatusV935')?.dataset.state);
   const health=await p.locator('#chipsHealthV935').innerText();
   assert.match(health,/最新確認交易日：\d{4}-\d{2}-\d{2}/);
   assert.ok(health.includes(info.date),'health center displays the archived chips date');
   assert.match(health,/不是實際成交金額/);
   if(await p.evaluate(()=>ShitouChipsUiV1.getState().sectorDoc.stale))
     assert.match(health,/不能當作最新交易日/);
   await p.getByRole('button',{name:'核對六套策略的盤後日期'}).click();
   await p.waitForFunction(()=>document.querySelectorAll('#chipsRankHealthV935 li').length===6);
   assert.match(await p.locator('#chipsRankHealthV935 [role=status]').innerText(),/套已核驗；其中/);
   await p.waitForSelector('#chipsWarRoomV935');
   const overview=await p.locator('#chipsWarRoomV935').innerText();
   assert.ok(overview.includes(info.date));
   assert.match(overview,/【白話解讀】/);
   assert.match(overview,/市場情緒.*核驗結果/);
   await p.locator('#chipsWarRoomV935 summary').filter({hasText:'資金流入 TOP 8'}).click();
   assert.ok(await p.locator('#chipsWarRoomV935 details[open] li').count()>0 || (await p.locator('#chipsWarRoomV935 details[open]').innerText()).includes('沒有符合此條件'));
   if(width===428){
     const inst=p.locator('#chipsInstitutionsV935'),instSummary=inst.locator(':scope > summary');
     await instSummary.filter({hasText:'三大法人籌碼結構'}).waitFor();
     const mood=p.locator('#chipsSentimentV935');
     await mood.locator(':scope > summary').filter({hasText:'市場情緒指數'}).waitFor();
     assert.notEqual(await mood.getAttribute('open'),null);
     if(process.env.V935_REQUIRE_SENTIMENT==='1'){
       const published=await p.evaluate(async()=> (await fetch('./data/chips/manifest.json')).json());
       assert.equal(published.tradeDate,info.date);
       assert.equal(published.complete20DayCohort,info.cohort);
       assert.ok(Number.isSafeInteger(published.universe)&&published.universe>=info.cohort&&published.universe>0);
       const score=mood.locator('[data-sentiment-score]');
       if(info.cohort/published.universe<.80){
         const limited=mood.locator('[data-sentiment-low-coverage]');
         await limited.waitFor({state:'visible'});
         assert.equal(await limited.getAttribute('data-sentiment-low-coverage'),info.cohort+'/'+published.universe);
         assert.match(await limited.innerText(),/不足 80%，不計分/);
         assert.equal(await score.count(),0);
         assert.equal(await mood.locator('[data-sentiment-history] meter').count(),0);
         assert.equal(institutionRequests,1,'low coverage still verifies the actual institution asset');
         assert.equal(institutionStockRequests,0);
         sentimentCoverageUnavailableVerified=true;
       }else{
       await score.waitFor({state:'visible'});
       assert.ok((await score.innerText()).includes(info.date));
       assert.match(await mood.innerText(),/實驗性評分.*歷史未驗證/);
       assert.match(await mood.innerText(),/不是漲幅預測、上漲機率或實際勝率/);
       assert.equal(await mood.locator('li').count(),5);
       assert.equal(institutionRequests,1,'sentiment loads one small verified summary');
       assert.equal(institutionStockRequests,0,'sentiment must not download per-stock files');
       sentimentVerified=true;
       if(process.env.V935_REQUIRE_SENTIMENT_HISTORY==='1'){
         const history=mood.locator('[data-sentiment-history]');
         assert.equal(await history.getAttribute('open'),null);
         await activate(history.locator('summary'));
         await p.waitForFunction(()=>document.querySelectorAll('[data-sentiment-day]').length===20);
         const last=history.locator('[data-sentiment-day]').last();
         assert.equal(await last.getAttribute('data-sentiment-day'),info.date);
         assert.equal(await last.locator('meter').getAttribute('value'),await score.getAttribute('data-sentiment-score'));
         if(process.env.V935_STAGED_EMPTY_SENTIMENT_HISTORY==='1'){
           assert.equal(await history.locator('[data-sentiment-day] meter').count(),1,'staged history must not manufacture past scores');
           assert.match(await history.innerText(),/前一交易日：未有同日封存/);
           assert.match(await history.innerText(),/近 5 個交易日：封存未齊/);
         }else{
           assert.match(await history.innerText(),/前一交易日(?:：未有同日封存| \d{4}-\d{2}-\d{2}：\d+ 分)/);
           assert.match(await history.innerText(),/近 5 個交易日(?:：封存未齊|首末差)/);
         }
         assert.equal(institutionStockRequests,0);
         await activate(history.locator('summary'));
         sentimentHistoryVerified=true;
       }
       }

     }

     assert.equal(await inst.getAttribute('open'),null);
     const hasInstitution=await p.evaluate(async()=>!!(await (await fetch('./data/chips/manifest.json')).json()).files?.institution);
     if(process.env.V935_REQUIRE_INSTITUTION==='1')assert.ok(hasInstitution,'need officially verified institution asset');
     await activate(instSummary);
     if(hasInstitution){
       const groups=inst.getByLabel('法人統計範圍');
       const window=inst.getByLabel('統計天數');
       await groups.waitFor();
       assert.equal(await groups.locator('option').count(),info.sectors+1);
       assert.match(await inst.innerText(),/外資.*投信.*自營商.*三大法人合計/s);
       assert.match(await inst.innerText(),/並非實際成交金額/);
       await groups.selectOption({index:1});
       await window.selectOption('20');
       const group=await groups.inputValue(),desc=inst.locator('[data-institution-summary]');
       assert.ok((await desc.innerText()).includes(group));
       const latest=await p.evaluate(()=>ShitouChipsUiV1.getState().sectorDoc.dates);
       assert.ok((await desc.innerText()).includes(latest[0]));
       assert.equal(await inst.locator('[data-institution-line]').count(),4);
       const scrub=inst.getByLabel('查看累計日期');
       assert.ok((await inst.locator('[data-institution-point]').innerText()).includes(info.date));
       await scrub.press('ArrowLeft');
       assert.ok((await inst.locator('[data-institution-point]').innerText()).includes(latest.at(-2)));
       await scrub.press('ArrowRight');
       assert.ok((await inst.locator('[data-institution-point]').innerText()).includes(info.date));
       await activate(inst.getByText('查看近 20 日累計估算', {exact:false}));
       assert.equal(await inst.locator('ol li').count(),20);
       assert.equal(institutionStockRequests,0,'individual institution data must be requested explicitly');
       const stockSection=inst.getByRole('button',{name:'核對所選產業個股'});
       const hasStockInstitution=await p.evaluate(async()=>!!(await(await fetch('./data/chips/manifest.json')).json()).files?.institutionStocks);
       if(process.env.V935_REQUIRE_INSTITUTION_STOCKS==='1')assert.ok(hasStockInstitution,'need officially verified per-stock institution assets');
       if(hasStockInstitution){
         await stockSection.waitFor();
         await activate(stockSection);
         const selectStock=inst.getByLabel('個股法人統計');
         await selectStock.waitFor();
         assert.ok(await selectStock.locator('option').count()>=2);
         await selectStock.selectOption({index:1});
         const code=await selectStock.inputValue();
         assert.match(code,/^\d{4}$/);
         assert.ok((await desc.innerText()).startsWith(code+' '));
         assert.equal(await inst.locator('[data-institution-line]').count(),4);
         if(process.env.V935_REQUIRE_HOLDERS==='1'){
           const holdings=inst.locator('[data-stock-holders]');
           assert.match(await holdings.innerText(),/集保股權分散｜\d{4}-\d{2}-\d{2}.*400,001 股起.*1～999 股.*集保庫存股數/s);
           assert.equal(await holdings.locator('a').getAttribute('href'),'https://data.gov.tw/dataset/11452');
           assert.match(await holdings.innerText(),/前期尚無可比封存|個百分點/);
           holdersVerified=true;
         }
         await groups.selectOption({index:2});
         assert.equal(await selectStock.isVisible(),false,'old stock cannot be displayed in the next industry');
         assert.ok(!(await desc.innerText()).startsWith(code+' '));
         assert.equal(institutionStockRequests,1);
         institutionStockVerified=true;stockIndustryTested=group;
       }else assert.equal(await stockSection.count(),0);
       const latestInstitution=await p.evaluate(async()=>{
         const manifest=await (await fetch('./data/chips/manifest.json')).json();
         return new URL('./data/chips/'+manifest.files.institution.path,location.href).pathname;
       });
       assert.equal(institutionPaths.get(latestInstitution),1,'current sentiment, archive, and institution panels must share the same verified response');
       for(const [pathname,count] of institutionPaths)assert.equal(count,1,'repeated institution release request: '+pathname);
       if(process.env.V935_REQUIRE_BORROW==='1'&&info.date==='2026-12-04'){
         const m=JSON.parse(fs.readFileSync(path.join(site,'data/chips/manifest.json')));
         const s=JSON.parse(fs.readFileSync(path.join(site,'data/chips',m.files.stocks.path)));
         const selected=['3581','2330'].map(code=>s.stocks[code].industry);
         const selectStock=inst.getByLabel('個股法人統計');
         const borrow=inst.locator('[data-stock-borrow]');
         for(const [i,code] of ['3581','2330'].entries()){
           await groups.selectOption(selected[i]);await activate(stockSection);
           await selectStock.waitFor();await selectStock.selectOption(code);
           if(i===0){
             assert.match(await borrow.innerText(),/上櫃.*696,000 股.*\+2,000 股/);
             assert.equal(await borrow.locator('a').getAttribute('href'),'https://data.gov.tw/dataset/11632');
           }else assert.match(await borrow.innerText(),/上市資料轉載尚未核驗/);
         }
         borrowVerified=true;
       }

       assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'institution panel mobile overflow');
       institutionVerified=true;
     }else{
       await inst.getByText('此期封存尚未提供核驗後的法人分項金額', {exact:false}).waitFor();
     }
     await activate(instSummary);
     const heat=p.locator('#chipsHeatmapV935');
     const mainSummary=heat.locator(':scope > summary');
     await mainSummary.filter({hasText:'20 日板塊資金輪動熱力圖'}).waitFor();
     assert.equal(await heat.getAttribute('open'),null,'heatmap must be collapsed by default');
     assert.equal(cohortRequests,0,'neither lazy view may request the stock cohort while closed');
     await activate(mainSummary);
     await heat.locator('[data-heat-grid]').waitFor();
     assert.equal(await heat.locator('[data-heat-sector]').count(),info.sectors*20);
     assert.equal(await heat.locator('[data-heat-day]').first().getAttribute('data-heat-day'),info.date);
     assert.match(await heat.innerText(),/同一批有完整資料的股票/);
     const hasRelative=await p.evaluate(async()=>!!(await (await fetch('./data/chips/manifest.json')).json()).files?.relative);
     const mode=heat.getByLabel('熱力圖顯示');
     if(process.env.V935_REQUIRE_RELATIVE==='1')assert.equal(hasRelative,true,'need a fully checked official relative asset');
     if(hasRelative){
       await mode.waitFor({state:'visible'});
       await mode.selectOption('relative');
       assert.match(await heat.locator('[data-heat-grid] caption').innerText(),/相對資金強度/);
       assert.match(await heat.locator('[data-heat-sector]').first().innerText(),/%/);
       const ranks=heat.locator('details').filter({hasText:'相對資金強度排行榜'});
       await activate(ranks.locator('summary'));
       assert.equal(await ranks.locator('li').count(),8);
       await ranks.getByLabel('統計週期').selectOption('20');
       await ranks.getByLabel('榜單範圍').selectOption(String(info.sectors));
       assert.equal(await ranks.locator('li').count(),info.sectors);
       assert.match(await ranks.locator('li').first().innerText(),/實際成交/);
       await activate(ranks.locator('summary'));
       await mode.selectOption('money');
       relativeVerified=true;
     }else{
       assert.match(await heat.innerText(),/相對資金強度暫不顯示/);
       assert.equal(await mode.isVisible(),false);
     }
     if(await p.evaluate(()=>ShitouChipsUiV1.getState().sectorDoc.stale))
       assert.match(await heat.innerText(),/歷史資料，非最新交易日/);
     const cell=heat.locator('[data-heat-sector]').first(),next=heat.locator('[data-heat-sector]').nth(1);
     const secondDate=await next.getAttribute('data-heat-day');
     if(engine==='webkit')await cell.tap();
     else await cell.focus();
     await cell.press('ArrowRight');
     assert.equal(await next.evaluate(x=>x===document.activeElement),true);
     assert.ok((await heat.locator('[data-heat-detail]').innerText()).includes(secondDate));
     await heat.getByLabel('板塊排序').selectOption('week');
     assert.equal(await heat.locator('[data-heat-sector][tabindex="0"]').count(),1);
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'open heatmap must not overflow on the mobile page');
     await activate(mainSummary);
     const concentration=p.locator('#chipsConcentrationV935'),concSummary=concentration.locator(':scope > summary');
     await concSummary.filter({hasText:'資金集中度'}).waitFor();
     assert.equal(await concentration.getAttribute('open'),null);
     await activate(concSummary);
     const sectors=concentration.getByLabel('選擇產業');
     await sectors.waitFor();
     assert.equal(await sectors.locator('option').count(),info.sectors);
     await sectors.selectOption(stockIndustryTested??{index:1});
     const chosen=await sectors.inputValue(),stats=await concentration.locator('[data-concentration-summary]').innerText();
     assert.ok(stats.includes(chosen));
     assert.match(stats,/前 3 大.*前 5 大/);
     const lead=concentration.locator('details').filter({hasText:'買超 TOP 8'});
     await activate(lead.locator('summary'));
     assert.ok(await lead.locator('li').count()>=1&&await lead.locator('li').count()<=8);
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'concentration must not overflow the phone profile');
     const breadth=concentration.getByRole('button',{name:'核對站上月線家數'});
     if(process.env.V935_REQUIRE_MA20==='1')assert.equal(await breadth.count(),1);
     if(await breadth.count()){
       await activate(breadth);
       const receipt=concentration.locator('[data-concentration-breadth]');
       await receipt.filter({hasText:/站上月線 \d+／\d+ 檔/}).waitFor();
       assert.match(await receipt.innerText(),/這不是全市場廣度/);
       const relative=p.locator('[data-stock-relative-rank]').locator('xpath=..');
       await activate(relative.locator('summary'));
       const relativeRows=relative.locator('li');
       assert.ok(await relativeRows.count()>=1&&await relativeRows.count()<=8);
       if(process.env.V935_REQUIRE_STOCK_RELATIVE==='1'){
         const text=await relativeRows.first().innerText();
         assert.match(text,/相對資金 .+%.*實際成交|目前無正值符合/);
         stockRelativeVerified=true;
       }

       assert.equal(institutionStockRequests,1,'the second panel must reuse the same verified industry packet');
       const buyButton=lead.locator('[data-chips-stock-link]').first();
       if(!await buyButton.count()){
         const sellDetails=concentration.locator('details').filter({hasText:'賣超 TOP 8'});
         await activate(sellDetails.locator('summary'));
       }
       const stockLink=await buyButton.count()?buyButton:concentration.locator('[data-chips-stock-link]').first();
       const linkCode=await stockLink.getAttribute('data-chips-stock-link');
       assert.match(linkCode,/^\d{4}$/);
       await p.evaluate(()=>{globalThis.chipsJumpOriginal=globalThis.analyzeStock;globalThis.analyzeStock=()=>{globalThis.chipsJumpCode=document.getElementById('stockInput').value;};});
       await activate(stockLink);
       await p.waitForFunction(code=>globalThis.chipsJumpCode===code,linkCode);
       assert.equal(await p.locator('#stockInput').inputValue(),linkCode);
       await p.evaluate(()=>{globalThis.analyzeStock=globalThis.chipsJumpOriginal;ShitouWorkspaceV831.select('filters','chips');});
       ma20BreadthVerified=true;
     }
     if(process.env.V935_REQUIRE_INDUSTRY_CROSS==='1'){
       const x=concentration.locator('[data-industry-strategy-cross]');
       assert.equal(await x.getAttribute('open'),null);
       await activate(x.locator(':scope > summary'));
       const note=x.locator('[role=status]');
       const checked=await p.locator('#chipsRankHealthV935 [role=status]').innerText();
       const coverage=checked.match(/(\d)／6 套已核驗；其中 (\d) 套為完整市場/);
       assert.ok(coverage,'independent official ranking gate exposes coverage');
       if(coverage[1]==='0'){
         // A genuinely absent same-session rank receipt is not a zero-candidate
         // market. Only the independently proven absent source gets this branch.
         const sourceStatus=await p.evaluate(async date=>(await fetch('./data/web-strategy-ranks/'+date+'/manifest.json',{cache:'no-store'})).status,info.date);
         assert.equal(sourceStatus,404,'unexpected rank verification failure with a same-day manifest');
         await note.filter({hasText:'同日榜單尚未核驗，不視為零入選。'}).waitFor();
         assert.equal(await x.locator(':scope > ul > li').count(),0);
         assert.equal(await x.locator('[data-industry-strategy-rows] > li').count(),0);
         const retry=x.getByRole('button',{name:'重新核對榜單'});
         await retry.waitFor({state:'visible'});
         await activate(retry);
         await note.filter({hasText:'同日榜單尚未核驗，不視為零入選。'}).waitFor();
         industryCrossUnavailableVerified=true;
       }else{
         await note.filter({hasText:'同日榜單 '+coverage[1]+'／6 套已核驗'}).waitFor();
         assert.ok((await note.innerText()).includes(chosen));
         await sectors.selectOption({index:0});
         assert.ok((await note.innerText()).includes(await sectors.inputValue()));
         assert.equal(await x.locator(':scope > ul > li').count(),6);
         industryCrossVerified=true;
       }
     }
     if(process.env.V935_REQUIRE_SECTOR_CAP==='1'&&info.date==='2026-12-04'){
       const m=JSON.parse(fs.readFileSync(path.join(site,'data/chips/manifest.json')));
       const asset=JSON.parse(fs.readFileSync(path.join(site,'data/chips',m.files.institution.path)));
       const full=asset.sectorCap?.rows.find(r=>r.largest?.code==='2330')??asset.sectorCap?.rows.find(r=>r.largest);
       // The issuer databases publish their own latest sessions and may be
       // newer than this verified replay. Always exercise the button: keep the
       // positive data/link assertions, and separately verify fail-closed UI
       // when the published artifact cannot support a complete industry.
       if(full)await sectors.selectOption(full.name);
       await activate(concentration.getByRole('button',{name:'核對市值最大股'}));
       const note=concentration.locator('[data-sector-cap]');
       if(full){
         await note.filter({hasText:/估算普通股市值最大.*拿掉後/}).waitFor();
         assert.ok((await note.innerText()).includes(full.largest.code));
         const stock=note.locator('a[data-chips-stock-link]');
         assert.equal(await stock.count(),1);
         assert.equal(new URL(await stock.getAttribute('href'),base).searchParams.get('stock'),full.largest.code);
         assert.equal(await note.locator('a:not([data-chips-stock-link])').count(),2,'both official source links preserved');
         sectorCapVerified=true;
       }else{
         const noData=asset.sectorCap ? /市值資料(?:核對|尚未核驗).*不能確定最大股或重新計算/ :
           /同日市值尚未核驗，不(?:用成交量或最大買超股替代|使用其他日期股數)/;
         await note.filter({hasText:noData}).waitFor();
         assert.equal(await note.locator('a').count(),0,'unverified data cannot expose a largest stock');
         assert.doesNotMatch(await note.innerText(),/估算普通股市值最大：|拿掉後近 5 日估算淨額/);
         sectorCapUnavailableVerified=true;
       }
       assert.ok(sectorCapVerified||sectorCapUnavailableVerified);
     }
     await activate(concSummary);
     const periodic=p.locator('#chipsPeriodicV935');await periodic.locator('summary').filter({hasText:'期間切換'}).click();
     await p.waitForSelector('#chipsPeriodSelectV935');
     assert.equal(cohortRequests,1,'heatmap and bubble chart use one verified cohort download');
     if(process.env.V935_REQUIRE_RESONANCE==='1'){
       const res=p.locator('#chipsResonanceV935');
       await res.locator(':scope > summary').filter({hasText:'六套策略籌碼共振'}).waitFor();
       assert.equal(await res.getAttribute('open'),null);
       await activate(res.locator(':scope > summary'));
       const resNote=res.locator('[role=status]');
       await p.waitForFunction(()=>document.querySelector('#chipsResonanceV935 [role=status]')?.textContent.includes('同日榜單核驗'));
       assert.ok((await resNote.innerText()).includes(info.date));
       const verified=await p.locator('#chipsRankHealthV935 [role=status]').innerText();
       const match=verified.match(/(\d)／6 套已核驗；其中 (\d) 套為完整市場/);
       assert.ok(match,'independent health control exposes coverage');
       if(info.date==='2026-12-04')assert.deepEqual(match.slice(1),['6','2']);
       assert.ok((await resNote.innerText()).includes('同日榜單核驗 '+match[1]+'／6 套，其中 '+match[2]+' 套為完整市場'));
       assert.equal(await res.locator('ul > li').count(),6);
       assert.match(await res.innerText(),/觀察名單不計入/);
       assert.match(await res.innerText(),/多套入選也不是上漲機率/);
       assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'resonance must not overflow');
       await activate(res.locator(':scope > summary'));
       resonanceVerified=true;
     }

     assert.equal(cohortRequests,1,'strategy resonance also reuses the stock cohort');
     for(const n of [1,3,5,10,20]){
       await p.locator('#chipsPeriodSelectV935').selectOption(String(n));
       assert.match(await p.locator('#chipsPeriodAxesV935').innerText(),new RegExp('近 '+n+' 日'));
       assert.equal(await periodic.locator('[data-period-bubble]').count(),info.sectors);
     }
     assert.match(await p.locator('#chipsPeriodAxesV935').innerText(),/縱軸為 0/);
     await periodic.getByRole('checkbox',{name:'顯示前日移動箭頭'}).check();
     const movement=await p.evaluate(()=>ShitouChipsUiV1.getState().sectorDoc.movement);
     const verified=Object.values(movement?.sectors||{}).filter(x=>Number.isFinite(x.firstNetYi)).length;
     assert.equal(await periodic.locator('[data-period-arrow]').count(),verified);
     assert.match(await p.locator('#chipsPeriodAxesV935').innerText(),verified?/空心圈為前一交易日/:/資料不足.*不畫箭頭/);

     const name=await periodic.locator('[data-period-bubble]').first().getAttribute('data-period-bubble');
     await periodic.getByRole('searchbox').fill(name);
     assert.equal(await periodic.locator('[data-period-bubble]').count(),1);
     await periodic.locator('[data-period-bubble]').first().press('Enter');
     assert.ok((await p.locator('#chipsPeriodDetailV935').innerText()).includes(name));
     await periodic.getByRole('button',{name:'重置圖表'}).click();
     assert.equal(await p.locator('#chipsPeriodSelectV935').inputValue(),'5');
     if(process.env.V935_REQUIRE_RELATIVE_BUBBLE==='1'){
       const units=periodic.getByLabel('資金座標');
       await units.selectOption('relative');
       const axes=periodic.locator('#chipsPeriodAxesV935'),detail=periodic.locator('#chipsPeriodDetailV935');
       await p.waitForFunction(()=>document.querySelector('#chipsPeriodAxesV935')?.textContent.includes('同母體同期官方實際成交額'));
       assert.equal(await periodic.locator('[data-period-bubble]').count(),info.sectors);
       assert.match(await detail.innerText(),/%.*百分點.*同期實際成交/);
       assert.equal(await periodic.getByRole('checkbox',{name:'顯示前日移動箭頭'}).isDisabled(),true);
       for(const n of [1,3,5,10,20]){
         await p.locator('#chipsPeriodSelectV935').selectOption(String(n));
         assert.match(await axes.innerText(),new RegExp('近 '+n+' 日'));
         assert.equal(await periodic.locator('[data-period-bubble]').count(),info.sectors);
       }
       assert.match(await axes.innerText(),/縱軸為 0/);
       await units.selectOption('amount');
       assert.match(await axes.innerText(),/累計估算淨買賣超（億元）/);
       assert.equal(await periodic.getByRole('checkbox',{name:'顯示前日移動箭頭'}).isDisabled(),false);
       assert.equal(cohortRequests,1,'relative plotting must reuse the stock cohort');
       relativeBubbleVerified=true;
     }
     if(process.env.V935_REQUIRE_SECTOR_RANKS==='1'){
       const board=p.locator('#chipsSectorRankingV935');
       assert.notEqual(await board.getAttribute('open'),null);
       await activate(board.getByRole('button',{name:'載入六種完整榜單'}));
       const menu=board.getByLabel('排行榜類型');
       const status=board.locator('[role=status]'),list=board.locator('[data-sector-ranking-results]');
       assert.equal(await menu.locator('option').count(),6);
       for(const k of ['inflow','outflow','acceleration','relative','sustained','low']){
         await menu.selectOption(k);
         assert.match(await status.innerText(),/個板塊符合/);
         assert.ok(await list.locator('li').count()<=8);
       }
       assert.match(await board.locator('[data-sector-ranking-rule]').innerText(),/近 5 日.*中位數/);
       await menu.selectOption('inflow');
       if(process.env.V935_REQUIRE_SECTOR_PRICE==='1'){
         assert.match(await list.innerText(),/【相對大盤】.*加權指數.*個百分點/);
         sectorPriceVerified=true;
       }
       assert.match(await list.innerText(),/站上月線 \d+(?:\.\d+)?%/);
       await board.getByLabel('顯示完整榜單').selectOption('all');
       const expected=parseInt((await status.innerText()).match(/(\d+) 個板塊符合/)[1],10);
       assert.equal(await list.locator('li').count(),expected);
       await board.getByLabel('排行統計期間').selectOption('20');
       assert.match(await list.innerText(),/20 日/);
       assert.equal(cohortRequests,1,'sector ranks reuse already verified shared data');
       sectorRanksVerified=true;
     }
     if(process.env.V935_REQUIRE_RISK==='1'){
       const risk=p.locator('#chipsRiskV935');
       assert.equal(await risk.getAttribute('open'),null);
       await activate(risk.locator(':scope > summary'));
       await p.waitForFunction(()=>document.querySelectorAll('#chipsRiskV935 [data-risk-rule]').length===7);
       const status=await risk.locator('[role=status]').innerText();
       assert.ok(status.includes(info.date));
       assert.match(status,/實驗性規則，尚未完成歷史驗證/);
       for(const key of ['late','divergence','stall','concentration','recovery','margin','falseBreak']){
         const r=risk.locator('[data-risk-rule="'+key+'"]');
         await activate(r.locator(':scope > summary'));
         if(key==='margin'&&process.env.V935_REQUIRE_CREDIT==='1'){
           const credit=await r.innerText();
           assert.match(credit,/融資餘額增加至少 10% 且至少 100 張/);
           assert.ok(credit.includes(info.date));
           assert.match(credit,/完整配對|沒有觸發/);
           creditVerified=true;
         }else if(key==='falseBreak'&&process.env.V935_REQUIRE_FALSE_BREAK==='1'){
           const body=await r.innerText();const coverage=body.match(/可判斷 (\d+)／(\d+) 檔.*調整排除.*資料不足/s);
           assert.ok(coverage);if(info.date==='2026-12-04')assert.ok(Number(coverage[1])>0,'known official prior reports must not be treated as all unavailable');
           assert.ok(body.includes(info.date));assert.match(body,/1.2 倍.*不是看到影線/s);falseBreakVerified=true;
         }else assert.match(await r.innerText(),['margin','falseBreak'].includes(key)?/資料不足/:/觸發|沒有觸發/);
         if(key==='stall')assert.match(await r.innerText(),/量比.*倍|沒有觸發/);
         await activate(r.locator(':scope > summary'));
       }
       assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
       await activate(risk.locator(':scope > summary'));
       riskVerified=true;
     }
     if(process.env.V935_REQUIRE_WATCH==='1'){
       const watch=p.locator('#chipsWatchV935');
       assert.equal(await watch.getAttribute('open'),null);
       await activate(watch.locator(':scope > summary'));
       await p.waitForFunction(()=>document.querySelectorAll('#chipsWatchV935 [data-watch-group]').length===5);
       assert.ok((await watch.locator('[role=status]').innerText()).includes(info.date));
       assert.match(await watch.innerText(),/不取代六套選股榜單/);
       for(const k of ['strong','recovery','hot','warning','fade']){
         const group=watch.locator('[data-watch-group="'+k+'"]');
         await activate(group.locator(':scope > summary'));
         const actual=await group.locator(':scope > ol > li').count();
         assert.ok(actual<=8);
         assert.match(await group.innerText(),actual?/估算淨額.*後續觀察/s:/目前無符合條件股票/);
         const full=group.locator(':scope > details');
         if(await full.count()){
           await activate(full.locator('summary'));
           await p.waitForFunction(k=>document.querySelectorAll('#chipsWatchV935 [data-watch-group="'+k+'"] > details li').length>8,k);
         }
         await activate(group.locator(':scope > summary'));
       }
       assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
       await activate(watch.locator(':scope > summary'));
       watchVerified=true;
     }
     if(process.env.V935_REQUIRE_QUALITY==='1'){
       const quality=p.locator('#chipsQualityV935');
       assert.equal(await quality.getAttribute('open'),null);
       await activate(quality.locator(':scope > summary'));
       const status=quality.locator('[role=status]');
       const fetchButton=quality.getByRole('button',{name:'核對此產業個股'});
       await fetchButton.waitFor();
       assert.match(await status.innerText(),/尚未完成歷史回測/);
       assert.equal(await quality.locator('svg').count(),0,'stock data is loaded only on selection');
       assert.match(await quality.innerText(),/評分不是上漲機率/);
       await activate(fetchButton);
       await quality.locator('[data-quality-score]').waitFor();
       assert.equal(await quality.locator('ol > li').count(),6);
       assert.equal(await quality.locator('svg polygon').count(),5);
       const options=quality.getByLabel('雷達個股').locator('option');
       if(await options.count()>1){
         const code=await options.nth(1).getAttribute('value');
         await quality.getByLabel('雷達個股').selectOption(code);
         assert.ok((await quality.locator('[data-quality-score]').innerText()).includes(code));
       }
       assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
       await activate(quality.locator(':scope > summary'));
       qualityVerified=true;
     }
     await periodic.locator('summary').filter({hasText:'期間切換'}).click();
   }
   await p.locator('#chipsHealthV935 summary').click();
   assert.equal(await p.locator('#chipsHealthV935').getAttribute('open'),null);
   assert.match(await p.locator('#chipsBubbleToolbar').innerText(),/非實際成交金額/);assert.doesNotMatch(await p.locator('#chipsBubbleToolbar').innerText(),/候選研究資料/);
   await p.locator('[data-bmode="all"]').click();assert.equal(await p.locator('.chips-bubble-node').count(),info.sectors);
   const geometry=await p.locator('.chips-bubble-node circle').evaluateAll(nodes=>nodes.map(n=>({x:+n.getAttribute('cx'),y:+n.getAttribute('cy'),r:+n.getAttribute('r')})));
   assert.equal(geometry.length,info.sectors,'every bubble must have measurable geometry');const overlap=geometry.flatMap((a,i)=>geometry.slice(i+1).filter(b=>Math.hypot(a.x-b.x,a.y-b.y)<a.r+b.r-1));assert.equal(overlap.length,0,'bubble circles overlap');
   await p.locator('[data-quad="accelerate"]').click();const count=await p.locator('.chips-bubble-node').count();assert.ok(count>0&&count<info.sectors);await p.locator('#chipsResetFilter').click();assert.equal(await p.locator('.chips-bubble-node').count(),info.sectors);
   const snapshot=await p.evaluate(async()=>{
     const r=await fetch('./data/research/manifest.json');
     if(!r.ok)throw Error('Current research manifest returned HTTP '+r.status);
     return r.json();
   });
   assert.equal(snapshot.verified,true);
   assert.match(snapshot.date,/^\d{4}-\d{2}-\d{2}$/);
   assert.match(info.date,/^\d{4}-\d{2}-\d{2}$/);
   const sectorCodes=await p.evaluate(()=>{
     const d=ShitouChipsUiV1.getState().sectorDoc;
     return Object.values(d.topStocks).flat().map(row=>row.code);
   });
   const code=sectorCodes.find(code=>/^\d{4}$/.test(code)&&fs.existsSync(path.join(root,'data/research',info.date,code+'.json')));
   assert.ok(code,'need an actual archived report from the chips release date');
   const showStock=raw=>p.evaluate(raw=>{
     const code=String(raw.stock||raw.code);
     globalThis.shitouGetLastReportV82=()=>raw;
     document.getElementById('stockInput').value=raw.name+'｜'+code;
     document.getElementById('result').style.display='block';
     ShitouWorkspaceV831.select('stock');ShitouWorkspaceV831.renderSummary();
     document.getElementById('result').appendChild(document.createElement('div'));
   },raw);
   if(snapshot.date!==info.date){
     // Actual Pages behavior: the old chip date need not be present in the deployed
     // individual price folder. Current stock reports must show a date mismatch, not old chips.
     const entry=snapshot.stocks[code]?.ready===true?snapshot.stocks[code]:Object.values(snapshot.stocks).find(e=>e.ready===true&&/^\d{4}$/.test(e.code));
     assert.ok(entry&&entry.path===snapshot.date+'/'+entry.code+'.json');
     const current=await p.evaluate(async entry=>{
       const r=await fetch('./data/research/'+entry.path);
       if(!r.ok)throw Error('Current stock '+entry.path+' returned HTTP '+r.status);
       return r.json();
     },entry);
     await showStock(current);
     await p.locator('#stockChipsCardV90 .chips-error').waitFor({state:'visible'});
     assert.match(await p.locator('#stockChipsCardV90').innerText(),/個股分析與籌碼日期不一致/);
     assert.equal(await p.locator('#stockChipsCardV90 .stock-chips-svg').count(),0);
   }
   // Separately run the successful same-date renderer against real historical data
   // from the checkout, even when Pages has pruned that date from its HTTP assets.
   const historical=JSON.parse(fs.readFileSync(path.join(root,'data/research',info.date,code+'.json'),'utf8'));
   assert.equal(historical.closeDate,info.date);assert.equal(String(historical.stock),code);
   if(snapshot.date===info.date){
     const status=await p.evaluate(async({date,code})=>(await fetch('./data/research/'+date+'/'+code+'.json')).status,{date:info.date,code});
     assert.equal(status,200,'current same-session report must be present on Pages');
   }
   await showStock(historical);
   await p.waitForSelector('#stockChipsCardV90 .stock-chips-svg');assert.match(await p.locator('#stockChipsCardV90').innerText(),new RegExp(code));assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),true);assert.equal(await p.locator('.stock-chips-svg rect').count(),20);await p.locator('[data-sc-series="foreign"]').click();
   const canonical=await p.locator('#stockInput').inputValue(),otherCode=code==='2330'?'2317':'2330';
   await p.locator('#stockInput').fill(otherCode);await p.waitForFunction(()=>document.getElementById('stockChipsInlineHostV930').hidden);await p.locator('#stockInput').fill(canonical);await p.waitForSelector('#stockChipsCardV90 .stock-chips-svg');
   await p.evaluate(()=>ShitouWorkspaceV831.openReport('full'));await p.waitForFunction(()=>document.getElementById('stockChipsCardV90')?.parentElement?.id==='result');assert.equal(await p.locator('#stockChipsCardV90').isVisible(),true);await p.evaluate(()=>ShitouWorkspaceV831.closeReport());await p.waitForFunction(()=>document.getElementById('stockChipsCardV90')?.parentElement?.id==='stockChipsInlineHostV930');
   await p.evaluate(otherCode=>{const input=document.getElementById('stockInput');input.value=otherCode;input.dispatchEvent(new Event('input'));},otherCode);assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),false);await p.evaluate(code=>{const input=document.getElementById('stockInput');input.value=code;input.dispatchEvent(new Event('input'));},code);assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),true);
   await p.screenshot({path:path.join(out,'stock-chips-'+width+'.png'),fullPage:false});await p.evaluate(()=>ShitouWorkspaceV831.select('filters','chips'));assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),false);await p.screenshot({path:path.join(out,'sector-'+width+'.png'),fullPage:false});
   if(width===428){await p.locator('#chipsImage930').click();await p.waitForFunction(()=>document.getElementById('imagePreviewImg')?.naturalWidth===1284&&!document.getElementById('imageShareButton')?.disabled);await p.screenshot({path:path.join(out,'chips-image-preview.png')});const download=p.waitForEvent('download',{timeout:12000}).catch(()=>null);await p.locator('#imageDownloadLink').click();const file=await download;if(!file){console.log('CHIPS_DOWNLOAD_FAILED',await p.evaluate(()=>({url:location.href,link:document.getElementById('imageDownloadLink').outerHTML,note:document.getElementById('imagePreviewNote').textContent,modal:document.getElementById('imagePreviewModal').className})));throw Error('Download click did not produce a file');}await file.saveAs(path.join(out,'sector-report.png'));const bytes=fs.readFileSync(path.join(out,'sector-report.png'));assert.equal(bytes.readUInt32BE(16),1284);assert.ok(bytes.length>15000);await p.locator('#imageShareButton').click();const shares=await p.evaluate(()=>chipsShareCalls);assert.equal(shares.length,1);assert.deepEqual(shares[0].keys,['files']);assert.ok(shares[0].files.every(f=>f.size>0&&/^image\//.test(f.type)));await p.locator('#imagePreviewModal .image-modal-close').click();}
   if(width<=428){assert.deepEqual(await p.locator('#mobileBottomDockV90 [data-mdock] span').allTextContents(),['大盤','個股','籌碼','策略']);assert.equal(await p.locator('.up-nav').isVisible(),false);}
   if(width===428&&process.env.V935_REQUIRE_REPORTS==='1'){
     const box=p.locator('#chipsReportsV935');
     await activate(box.locator(':scope > summary'));
     for(const kind of ['overview','bubble','heat','stock','watch']){
       await box.getByLabel('籌碼報告類型').selectOption(kind);
       await activate(box.getByRole('button',{name:'產生 PNG 報告'}));
       await p.waitForFunction(()=>document.getElementById('imagePreviewImg')?.naturalWidth===1284&&!document.getElementById('imageShareButton')?.disabled);
       const fileEvent=p.waitForEvent('download',{timeout:12000});
       await p.locator('#imageDownloadLink').click();
       const file=await fileEvent,f=path.join(out,'v935-'+kind+'.png');
       assert.match(file.suggestedFilename(),/浮水印.*png/);
       await file.saveAs(f);const bytes=fs.readFileSync(f);
       assert.equal(bytes.readUInt32BE(16),1284);assert.ok(bytes.readUInt32BE(20)>350&&bytes.length>15000);
       if(kind==='overview')await p.locator('#imageShareButton').click();
       await activate(p.locator('#imagePreviewModal .image-modal-close'));
       const text=await box.getByRole('link',{name:/LINE 分享文字/}).getAttribute('href');
       const caption=new URL(text).searchParams.get('text');
       assert.ok(caption.includes(info.date)&&caption.includes('部分市場核驗')&&caption.includes('V9.35'));
     }
     assert.equal((await p.evaluate(()=>chipsShareCalls)).length,2);
     reportsVerified=true;
   }
   assert.deepEqual(errors,[]);results.push({engine,width,...info,stock:code,allSectors:info.sectors,noBubbleOverlap:true,relativeVerified,institutionVerified,institutionStockVerified,ma20BreadthVerified,industryCrossVerified,industryCrossUnavailableVerified,sectorCapVerified,sectorCapUnavailableVerified,stockRelativeVerified,sentimentVerified,sentimentCoverageUnavailableVerified,resonanceVerified,relativeBubbleVerified,sentimentHistoryVerified,sectorRanksVerified,sectorPriceVerified,riskVerified,watchVerified,qualityVerified,reportsVerified,creditVerified,holdersVerified,borrowVerified,falseBreakVerified});await p.close();
  }
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({site:base,packaged:fs.existsSync(path.join(site,'frontend-v924-manifest.json')),results},null,2));console.log('V930_CHIPS_PRODUCTION_PASS '+JSON.stringify(results));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
