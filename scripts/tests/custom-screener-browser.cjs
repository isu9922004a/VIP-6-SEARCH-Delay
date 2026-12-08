// Exercise the actual site and 12/7-style verified archive, with a controlled post-close clock.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
const archive=process.argv[2];if(!archive)throw Error('Pass a freshly validated custom screener archive.');
const candidate=JSON.parse(fs.readFileSync(archive,'utf8'));
const market=JSON.parse(fs.readFileSync(path.join(root,'data/market/latest.json'),'utf8'));
assert.equal(candidate.date,market.tradeDateIso);
const server=http.createServer((req,res)=>{
 let file;
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  file=pathname==='/data/custom-screener/latest.json'?archive:path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(file!==archive&&!file.startsWith(root+path.sep))throw Error('outside');
  res.setHeader('Content-Type',{'.html':'text/html; charset=UTF-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'}[path.extname(file)]||'application/octet-stream');
  const rs=fs.createReadStream(file);rs.on('error',()=>{res.statusCode=404;res.end();});rs.pipe(res);
 }catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN, args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.clock.setFixedTime(new Date(candidate.date+'T17:30:00+08:00'));
  await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.getElementById('custom-screener')&&window.ShitouWorkspaceV831?.select);
  const host=page.locator('#custom-screener');assert.equal(await host.isVisible(),false);
  await page.evaluate(()=>ShitouWorkspaceV831.select('filters','momentum'));
  await host.locator(':scope > summary').click();
  await host.getByRole('button',{name:/突破月季線/}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('#custom-screener .cs-pills button').disabled);
  assert.match(await host.locator(':scope > summary').innerText(),/自訂濾網（2 策略）/);
  assert.equal(await host.locator('.cs-pills button').count(),2);
  assert.deepEqual((await host.locator('.cs-pills button').allTextContents()).map(t=>t.split(' · ')[0]),['突破月季線','糾結突破']);
  const {STRATEGIES,evaluateStrategy}=await import('../../custom-screener-strategies.mjs');
  const candidates=candidate.rows.filter(r=>evaluateStrategy(STRATEGIES[0].id,r).matched);
  assert.match(await host.locator('.cs-status').innerText(),new RegExp(candidates.length+' 檔命中'));
  await host.getByRole('combobox',{name:'結果排序'}).selectOption('turnover');
  if(candidates.length){
   const row=host.locator('.cs-row').first();
   const code=await row.getAttribute('data-stock-jump-v940');
   await row.click();await page.waitForURL(u=>u.searchParams.get('stock')===code);
   assert.ok((await page.locator('#stockInput').inputValue()).endsWith(code));
   await page.evaluate(()=>ShitouWorkspaceV831.select('filters','momentum'));
  }
  await host.getByRole('button',{name:/糾結突破/}).click();
  const tangled=candidate.rows.filter(r=>evaluateStrategy('tangled_ma_breakout',r).matched);
  assert.match(await host.locator('.cs-status').innerText(),new RegExp(tangled.length+' 檔命中'));
  assert.doesNotMatch(await host.innerText(),/法人代理|缺分點/);
  assert.equal(await host.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  const legacy=page.locator('#momentumScanButton');assert.equal(await legacy.count(),1);
  console.log('CUSTOM_SCREENER_MOBILE OK',candidate.date,candidates.length);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
