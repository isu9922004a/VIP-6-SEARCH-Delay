// Exercise the actual site and 12/7-style verified archive, with a controlled post-close clock.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
const archive=process.argv[2];if(!archive)throw Error('Pass a freshly validated custom screener archive.');
const candidate=JSON.parse(fs.readFileSync(archive,'utf8'));
const market=JSON.parse(fs.readFileSync(path.join(root,'data/market/latest.json'),'utf8'));
assert.equal(candidate.date,market.tradeDateIso);
let liquidity;
const server=http.createServer((req,res)=>{
 let file;
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(pathname==='/data/strategy-liquidity/latest.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(liquidity));}
  file=pathname==='/data/custom-screener/latest.json'?archive:path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(file!==archive&&!file.startsWith(root+path.sep))throw Error('outside');
  res.setHeader('Content-Type',{'.html':'text/html; charset=UTF-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'}[path.extname(file)]||'application/octet-stream');
  const rs=fs.createReadStream(file);rs.on('error',()=>{res.statusCode=404;res.end();});rs.pipe(res);
 }catch{res.writeHead(404).end();}
});
(async()=>{
 liquidity=await require('../fixtures/liquidity-v957-ui.cjs').currentLiquidity(root,market);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN, args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.clock.setFixedTime(new Date(candidate.date+'T17:30:00+08:00'));
  await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.getElementById('custom-screener')&&window.ShitouWorkspaceV831?.select);
  const host=page.locator('#custom-screener'),sheet=page.locator('#mobileStrategySheetV90');
  const dock=page.locator('[data-mdock="strategies"]');
  assert.equal(await host.isVisible(),false);
  const choose=async name=>{
   await dock.click();
   await sheet.getByRole('button',{name:name+'（多）',exact:true}).click();
   await sheet.waitFor({state:'hidden'});
   await host.getByRole('heading',{name:name+'（多）',exact:true}).waitFor();
   assert.equal(await dock.getAttribute('aria-current'),'page');
  };
  await dock.click();
  assert.deepEqual(await sheet.locator('[data-msheet-filter]').evaluateAll(buttons=>buttons.map(b=>b.dataset.msheetFilter)),
   ['momentum','daytrade','strong','mainforce','lowbase','macdplus','custom-breakout-ma','custom-tangled-ma','custom-sara']);
  await sheet.getByRole('button',{name:/主升段/}).click();
  assert.equal(await host.isVisible(),false);
  const legacy=page.locator('#momentumScanButton');assert.equal(await legacy.isVisible(),true);
  await choose('突破月季線');
  assert.equal(await legacy.isVisible(),false);
  const {evaluateStrategy}=await import('../../custom-screener-strategies.mjs');
  const waitCount=async id=>{
   const rows=candidate.rows.filter(r=>liquidity.records[r.code]?.swing.pass&&evaluateStrategy(id,r).matched);
   await host.getByText(new RegExp(rows.length+' 檔命中')).waitFor();
   return rows;
  };
  async function imageReport(label,mode='前 8 檔排名圖片'){
   const tools=host.locator('.ranking-tools');
   assert.equal(await tools.evaluate(el=>el.open),false);
   await tools.locator('summary').tap();
   await tools.getByRole('button',{name:mode}).tap();
   const dialog=page.getByRole('dialog',{name:'策略排名圖片預覽'});
   const image=dialog.getByRole('img');
   await dialog.getByText(/第 1\/\d+ 頁｜在 iPhone 分享選單選 LINE。/).waitFor();
   await image.evaluate(img=>img.decode());
   assert.deepEqual(await image.evaluate(img=>[img.naturalWidth,img.naturalHeight]),[1284,2778]);
   const pixels=await image.evaluate(img=>{
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    c.width=100;c.height=255;ctx.drawImage(img,0,0);
    // Sample the solid teal strip, not the antialiased title text.
    return [Array.from(ctx.getImageData(99,7,1,1).data),Array.from(ctx.getImageData(100-1,228,1,1).data)];
   });
   assert.deepEqual(pixels,[[0,104,95,255],[255,255,255,255]],'main-site canvas theme must not recolor the PNG');
   const grab=page.waitForEvent('download');
   await dialog.getByRole('link',{name:'儲存 PNG'}).click();
   const png=await grab;
   assert.ok(png.suggestedFilename().includes(label));
   const pngBytes=fs.readFileSync(await png.path());
   assert.deepEqual([pngBytes.readUInt32BE(16),pngBytes.readUInt32BE(20)],[1284,2778]);
   if(process.env.CUSTOM_RANKING_PREVIEW_DIR)await png.saveAs(path.join(process.env.CUSTOM_RANKING_PREVIEW_DIR,label+'.png'));
   await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true}));
   await dialog.getByRole('button',{name:'分享到 LINE'}).click();
   await dialog.getByText(/先儲存 PNG，再到 LINE 傳送/).waitFor();
   await dialog.getByRole('button',{name:'關閉'}).click();
   await dialog.waitFor({state:'hidden'});
  }
  const candidates=await waitCount('breakout_ma20_ma60');
  await host.getByRole('combobox',{name:'結果排序'}).selectOption('turnover');
  await imageReport('突破月季線');
  if(candidates.length){
   const row=host.locator('.cs-row').first();
   assert.equal(await row.getAttribute('data-stock-jump-v940'),[...candidates].sort((a,b)=>(b.turnover??-Infinity)-(a.turnover??-Infinity)||a.code.localeCompare(b.code))[0].code);
   const code=await row.getAttribute('data-stock-jump-v940');
   await row.click();await page.waitForURL(u=>u.searchParams.get('stock')===code);
   assert.ok((await page.locator('#stockInput').inputValue()).endsWith(code));
  }
  await choose('糾結突破');
  await waitCount('tangled_ma_breakout');
  await imageReport('糾結突破','全部候選排名圖片');
  assert.doesNotMatch(await host.innerText(),/法人代理|缺分點/);
  assert.equal(await host.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  const {build}=await import('../build-pattern-v948.mjs');
  const {saraRanking}=await import('../../sara-ranking-v949.mjs');
  const snapshot=build(root),board=saraRanking(snapshot,market,candidate.date);
  await page.route('**/data/pattern-v948.json',r=>r.fulfill({json:snapshot}));
  await choose('沙拉型態');
  await host.locator('.sara-group').first().waitFor();
  for(const [i,g] of board.groups.entries()){
   const section=host.locator('.sara-group').nth(i);
   assert.deepEqual(await section.locator('.sara-row').evaluateAll(items=>items.map(x=>x.dataset.stockJumpV940)),g.rows.map(x=>x.code));
   await section.getByRole('button',{name:g.grade+' 級圖片報告'}).click();
   const dialog=page.getByRole('dialog');
   const pages=Math.max(1,Math.ceil(g.rows.length/8));
   for(let pageNum=1;pageNum<=pages;pageNum++){
    if(pageNum>1)await dialog.getByRole('button',{name:'下一頁'}).click();
    await dialog.getByText('第 '+pageNum+'/'+pages+' 頁｜在 iPhone 分享選單選 LINE。',{exact:true}).waitFor();
    assert.deepEqual(await dialog.getByRole('img').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]}),[1284,2778]);
   }
   await dialog.getByRole('button',{name:'關閉'}).click();
   await dialog.waitFor({state:'hidden'});
  }
  await choose('糾結突破');
  await waitCount('tangled_ma_breakout');
  assert.equal(await host.locator('.sara-panel').isVisible(),false);
  console.log('CUSTOM_SCREENER_MOBILE OK',candidate.date,candidates.length);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());

