'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright-core');

const productionSite = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
let site=productionSite;
const candidate=process.env.RANK_AUDIT_MODE==='candidate';
const version=require('../version-v50.js').displayCode;
async function startCandidate(){
  const http=require('node:http'),root=path.resolve(__dirname,'..');
  // Use the same extraction/build implementation as Pages, retaining all
  // checked-out archive files. No production HTML is modified.
  const {build}=require('./build-frontend-v924.cjs');
  const staged=build(await fs.readFile(path.join(root,'index.html'),'utf8'));
  const assets=new Map([['index.html',staged.html],...staged.files.map(x=>[x.name,x.content])]);
  const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
  const server=http.createServer(async(req,res)=>{
    try{
      const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '')||'index.html';
      const file=path.resolve(root,name);
      if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
      const bytes=assets.has(name)?assets.get(name):await fs.readFile(file);
      res.writeHead(200,{'content-type':mime[path.extname(name)]||'application/octet-stream','cache-control':'no-store'});res.end(bytes);
    }catch(_){res.writeHead(404);res.end();}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  site='http://127.0.0.1:'+server.address().port+'/';
  return server;
}
const targets = {
  1: {filter: 'momentum', button: 'momentumScanButton', error: 'momentumError'},
  2: {filter: 'daytrade', button: 'dayTradeScanButton', error: 'dayTradeError'},
  3: {filter: 'strong', button: 'strongStockScanButton', error: 'strongStockError'}
};

async function readSource(file) {
  const response = await fetch(new URL(file, site), {cache: 'no-store', signal: AbortSignal.timeout(30000)});
  assert.ok(response.ok, file + ' returned HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  return {data: JSON.parse(bytes), hash: createHash('sha256').update(bytes).digest('hex')};
}

// Observe transport only: never intercept, replay or modify scanner requests.
function observeDayTradeTransport(page) {
  const groups=new Map(), attempts=new Map(), pending=new Set();
  const started=Date.now();
  function target(req) {
    const u=new URL(req.url());
    if(!u.hostname.endsWith('.workers.dev')||u.searchParams.get('market')!=='DEEP_SCAN')return null;
    const profile=u.searchParams.get('profile')||'FULL';
    if(!['CORE','FULL','DAILY_ONLY','MOMENTUM_LITE'].includes(profile))return null;
    const codes=(u.searchParams.get('codes')||'').split(',').filter(x=>/^\d{4,6}$/.test(x));
    return {profile,codes};
  }
  function record(req,kind,status) {
    const t=target(req);if(!t)return;
    const key=t.profile+'|'+kind+'|'+status;
    const g=groups.get(key)||{profile:t.profile,kind,status,count:0,times:[],rowsOk:0,rowsFailed:0,parseFailed:0};
    g.count++;
    const timing=req.timing();if(Number.isFinite(timing.responseEnd)&&timing.responseEnd>=0)g.times.push(timing.responseEnd);
    groups.set(key,g);
    for(const code of t.codes){const k=t.profile+'|'+code;attempts.set(k,(attempts.get(k)||0)+1);}
    return g;
  }
  page.on('requestfinished',req=>{
    if(!target(req))return;
    const work=(async()=>{
      const res=await req.response();
      const g=record(req,'http',res?.status()??0);
      if(!g||!res?.ok())return;
      try {
        const body=await res.json();
        if(!Array.isArray(body.results)){g.parseFailed++;return;}
        for(const row of body.results)if(row?.ok===true)g.rowsOk++;else g.rowsFailed++;
      }catch(_){g.parseFailed++;}
    })().catch(()=>{});
    pending.add(work);work.finally(()=>pending.delete(work));
  });
  page.on('requestfailed',req=>{
    const message=req.failure()?.errorText||'';
    const kind=/TIMEOUT|TIMED[_ -]?OUT/i.test(message)?'timeout':/ABORT|CANCEL/i.test(message)?'aborted':'network';
    record(req,kind,0);
  });
  return async()=>{
    await Promise.allSettled([...pending]);
    const summary=[...groups.values()].map(({times,...g})=>{
      times.sort((a,b)=>a-b);
      const q=p=>times.length?Math.round(times[Math.ceil(p*times.length)-1]):null;
      return {...g,timed:times.length,p50Ms:q(.5),p95Ms:q(.95),maxMs:q(1)};
    });
    const profiles={};
    for(const [key,n] of attempts){
      const profile=key.split('|')[0];
      const p=profiles[profile]??={uniqueCodes:0,repeatedCodes:0,attempts:0,maxAttempts:0};
      p.uniqueCodes++;p.attempts+=n;if(n>1)p.repeatedCodes++;p.maxAttempts=Math.max(p.maxAttempts,n);
    }
    console.log('DAYTRADE_TRANSPORT_DIAGNOSTIC='+JSON.stringify({elapsedMs:Date.now()-started,summary,profiles}));
  };
}

async function main(strategy, output) {
  const target = targets[strategy];
  assert.ok(target && output, 'Expected strategy 1, 2 or 3 and an output file');
  const [{data: calendar}, manifest, {data: officialMarket}] = await Promise.all([
    readSource('data/market/research-calendar.json'), readSource('data/research/manifest.json'), readSource('data/market/latest.json')
  ]);
  const date = calendar.sourceSnapshotDate;
  assert.ok(calendar.verified && date && calendar.dates.at(-1) === date);
  assert.equal(manifest.data.verified, true);
  assert.equal(manifest.data.date, date);
  assert.equal(manifest.data.snapshotContentSha256, calendar.sourceSnapshotHash);

  assert.equal(officialMarket.contentSha256,calendar.sourceSnapshotHash,'Official market and calendar differ');
  assert.equal(officialMarket.tradeDateIso,date);
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN || '/usr/bin/chromium'});
  let reportTransport;
  try {
    const page = await browser.newPage();
    if(strategy===2)reportTransport=observeDayTradeTransport(page);
    // Collect the actual market inputs from the unmodified production scanner.
    // Never replace a Worker hash with the official archive hash in the audit.
    const marketInputs=[];
    const pending=[];
    page.on('response',response=>{
      const u=new URL(response.url());
      if(!u.hostname.endsWith('.workers.dev')||!['ALL_STOCKS','MOMENTUM_FAST'].includes(u.searchParams.get('market')))return;
      if(!response.ok())return;
      pending.push(response.json().then(x=>{if(Array.isArray(x.rows))marketInputs.push({...x,observedEndpoint:u.origin});}).catch(()=>{}));
    });
    // Candidate-only replay is pinned to the completed archive session.
    // Production mode uses the actual current clock and deployed assets.
    if(candidate)await page.clock.setFixedTime(new Date(date+'T11:00:00Z'));
    await page.goto(site, {waitUntil: 'load', timeout: 60000});
    assert.equal(await page.evaluate(() => ShitouReleaseV50.displayCode), version);
    if(candidate){
      const wrapped=await page.evaluate(()=>['loadMomentumMarketBundleV377737','loadDayTradeMarketBundleV377736'].every(name=>globalThis[name]?.__officialV932===true));
      assert.equal(wrapped,true,'candidate official scanner source wrapper missing');
    }
    await page.evaluate(filter => ShitouWorkspaceV831.select('filters', filter), target.filter);
    const button = page.locator('#' + target.button);
    await button.click();
    try{await page.waitForFunction(({strategy, button, error}) => {
      const scan = strategy === 1 ? lastMomentumScanDataV3762 :
        strategy === 2 ? lastDayTradeScanDataV1 : STRONG_STOCK_TEST_API_V47.getLast();
      const message = document.getElementById(error);
      return !document.getElementById(button)?.disabled && Boolean(scan || message?.textContent.trim());
    }, {strategy, ...target}, {timeout: (strategy===2?50:17) * 60 * 1000});}catch(error){
      console.error('SCAN_TIMEOUT_DIAGNOSTIC='+JSON.stringify(await page.evaluate(({strategy,button,error})=>{const scan=strategy===1?lastMomentumScanDataV3762:strategy===2?lastDayTradeScanDataV1:STRONG_STOCK_TEST_API_V47.getLast();return {strategy,disabled:document.getElementById(button)?.disabled,buttonText:document.getElementById(button)?.textContent,message:document.getElementById(error)?.textContent,scan:scan?{done:scan.done,total:scan.total,completed:scan.completed,qualityPass:scan.qualityPass,deferredCount:scan.deferredCount}:null};},{strategy,...target})));
      throw error;
    }
    const result = await page.evaluate(({strategy, error}) => {
      const scan = strategy === 1 ? lastMomentumScanDataV3762 :
        strategy === 2 ? lastDayTradeScanDataV1 : STRONG_STOCK_TEST_API_V47.getLast();
      if (!scan) return {error: document.getElementById(error)?.textContent};
      const meta = scan.marketBundleMeta || ShitouSelectionDataV2.getSnapshot()?.meta;
      const rows = strategy === 1 ? scan.formalLaunchCandidates :
        strategy === 2 ? scan.candidates.filter(c => Number.isInteger(c.displayRankV40) && c.displayRankV40 > 0) :
        scan.candidates;
      const observations = strategy === 1 ? scan.lifecycleWaitingCandidates :
        strategy === 2 ? scan.candidates.filter(c => !(Number.isInteger(c.displayRankV40) && c.displayRankV40 > 0)) :
        scan.selectionParked;
      const row = c => ({
        code: String(c.code ?? c.report?.stock ?? c.report?.code ?? ''),
        name: strategy === 3 ? c.name : momentumSafeStockNameV377712(c),
        close: Number(c.close ?? c.report?.close),
        date: c.date ?? c.report?.closeDate
      });
      return {
        date: scan.dataDate || meta?.completedTradeDate,
        snapshotHash: meta?.snapshotContentSha256,
        total: scan.universeTotal ?? scan.snapshotRows ?? scan.universe,
        scanned: scan.done, planned: scan.total,
        deferred: scan.deferredCount ?? scan.deferred,
        complete: strategy === 3 ? scan.fullMarketCertified === true :
          scan.completed === true && scan.qualityPass === true && scan.deferredCount === 0 && scan.snapshotDropped === 0,
        // Preserve the original scan audit, including incomplete coverage.
        // A completed queue is not proof that every stock was judgeable.
        unavailable: strategy===3 ? (scan.data??0)+(scan.failed??0)+(scan.pending??0)+(scan.deferred??0) :
          (scan.dataSkippedCount??0)+(scan.failed??0)+(scan.pending??0)+(scan.deferredCount??0),
        coverage: strategy===3 ? {data:scan.data,failed:scan.failed,pending:scan.pending,deferred:scan.deferred,unparsed:scan.unparsed,verified:scan.verified} :
          {data:scan.dataSkippedCount,failed:scan.failed,pending:scan.pending,deferred:scan.deferredCount,unparsed:scan.snapshotDropped,countsBalanced:scan.countsBalanced,qualityPass:scan.qualityPass,fullDataReady:scan.fullDataReady},
        formal: rows?.length,
        rows: rows?.map(row),
        observations: observations?.map(row),
        top8: rows?.slice(0, 8).map(row)
      };
    }, {strategy, ...target});
    assert.ok(!result.error, result.error);
    assert.equal(String(result.date).replaceAll('-', ''), date.replaceAll('-', ''), 'Scan trading date');
    await Promise.allSettled(pending);
    if(result.snapshotHash!==calendar.sourceSnapshotHash){
      const actual=marketInputs.find(x=>x.meta?.snapshotContentSha256===result.snapshotHash);
      const officialByCode=new Map(officialMarket.rows.map(x=>[String(x.code),x]));
      const actualByCode=new Map((actual?.rows||[]).map(x=>[String(x.code),x]));
      const fields=['market','open','high','low','close','volume','tradeValue'];
      const normalize=(k,v)=>k==='market'?String(v||'').toUpperCase():v==null||v===''?null:Number(v);
      const onlyOfficial=[...officialByCode.keys()].filter(k=>!actualByCode.has(k));
      const onlyWorker=[...actualByCode.keys()].filter(k=>!officialByCode.has(k));
      const differing={};
      const examples=[];
      for(const [code,row] of actualByCode){
        const expected=officialByCode.get(code);if(!expected)continue;
        const changed=fields.filter(k=>!Object.is(normalize(k,row[k]),normalize(k,expected[k])));
        for(const k of changed)differing[k]=(differing[k]||0)+1;
        if(changed.length&&examples.length<12)examples.push({code,fields:changed.map(k=>({k,worker:row[k],official:expected[k]}))});
      }
      console.error('SNAPSHOT_DIAGNOSTIC='+JSON.stringify({strategy,date,expectedHash:calendar.sourceSnapshotHash,actualHash:result.snapshotHash,workerResponseCaptured:!!actual,workerEndpoint:actual?.observedEndpoint,workerRows:actual?.rows.length,officialRows:officialMarket.rows.length,onlyOfficial:onlyOfficial.length,onlyWorker:onlyWorker.length,onlyOfficialSample:onlyOfficial.slice(0,12),onlyWorkerSample:onlyWorker.slice(0,12),differing,examples}));
    }
    assert.equal(result.snapshotHash, calendar.sourceSnapshotHash, 'Scan did not identify the official snapshot');
    assert.equal(result.total, manifest.data.universe, 'Scan universe');
    assert.equal(result.deferred, 0, 'Scan excluded an unscanned queue');
    assert.ok(Number.isSafeInteger(result.planned) && result.planned >= 0);
    assert.equal(result.scanned, result.planned, 'Scan did not finish its queue');
    assert.ok(Number.isSafeInteger(result.unavailable)&&result.unavailable>=0,'Unavailable count must be explicit');
    for(const k of ['data','failed','pending','deferred','unparsed'])assert.ok(Number.isSafeInteger(result.coverage[k])&&result.coverage[k]>=0,'Missing coverage count '+k);
    if(result.complete)assert.equal(result.unavailable,0,'Complete scan cannot have unavailable rows');
    assert.ok(Array.isArray(result.top8) && result.top8.length === Math.min(8, result.formal));
    assert.ok(Array.isArray(result.rows) && result.rows.length===result.formal,'Full formal rank required');
    assert.ok(Array.isArray(result.observations),'Original observation list required');
    assert.deepEqual(result.top8,result.rows.slice(0,8),'Top8 must be a prefix of full ranks');
    const codes = new Set();
    for (const row of [...result.rows,...result.observations]) {
      assert.match(row.code, /^\d{4,6}$/);
      assert.ok(!codes.has(row.code) && typeof row.name === 'string' && row.name.trim() && row.close > 0);
      assert.equal(String(row.date).replaceAll('-', ''), date.replaceAll('-', ''));
      codes.add(row.code);
    }
    const current = await readSource('data/research/manifest.json');
    assert.equal(current.hash, manifest.hash, 'Official manifest changed during scan');
    const archive = {...result, schema: 'WEB_STRATEGY_RANK_ARCHIVE_V1', strategy, date, historyManifestHash: manifest.hash, auditMode:candidate?'candidate-pages-replay':'production',testedVersion:version};
    await fs.mkdir(path.dirname(output), {recursive: true});
    await fs.writeFile(output, JSON.stringify(archive) + '\n');
    console.log(JSON.stringify(archive));
  } finally {
    try{if(reportTransport)await reportTransport();}finally{await browser.close();}
  }
}

(async()=>{
  let server;
  try{
    if(candidate)server=await startCandidate();
    await main(Number(process.argv[2]),process.argv[3]);
  }finally{
    if(server){server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
