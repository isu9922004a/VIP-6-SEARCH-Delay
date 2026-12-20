'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.join(__dirname,'../..'),remote=process.env.V942_SITE,base=remote||'https://shitou-v942.test/';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',proxy:remote&&process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined,args:['--no-sandbox']});
 try{
  for(const width of [320,390,1440]){
   const ctx=await browser.newContext({viewport:{width,height:900},ignoreHTTPSErrors:true,hasTouch:width<600,isMobile:width<600});
   const page=await ctx.newPage();const failures=[];page.on('pageerror',err=>failures.push(err.message));
   if(!remote)await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==new URL(base).origin)return route.abort();
    const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    const bytes=fs.readFileSync(file);
    return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:bytes});
   });
   await page.goto(base+'index.html?ai-verify='+Date.now(),{waitUntil:'domcontentloaded'});
   const release=require('../../version-v50.js').displayCode;
   await page.waitForFunction(expected=>globalThis.ShitouReleaseV50?.displayCode===expected,release);
   const place=width<600?'mobile':'desktop';
   const nav=page.locator('[data-ai-screen-nav="'+place+'"]');
   await nav.waitFor();
   assert.equal(await page.locator('[data-etf-holdings-nav="'+place+'"]').count(),1);
   assert.equal(await page.locator('[data-risk-nav="'+place+'"]').count(),1);
   if(width<600){
    const dock=page.locator('#mobileBottomDockV90');
    assert.equal(await dock.locator('[data-mdock]').count(),4);
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    assert.ok(await dock.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'seven dock entries must fit '+width);
   }
   await nav.click();await page.waitForURL(/ai-screen-v942[.]html/);
   await page.getByRole('heading',{name:'AI 篩選',exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(failures,[]);
   console.log('V942_NAV_PASS',width);
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
