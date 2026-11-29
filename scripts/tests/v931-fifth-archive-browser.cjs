'use strict';
// Replay actual official records produced by the same candidate's full-market audit.
// This is an export and navigation acceptance test, not an independent live scan.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]),market=require('../../data/market/latest.json'),rank=JSON.parse(fs.readFileSync(path.join(out,'rank-archive.json'))),{records}=JSON.parse(fs.readFileSync(path.join(out,'results.json')));
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});const evidence=[];try{
 for(const width of [428,1280]){
  const page=await browser.newPage({viewport:{width,height:926},isMobile:width===428,hasTouch:width===428,acceptDownloads:true});
  try{
   await page.clock.setFixedTime(new Date(market.tradeDateIso+'T14:00:00Z'));
   await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='https://fifth-archive.test')return route.abort();const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});return route.fulfill({contentType:/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/json',body:fs.readFileSync(file)});});
   await page.goto('https://fifth-archive.test/',{waitUntil:'load'});await page.waitForFunction(()=>globalThis.ShitouWorkspaceV831&&globalThis.ShitouLowBaseUIV929&&globalThis.ShitouLowBaseScannerV929);
   const actual=await page.evaluate(({market,records})=>{
    const D=ShitouSelectionDataV2,S=ShitouLowBaseScannerV929,meta={total:market.rows.length,targetTradeDate:market.tradeDateIso,completedTradeDate:market.tradeDateIso,expectedTradeDate:market.tradeDateIso,twseQuoteDate:market.tradeDateIso,tpexQuoteDate:market.tradeDateIso,marketCoverageReady:market.marketCoverageReady===true||market.coverage?.marketCoverageReady===true,industryCoverageReady:true,snapshotTimelinessReady:true,snapshotContentSha256:market.contentSha256},bundle={map:new Map(market.rows.map(q=>[String(q.code),q])),snapshotRows:market.rows.length,meta};
    D.reset();D.bind(bundle);ShitouWorkspaceV831.select('filters','lowbase');
    const scan=S.finish(S.pool(bundle),records,false);ShitouLowBaseUIV929.render(scan);
    window.__fifthShares=[];Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async p=>window.__fifthShares.push(p.files.map(f=>({size:f.size,type:f.type,name:f.name})))});
    return {date:scan.date,top8:scan.top8.map(c=>c.code),complete:scan.fullMarketCertified,errors:scan.errors,zero:scan.zeroConfirmed};
   },{market,records});
   assert.equal(actual.date,rank.date);assert.deepEqual(actual.top8,rank.top8);assert.equal(actual.complete,rank.complete);assert.equal(actual.zero,rank.zeroConfirmed);assert.equal(actual.errors,rank.unavailable);
   assert.equal(await page.locator('#lowBasePanel').isVisible(),true);assert.match(await page.locator('#lowBaseResult').innerText(),/⑤ 帶量突破20日均線/);
   for(const code of rank.top8)assert.ok((await page.locator('#lowBaseResult').innerText()).includes(code));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(rank.top8.length){
    let cleanPng;
    for(const [id,marked] of [['lowBaseImage',false],['lowBaseMarkedImage',true]]){
     const button=page.locator('#'+id);
     if(marked&&!await button.isVisible()){
      const more=page.locator('#lowBaseReportPanel').getByRole('button',{name:/更多匯出選項/});
      await more.click();
      await page.locator('#lowBaseReportPanel').getByRole('button',{name:/收合匯出選項/,expanded:true}).waitFor();
     }
     await button.click();
     await page.waitForFunction(()=>{const i=document.getElementById('imagePreviewImg'),a=document.getElementById('imageDownloadLink'),s=document.getElementById('imageShareButton');return i?.complete&&i.naturalWidth===1284&&i.naturalHeight>0&&a?.getAttribute('href')?.startsWith('blob:')&&s&&!s.disabled&&ShitouImageShareV1.getState()?.files?.length>0;},null,{timeout:45000});
     const info=await page.locator('#imagePreviewImg').evaluate(async i=>{await i.decode();return {width:i.naturalWidth,height:i.naturalHeight};});
     const pending=page.waitForEvent('download');await page.locator('#imageDownloadLink').click();const download=await pending,file=path.join(out,'fifth-'+width+'-'+(marked?'marked':'clean')+'.png');await download.saveAs(file);
     const png=fs.readFileSync(file);assert.equal(png.readUInt32BE(0),0x89504e47);assert.equal(png.readUInt32BE(16),info.width);assert.equal(png.readUInt32BE(20),info.height);
     if(marked)assert.equal(png.equals(cleanPng),false,'watermarked download must differ from clean PNG');else cleanPng=png;
     const before=await page.evaluate(()=>window.__fifthShares.length);await page.locator('#imageShareButton').click();await page.waitForFunction(n=>window.__fifthShares.length===n+1,before);const shares=await page.evaluate(()=>window.__fifthShares.at(-1));assert.equal(shares.length,1);assert.ok(shares[0].size>1000);
     evidence.push({width,marked,info,share:shares[0],top8:actual.top8});await page.locator('.image-modal-close').click();
    }
   }else assert.equal(await page.locator('#lowBaseImage').isDisabled(),true);
  }finally{await page.close();}
 }
 fs.writeFileSync(path.join(out,'fifth-browser.json'),JSON.stringify({date:rank.date,complete:rank.complete,evidence},null,2));console.log('V931_FIFTH_BROWSER_PASS '+JSON.stringify({date:rank.date,evidence}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
