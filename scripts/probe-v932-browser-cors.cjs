'use strict';
const {chromium}=require('playwright-core');

const sites=[
  'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/',
  'https://vip-6-search-delay.liu060703.workers.dev/'
];
// actual daytrade queue sample: include non-blue-chip codes seen in the failed full scan.
const samples=['2330','6199','2610','4916'];
const endpoints=[
  'https://vip-6-market-api.liu060703.workers.dev/?market=DEEP_SCAN&codes=2330&profile=CORE',
  'https://vip-6-stock-api.liu060703.workers.dev/?stock=2330&mode=SCAN_LITE&profile=CORE',
  'https://shitou-taiwanmarket-api.d318426.workers.dev/?market=DEEP_SCAN&codes=2330&profile=CORE',
  'https://shitou-agent-fib-api.d318426.workers.dev/?stock=2330&mode=SCAN_LITE&profile=CORE'
];

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome'});
  try {
    const page=await browser.newPage();
    const browserErrors=[];
    page.on('console',m=>{if(/CORS policy/.test(m.text()))browserErrors.push(m.text());});
    for(const site of sites){
      const nav=await page.goto(site,{waitUntil:'domcontentloaded',timeout:60000});
      console.log('SITE',JSON.stringify({site,status:nav?.status(),actual:page.url(),version:await page.evaluate(()=>globalThis.ShitouReleaseV50?.displayCode??null)}));
      for(const code of samples){
      for(const template of endpoints){
        const url=new URL(template);
        url.searchParams.set(url.searchParams.has('codes')?'codes':'stock',code);
        const endpoint=url.href;
        const result=await page.evaluate(async ({url,code})=>{
          try{
            const response=await fetch(url,{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(20000)});
            const json=await response.json();
            const data=json.results?.[0]?.data??json;
            const row=json.results?.[0];
            const returnedCode=String(data.stock??data.code??'');
            const profile=data.scanLiteProfile?.profile;
            return {status:response.status,profile,date:data.closeDate,returnedCode,codeMatches:returnedCode===code,bars:Array.isArray(data.dailySeries)?data.dailySeries.length:null,rowOk:row?.ok??null,failureCode:row?.failureCode??json.error_code??null,error:row?.error??json.error,valid:response.ok&&(!row||row.ok===true)&&profile==='CORE'&&returnedCode===code&&Array.isArray(data.dailySeries)};
          }catch(e){return {error:e.name,message:e.message};}
        },{url:endpoint,code});
        console.log('BROWSER_CORE',JSON.stringify({site,code,endpoint:new URL(endpoint).hostname,...result}));
      }
      }
    }
    for(const line of browserErrors)console.log('CORS',line);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
