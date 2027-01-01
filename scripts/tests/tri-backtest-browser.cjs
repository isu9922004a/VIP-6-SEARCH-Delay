'use strict';
const {chromium}=require('playwright-core');
const fs=require('node:fs'), path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'), origin='https://backtest.test/';
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json'};
const artifact='data/tri-backtest/latest.json';

(async()=>{
  const file=path.join(root,artifact);
  const raw=fs.existsSync(file)?fs.readFileSync(file,'utf8'):null;
  const data=raw?JSON.parse(raw):null;
  const index=require('../../data/index/TAIEX.json'),market=require('../../data/market/latest.json');
  const current=data&&data.date===index.closeDate&&data.snapshotHash===market.contentSha256;
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':'/usr/bin/google-chrome'),args:['--no-sandbox']});
  try {
    for(const width of [320,390,1366]){
      const page=await browser.newPage({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(11000);
      if(data) await page.clock.setFixedTime(new Date(data.generatedAt));
      let badHash=false;
      await page.route('**/*',route=>{
        const url=route.request().url();
        if(!url.startsWith(origin))return route.abort();
        const asset=new URL(url).pathname.slice(1);
        const dest=path.resolve(root,asset);
        if(asset===artifact&&raw){
          return route.fulfill({contentType:mime['.json'],body:badHash?JSON.stringify({...data,contentSha256:'0'.repeat(64)}):raw});
        }
        if(!dest.startsWith(root+path.sep)||!fs.existsSync(dest)||!fs.statSync(dest).isFile()) return route.fulfill({status:404,body:''});
        return route.fulfill({contentType:mime[path.extname(dest)],body:fs.readFileSync(dest)});
      });
      await page.goto(origin+'tri-backtest.html');
      const pending=page.locator('#status[data-state="pending"]');
      const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
      if(current){
        await page.locator('#status[data-state="verified"]').waitFor();
        assert.equal(await page.locator('#options button').count(),3);
        assert.equal(await page.locator('#options button[aria-pressed=true]').getAttribute('data-strategy'),data.leaderId||'a');
        assert.match(await page.locator('#status').innerText(),new RegExp(data.date));
        assert.ok(await fits());
        for(const s of data.strategies){
          const row=page.locator('[data-strategy="'+s.id+'"]');
          assert.ok((await row.innerText()).includes(s.name+'（多）')); 
          if(s.stats.n)assert.ok((await row.innerText()).includes(s.stats.winPct.toFixed(1)+'%'));
        }
        if(process.argv[2]){
          await page.click('[data-strategy="b"]');
          await page.click('[data-period="stats"]');
          await page.evaluate(()=>window.scrollTo(0,0));
          await page.setViewportSize({width,height:width<500?1690:1070});
          fs.mkdirSync(process.argv[2],{recursive:true});
          await page.screenshot({path:path.join(process.argv[2],'backtest-'+width+'.png')});
          await page.setViewportSize({width,height:844});
        }
        await page.click('#method');
        assert.match(await page.locator('dialog').innerText(),/滑價/);
        await page.locator('dialog button').click();
        for(const strategy of data.strategies){
          await page.click('[data-strategy="'+strategy.id+'"]');
          for(const period of ['train','stats','test']){
            await page.click('[data-period="'+period+'"]');
            const stats=strategy[period];
            assert.match(await page.locator('#stats').innerText(),new RegExp('結算 '+stats.n+' 筆'));
            assert.ok(await fits());
          }
        }
        const s=data.strategies.find(x=>x.stats.n)||data.strategies.find(x=>x.rows.length);
        if(s){
          const r=s.rows.find(x=>x.state==='settled')||s.rows[0];
          await page.goto(origin+'tri-backtest.html?strategy='+s.id+'&code='+r.code);
          await page.locator('#status[data-state="verified"]').waitFor();
          assert.equal(await page.inputValue('#search'),r.code);
          await page.click('[data-state="'+r.state+'"]');
          await page.locator('.trade').first().click();
          const text=await page.locator('dialog').innerText();
          for(const t of [r.code,'基本面','籌碼面','技術面','模擬成本'])assert.ok(text.includes(t));
          assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
          await page.locator('dialog button').click();
          await page.click('#clear');
          await page.fill('#search','查無此檔');
          assert.equal(await page.locator('.trade').count(),0);
          await page.click('#clear');
          const dl=page.waitForEvent('download');
          await page.click('#download');
          const csv=fs.readFileSync(await (await dl).path(),'utf8');
          assert.ok(csv.includes('扣成本報酬')&&csv.includes(r.code));
          assert.equal(csv.split('\r\n').length,s.rows.length+1);
        }
        badHash=true;
        await page.click('#refresh');
      }
      await pending.waitFor();
      assert.ok(await page.locator('#report').isHidden());
      assert.deepEqual(errors,[]);
      console.log('TRI_BACKTEST_BROWSER',width,current?'verified + rejected tampering':'pending');
      await page.close();
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
