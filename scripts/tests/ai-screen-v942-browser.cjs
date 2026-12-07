'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'), origin='https://screen-v942.test/';
const data=require('../../data/ai-screen/latest.json');
const release=require('../../version-v50.js').displayCode;
const types={'.html':'text/html','.mjs':'application/javascript','.css':'text/css','.json':'application/json'};
const href=origin+'ai-screen-v942.html';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
  for(const width of [390,1440]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
   let count=0, mode='delay';
   const external=[], errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date(data.date+'T17:00:00+08:00'));
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==new URL(origin).origin){external.push(url.href);return route.abort();}
    if(url.pathname==='/data/ai-screen/latest.json'){
      count++;
      if(mode==='delay'){await new Promise(r=>setTimeout(r,1200));try{return await route.abort();}catch{return;}}
      if(mode==='unavailable')return route.fulfill({status:503,body:''});
    }
    const file=path.resolve(root,'.'+url.pathname);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
   });
   await page.goto(href);
   assert.ok((await page.title()).endsWith(' '+release),'AI page must display the exact current release');
   await page.locator('#ai-query').click();await page.locator('#ai-stop').click();
   assert.match(await page.locator('#ai-status').innerText(),/已停止/);
   mode='ready';await page.locator('#ai-rescan').click();
   await page.locator('#ai-diagnostics').waitFor();
   assert.match(await page.locator('#ai-status').innerText(),new RegExp(data.date));
   assert.equal(await page.locator('#ai-funnel li').count(),4);
   assert.equal(await page.locator('#ai-reasons dt').count(),11);
   await page.locator('#ai-diagnostics summary').click();
   assert.match(await page.locator('#ai-coverage').innerText(),/上櫃/);
   assert.ok(await page.locator('#ai-cards article').count()>0);
   assert.ok(await page.locator('#ai-cards article').count()<=16);
   const link=page.locator('#ai-cards article a').first();
   const liveLink=await link.getAttribute('href');
   assert.match(liveLink,/^\.\/index\.html\?stock=\d{4}$/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   mode='unavailable';await page.locator('#ai-rescan').click();
   await page.locator('#ai-status').filter({hasText:'盤後篩選尚未就緒'}).waitFor();
   assert.equal(await page.locator('#ai-results').isVisible(),false);
   assert.equal(count,3);
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   await page.close();
   console.log('V942_AI_BROWSER_PASS',width,data.date,liveLink);
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
