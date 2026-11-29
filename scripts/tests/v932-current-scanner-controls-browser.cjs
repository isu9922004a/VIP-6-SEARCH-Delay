'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
const strategies=[
 ['momentum','momentumScanButton','momentumScanButtonRefresh'],
 ['daytrade','dayTradeScanButton','dayTradeScanButtonRefresh'],
 ['strong','strongStockScanButton','strongStockRefresh'],
 ['mainforce','mainForceLifelineRun','cost97Refresh'],
 ['lowbase','lowBaseRun','lowBaseRefresh'],
 ['macdplus','macdPlusScanButton','macdPlusRefresh']
];
async function main(){
 const {build}=require('../build-frontend-v924.cjs');
 const staged=build(await fs.readFile(path.join(root,'index.html'),'utf8'));
 const assets=new Map([['index.html',staged.html],...staged.files.map(x=>[x.name,x.content])]);
 const server=http.createServer(async(req,res)=>{
  try{
   const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '')||'index.html';
   const file=path.resolve(root,name);
   if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
   const bytes=assets.has(name)?assets.get(name):await fs.readFile(file);
   const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
   res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes);
  }catch(_){res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome'});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const viewport of [{width:428,height:926},{width:1440,height:900}]){
   const page=await browser.newPage({viewport,deviceScaleFactor:viewport.width===428?3:1});
   try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'load',timeout:60000});
    assert.deepEqual(await page.evaluate(()=>[API_BASE_URL,MARKET_API_BASE_URL]),[
     'https://shitou-agent-fib-api.d318426.workers.dev','https://shitou-taiwanmarket-api.d318426.workers.dev'
    ],'Pages replay must select the Pages-compatible Worker pair');
    for(const [filter,run,refresh] of strategies){
     await page.evaluate(key=>ShitouWorkspaceV831.select('filters',key),filter);
     const button=page.locator('#'+run),force=page.locator('#'+refresh);
     await button.waitFor({state:'visible',timeout:15000});
     await force.waitFor({state:'visible',timeout:15000});
     assert.equal(await button.count(),1,run);
     assert.equal(await force.count(),1,refresh);
     assert.equal(await button.isEnabled(),true,run);
     assert.equal(await force.isEnabled(),true,refresh);
     assert.match(await force.textContent(),/強制重掃/);
     assert.equal(await page.evaluate(()=>document.body.dataset.workspaceFilterV831),filter);
     for(const [other,otherRun] of strategies)if(other!==filter)assert.equal(await page.locator('#'+otherRun).isVisible(),false,otherRun+' visible in '+filter);
     console.log('PASS current scanner controls '+viewport.width+' '+filter);
    }
   }finally{await page.close();}
  }
 }finally{try{await browser?.close();}finally{server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
