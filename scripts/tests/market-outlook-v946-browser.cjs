'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const root = path.resolve(__dirname, '../..');
const types = {'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'};
const ids = ['marketLifeReportButton','marketMagicKlineReportButton','marketSimpleAnalysisButton','marketSimpleAnalysisWatermarkButton','waveMarketCleanButton','waveMarketMarkedButton','futureMarketCleanButton'];
const server = http.createServer((req,res) => {
  const file = path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if (!file.startsWith(root+path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file,(err,body) => err ? res.writeHead(404).end() : res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(body));
});
(async () => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true});
    for (const width of [390,1280]) {
      const page = await browser.newPage({viewport:{width,height:850},hasTouch:width===390,isMobile:width===390});
      const errors = [];
      page.on('pageerror',error => errors.push(error.message));
      await page.goto('http://127.0.0.1:'+server.address().port+'/market-outlook.html');
      await page.locator('.mo-hero-actions #marketTechnicalLabels936').waitFor();
      await page.locator('input[data-market-reports-watermark]').waitFor();
      assert.match(await page.title(),/V9\.47/);
      assert.equal(await page.locator('header .tag').innerText(),'V9.47');
      for (const id of ids) assert.equal(await page.locator('#'+id).count(),1,id);
      for (const light of [true,false]) {
        if (!light) await page.locator('#marioThemeToggle').click();
        const layout = await page.evaluate(ids => {
          const rect = node => { const r=node.getBoundingClientRect(); return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}; };
          return {
            viewport: innerWidth, scroll: document.documentElement.scrollWidth, position:getComputedStyle(document.querySelector('header')).position,
            toggle:getComputedStyle(document.getElementById('marioThemeToggle')).position,
            background:getComputedStyle(document.body).backgroundColor, numeric:getComputedStyle(document.body).fontVariantNumeric,
            reports:ids.map(id => rect(document.getElementById(id))), nav:[...document.querySelectorAll('header nav > *')].map(rect),
          };
        }, ids);
        assert.equal(layout.scroll,layout.viewport);
        assert.equal(layout.position,'sticky'); assert.equal(layout.toggle,'static'); assert.equal(layout.numeric,'tabular-nums');
        assert.equal(layout.background,light?'rgb(241, 245, 250)':'rgb(11, 17, 30)');
        for (const group of [layout.nav,layout.reports]) {
          for (let i=0;i<group.length;i++) for (const b of group.slice(i+1)) {
            const a=group[i];
            assert.ok(a.right<=b.x+.1 || b.right<=a.x+.1 || a.bottom<=b.y+.1 || b.bottom<=a.y+.1,'controls overlap at '+width);
          }
          for (const box of group) assert.ok(box.x>=0 && box.right<=width && box.right>box.x,'control clipped at '+width);
        }
        assert.equal(new Set(layout.reports.slice(0,4).map(b=>Math.round(b.x))).size,width===390?2:4);
      }
      await page.locator('.mo-export-disclosure > summary').click();
      assert.equal(await page.locator('#'+ids[0]).isVisible(),false);
      await page.locator('#marketTechnicalLabels936').click();
      assert.equal(await page.locator('#marketTechnicalPanel936').isVisible(),true);
      await page.locator('#marketTechnicalLabels936').click();
      await page.locator('.mo-export-disclosure > summary').click();
      assert.equal(await page.locator('#'+ids[0]).isVisible(),true);
      const watermark = page.locator('input[data-market-reports-watermark]');
      await watermark.check(); assert.equal(await watermark.isChecked(),true);
      await watermark.uncheck(); assert.equal(await watermark.isChecked(),false);
      const wave = page.locator('input[data-elliott-toggle]');
      const initial = await wave.isChecked();
      await wave.setChecked(!initial);
      assert.equal(await page.evaluate(()=>globalThis.ShitouElliottVisual.enabled()),!initial);
      await wave.setChecked(initial);
      const refresh=page.locator('#market-refresh');
      await refresh.click();
      await page.locator('#market-source').filter({hasNotText:'尚未載入'}).waitFor({timeout:12000});
      const summary=page.locator('#market-engulf-range summary');
      await summary.click();
      assert.equal(await summary.locator('..').getAttribute('open'),'');
      if (width === 390) {
        const result = [];
        for (const id of ids) {
          await page.locator('#'+id).click();
          const dialog=page.locator('#simpleMarketReportDialog[open], #imagePreviewModal.show');
          const reportStatus=page.locator('#simpleMarketReportStatus,#marketLifeReportStatus,#waveMarketStatus,#futureMarketStatus');
          try {
            await dialog.locator('img').first().waitFor({timeout:6500,state:'visible'});
            assert.ok(await dialog.locator('img').first().evaluate(img=>img.complete&&img.naturalWidth>0 || img.src.startsWith('blob:') || img.src.startsWith('data:')));
            result.push(id+': PNG preview');
            await page.keyboard.press('Escape');
            if(await dialog.isVisible()) await page.evaluate(()=>{document.getElementById('simpleMarketReportDialog')?.close();globalThis.closeInfographicPreviewV3328?.();});
          } catch(error) {
            throw Error(id+': '+(await reportStatus.allTextContents()).join(' | '),{cause:error});
          }
        }
        console.log(result.join(' / '));
      }
      assert.deepEqual(errors,[]);
      console.log(width+'px: dark/light; seven buttons; navigation; collapse; watermark and wave toggles; reload and engulf panel');
      await page.close();
    }
  } finally { await browser?.close(); server.close(); }
})().catch(error=>{ console.error(error);process.exitCode=1; });
