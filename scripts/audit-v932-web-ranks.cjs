'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright-core');

const productionSite = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
let site=productionSite;
const candidate=process.env.RANK_AUDIT_MODE==='candidate';
const durableCandidate=candidate&&process.env.RANK_AUDIT_DURABLE_WORKERS==='1';
const nativeCacheAudit=candidate&&process.env.RANK_NATIVE_CACHE_AUDIT==='1';
const candidateWorkers={
  stock:'https://shitou-stock-analysis-v932.d318426.workers.dev',
  market:'https://shitou-market-analysis-v932.d318426.workers.dev'
};
const release=require('../version-v50.js');
const version=release.displayCode;
const archiveVersion=release.webRankArchiveVersion??version;
async function startCandidate(){
  const http=require('node:http'),root=path.resolve(__dirname,'..');
  // Use the same extraction/build implementation as Pages, retaining all
  // checked-out archive files. No production HTML is modified.
  const {build}=require('./build-frontend-v924.cjs');
  const source=await fs.readFile(path.join(root,'index.html'),'utf8');
  const staged=build(source);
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
  3: {filter: 'strong', button: 'strongStockScanButton', error: 'strongStockError'},
  4: {filter: 'mainforce', button: 'mainForceLifelineRun', fullScan: 'cost97Refresh', error: 'cost97Status'},
  5: {filter: 'lowbase', button: 'lowBaseRun', fullScan: 'lowBaseRefresh', error: 'lowBaseError'},
  6: {filter: 'macdplus', button: 'macdPlusScanButton', error: 'macdPlusProgressText'}
};

async function readSecondaryRank(page, strategy, target) {
  return page.evaluate(({strategy, error}) => {
    const problem = () => ({error: document.getElementById(error)?.textContent || 'Scan result missing'});
    const emptyCoverage = {data:0,failed:0,pending:0,deferred:0,unparsed:0};
    let date, snapshotHash, total, scanned, planned, complete, rows, observations = [], coverage, funnelStats;
    if (strategy === 4) {
      const scan = ShitouMainForceUI97.getSnapshot();
      if (!scan?.completed || scan.stopped) return problem();
      date = scan.date;
      snapshotHash = scan.snapshotId.split('|')[1];
      total = planned = scan.counts.total;
      scanned = scan.counts.parsed;
      complete = scan.fullMarketCertified;
      const sort = (a,b) => b.score-a.score || a.distancePct-b.distancePct || a.code.localeCompare(b.code);
      const pick = ({code,name,close,date,score,grade,distancePct}) => ({code,name,close,date,score,grade,distancePct});
      rows = scan.newborn.filter(r=>r.formalCandidate).sort(sort).map(pick);
      observations = scan.groups.C.map(pick);
      coverage = {...emptyCoverage,data:scan.counts.insufficient,failed:scan.counts.serviceFailed,
        pending:scan.counts.unfinished,excluded:scan.counts.excluded};
      funnelStats={universe:scan.counts.total,initial:scan.counts.industryQualified,qualified:rows.length,
        deep:scan.records.filter(r=>r.industryQualified&&['NEWBORN','NO_SIGNAL'].includes(r.kind)&&!r.missing?.length).length,
        reasons:{'排除產業／標的':scan.counts.excluded,'日線或資料不足':scan.counts.insufficient,'服務失敗':scan.counts.serviceFailed}};
    } else if (strategy === 5) {
      const scan = ShitouLowBaseUIV929.getLast();
      if (!scan || scan.stopped) return problem();
      date = scan.date;
      snapshotHash = scan.marketSnapshotFingerprint;
      total = scan.marketTotal;
      planned = scan.planned;
      scanned = scan.processed;
      complete = scan.fullMarketCertified;
      rows = scan.candidates.map(({code,name,date,features}) => ({code,name,date,close:features.close,
        volumeRatioPrev:features.volumeRatioPrev,tradeValue:features.amount,ma20:features.ma20,ma20Prev:features.ma20Prev,closePrev:features.closePrev}));
      coverage = {...emptyCoverage,data:scan.results.filter(row=>row.status==='INSUFFICIENT_DATA').length,
        failed:scan.results.filter(row=>row.status==='DATA_ERROR').length,pending:scan.pending,deferred:scan.deferred,
        unparsed:scan.identityErrors,excluded:scan.excluded};
      const basic=scan.results.filter(r=>['VOLUME_PREV','TRADE_VALUE'].every(k=>r.checks?.some(c=>c.key===k&&c.pass===true)));
      funnelStats={universe:scan.marketTotal,initial:basic.length,qualified:rows.length,
        deep:basic.filter(r=>r.checks.some(c=>c.key==='CROSS20'&&typeof c.pass==='boolean')).length,
        reasons:{'排除產業／標的':scan.excluded,'日線或資料不足':coverage.data,'服務失敗':coverage.failed}};
    } else {
      const scan = ShitouMacdPlusUiV1.getLastReport();
      if (!scan?.published || !scan.complete || !scan.marketSnapshotFingerprint) return problem();
      date = scan.tradeDate;
      snapshotHash = scan.marketSnapshotFingerprint;
      total = planned = scanned = scan.totalUniverse;
      complete = true;
      rows = scan.all.map(({code,name,close,tradeDate,totalScore,volRatio5,paidInCapitalNtd}) =>
        ({code,name,close,date:tradeDate,score:totalScore,volumeRatio:volRatio5,capital:paidInCapitalNtd}));
      coverage = emptyCoverage;
      funnelStats={universe:scan.ordinaryUniverse,initial:scan.preFiltered,deep:scan.deepScanned,qualified:scan.totalQualified,
       reasons:scan.rejectCounts,...scan.funnelStats};
    }
    return {date,snapshotHash,total,scanned,planned,deferred:coverage.deferred,complete,
      unavailable:coverage.data+coverage.failed+coverage.pending+coverage.deferred,coverage,funnelStats,
      formal:rows.length,rows,observations,top8:rows.slice(0,8)};
  }, {strategy, ...target});
}

async function readSource(file) {
  const response = await fetch(new URL(file, site), {cache: 'no-store', signal: AbortSignal.timeout(30000)});
  assert.ok(response.ok, file + ' returned HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  return {data: JSON.parse(bytes), hash: createHash('sha256').update(bytes).digest('hex')};
}

// Native scanner acceptance is deliberately separate from official published
// rank replay: missing input must not be relabeled as a complete scan.
async function verifyNativeCache(page, context, strategy, target, result, date) {
  assert.ok([1,3].includes(strategy),'Native acceptance is restricted to strategies 1 and 3');
  const refresh=strategy===1?'momentumScanButtonRefresh':'strongStockRefresh';
  const message=strategy===1?'momentumImageMessage':'strongStockProgressText';
  const scope=strategy===1?'momentumDeepLimit':'strongStockDeepLimit';
  const readScan=p=>p.evaluate(n=>{
    const scan=n===1?lastMomentumScanDataV3762:STRONG_STOCK_TEST_API_V47.getLast();
    return scan?JSON.parse(JSON.stringify(scan)):null;
  },strategy);
  const entries=p=>p.evaluate(async({strategy,date})=>{
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('shito-strategy-scan-v932',1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('scans'))req.result.createObjectStore('scans');};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try {
      const keys=await new Promise((resolve,reject)=>{const req=db.transaction('scans').objectStore('scans').getAllKeys();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
      return keys.filter(k=>{try{const prefix='shito:strategy-scan:v1:';if(typeof k!=='string'||!k.startsWith(prefix))return false;const m=JSON.parse(k.slice(prefix.length));return m.strategy===strategy&&m.date===date&&m.scope==='all';}catch(_){return false;}});
    }finally{db.close();}
  },{strategy,date});
  assert.equal(await page.locator('#'+scope).inputValue(),'all');
  await page.waitForFunction(id=>!document.getElementById(id)?.disabled,refresh,{timeout:30000});
  const cold=await readScan(page);assert.ok(cold);
  const keys=await entries(page);
  if(!result.complete){
    assert.deepEqual(keys,[],'Incomplete native market must not produce a complete-scope cache entry');
    // Retain the failed completeness gate, but expose the exact input rows so
    // missing official history can be repaired rather than treated as rejection.
    const problems=strategy===1?[...(cold.dataSkipped||[]),...(cold.failures||[])]:[...(cold.issues||[])];
    const details=problems.map(x=>({code:String(x.code??x.stock??x.item?.code??''),status:x.status??x.state??null,reason:String(x.reason??x.error??x.message??x.failureReason??''),failureCode:x.failureCode??null}));
    const official=(await readSource('data/research/manifest.json')).data;
    console.error('NATIVE_CACHE_INPUT_DIAGNOSTIC='+JSON.stringify({strategy,date,coverage:result.coverage,issues:details.map(x=>{const e=official.stocks?.[x.code];return {...x,archive:e?{ready:e.ready??null,path:e.path??null,reason:e.reason??e.error??null,market:e.market??null}:null};})}));
    throw Error('NATIVE_CACHE_BLOCKED strategy='+strategy+' date='+date+' coverage='+JSON.stringify(result.coverage)+'; full-market verification not complete');
  }
  assert.equal(keys.length,1,'Complete native scan must persist exactly one all-scope cache identity');
  await page.close();
  const warm=await context.newPage();
  let histories=0;
  warm.on('request',req=>{if(/\/data\/research\/\d{4}-\d{2}-\d{2}\/\d{4,6}\.json$/.test(new URL(req.url()).pathname))histories++;});
  try{
    await warm.clock.setFixedTime(new Date(date+'T11:00:00Z'));
    await warm.goto(site,{waitUntil:'load',timeout:60000});
    await warm.evaluate(filter=>ShitouWorkspaceV831.select('filters',filter),target.filter);
    assert.equal(await warm.locator('#'+scope).inputValue(),'all');
    await warm.locator('#'+target.button).click();
    await warm.waitForFunction(({message,date})=>document.getElementById(message)?.textContent.includes('已讀取 '+date+' 同日快取'),{message,date},{timeout:30000});
    assert.deepEqual(await readScan(warm),cold,'Actual native result must restore without alteration');
    assert.equal(histories,0,'Persistent hit must not rescan histories');
    assert.deepEqual(await entries(warm),keys);
    await warm.locator('#'+refresh).click();
    await warm.waitForFunction(id=>!document.getElementById(id)?.disabled,refresh,{timeout:17*60*1000});
    const fresh=await readScan(warm);
    assert.ok(fresh&&fresh.completed===true);
    assert.equal(fresh.done,cold.done);assert.equal(fresh.total,cold.total);
    assert.equal(fresh.failed,0);
    assert.equal(strategy===1?fresh.dataSkippedCount:fresh.data,0);
    const codes=x=>(x||[]).map(c=>String(c.code??c.report?.stock??c.report?.code??''));
    assert.deepEqual(codes(fresh.candidates),codes(cold.candidates),'Forced scan must retain ranking');
    assert.deepEqual(codes(strategy===1?fresh.lifecycleWaitingCandidates:fresh.selectionParked),codes(strategy===1?cold.lifecycleWaitingCandidates:cold.selectionParked));
    assert.ok(histories>0,'Forced scan must read verified histories');
    assert.deepEqual(await entries(warm),keys);
    console.log('PASS NATIVE_FULL_CACHE strategy='+strategy+' date='+date+' scanned='+result.scanned);
  }finally{await warm.close();}
}

async function main(strategy, output) {
  const target = targets[strategy];
  assert.ok(target && output, 'Expected strategy 1–6 and an output file');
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
  let page;
  try {
    const context = nativeCacheAudit ? await browser.newContext({viewport:{width:428,height:926},deviceScaleFactor:3}) : null;
    page = context ? await context.newPage() : await browser.newPage();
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
    if(durableCandidate){
      const endpoints=await page.evaluate(()=>({stock:API_BASE_URL,market:MARKET_API_BASE_URL}));
      assert.deepEqual(endpoints,candidateWorkers,'Candidate test must use the deployed Durable Object pair');
      console.log('CANDIDATE_WORKER_PAIR='+JSON.stringify(endpoints));
    }
    if(candidate){
      const wrapped=await page.evaluate(()=>['loadMomentumMarketBundleV377737','loadDayTradeMarketBundleV377736'].every(name=>globalThis[name]?.__officialV932===true));
      assert.equal(wrapped,true,'candidate official scanner source wrapper missing');
    }
    await page.evaluate(filter => ShitouWorkspaceV831.select('filters', filter), target.filter);
    // The normal query can now replay a verified ranking without proving the
    // raw scan records that this publishing audit requires. Ask the native
    // scanner for a complete rescan; keep the run control for the busy check.
    const trigger = target.fullScan && await page.locator('#' + target.fullScan).count()
      ? target.fullScan : target.button;
    await page.locator('#' + trigger).click();
    await page.waitForFunction(({strategy, button, error}) => {
      if (strategy === 2 || strategy >= 4) return !document.getElementById(button)?.disabled;
      const scan = strategy === 1 ? lastMomentumScanDataV3762 :
        strategy === 2 ? lastDayTradeScanDataV1 : STRONG_STOCK_TEST_API_V47.getLast();
      const message = document.getElementById(error);
      return !document.getElementById(button)?.disabled && Boolean(scan || message?.textContent.trim());
    }, {strategy, ...target}, {timeout: 17 * 60 * 1000});
    let daytrade;
    if (strategy === 2) {
      const {loadNextDayRank} = await import('../nextday-daytrade-rank-v932.mjs');
      daytrade = await loadNextDayRank(date, async file => {
        const response = await fetch(new URL(file,site), {signal:AbortSignal.timeout(30000)});
        assert.ok(response.ok,file);
        return response.text();
      },{includeFunnel:true});
      assert.equal(await page.locator('#dayTradeError').innerText(),'');
      const meta = await page.locator('#dayTradeMeta').innerText();
      assert.ok(meta.includes(date) && meta.includes('候選 '+daytrade.formal+'｜') && meta.includes('nextday-daytrade-v1'));
      const headings = await page.locator('#dayTradeList article h3').allTextContents();
      assert.deepEqual(headings.map(s=>s.match(/^\d+\. (\d+) /)?.[1]),daytrade.rows.map(row=>row.code));
    }
    const result = daytrade || (strategy >= 4 ? await readSecondaryRank(page, strategy, target) : await page.evaluate(({strategy, error}) => {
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
      const unavailable = strategy===3 ? (scan.data??0)+(scan.failed??0)+(scan.pending??0)+(scan.deferred??0) :
        (scan.dataSkippedCount??0)+(scan.failed??0)+(scan.pending??0)+(scan.deferredCount??0);
      return {
        date: scan.dataDate || meta?.completedTradeDate,
        snapshotHash: meta?.snapshotContentSha256,
        total: scan.universeTotal ?? scan.snapshotRows ?? scan.universe,
        scanned: scan.done, planned: scan.total,
        deferred: scan.deferredCount ?? scan.deferred,
        complete: strategy === 3 ? scan.fullMarketCertified === true :
          scan.completed === true && scan.qualityPass === true && unavailable === 0 && scan.snapshotDropped === 0,
        // Preserve the original scan audit, including incomplete coverage.
        // A completed queue is not proof that every stock was judgeable.
        unavailable,
        coverage: strategy===3 ? {data:scan.data,failed:scan.failed,pending:scan.pending,deferred:scan.deferred,unparsed:scan.unparsed,verified:scan.verified} :
          {data:scan.dataSkippedCount,failed:scan.failed,pending:scan.pending,deferred:scan.deferredCount,unparsed:scan.snapshotDropped,countsBalanced:scan.countsBalanced,qualityPass:scan.qualityPass,fullDataReady:scan.fullDataReady},
        funnelStats:strategy===3?
          {universe:scan.universe,initial:scan.quick,deep:scan.verified,qualified:rows?.length,
           reasons:{'排除金融':scan.audit?.financial,'排除生技':scan.audit?.biotech,'排除營建':scan.audit?.construction,'未符合':scan.rejected,'資料待核對':scan.data,'服務失敗':scan.failed}}:
          {universe:scan.phase1QuoteCount,initial:scan.phase1Eligible,deep:scan.successCount,qualified:rows?.length,
           reasons:{'排除金融':scan.financialSkipped,'排除生技醫療':scan.biotechSkipped,'等待 C 點':scan.waitingC,'硬條件不符':scan.hardGateSkipped,'分數不足':scan.scoreSkipped,'資料待核對':scan.dataSkippedCount,'服務失敗':scan.failed}},
        formal: rows?.length,
        rows: rows?.map(row),
        observations: observations?.map(row),
        top8: rows?.slice(0, 8).map(row)
      };
    }, {strategy, ...target}));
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
    if (strategy === 6) assert.ok(Number.isSafeInteger(result.total) && result.total >= manifest.data.universe, 'Official MACD universe');
    else assert.equal(result.total, manifest.data.universe, 'Scan universe');
    if (strategy >= 4) assert.equal(result.planned, result.total, 'All native pool entries must be processed');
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
    const {webStrategyNames,webStrategyRules} = await import('../web-strategy-rank-archive-v932.mjs');
    const archive = {...result, schema: 'WEB_STRATEGY_RANK_ARCHIVE_V1', strategy, date, historyManifestHash: manifest.hash,
      auditMode:candidate?'candidate-pages-replay':'production',testedVersion:archiveVersion,testedUiVersion:version,officialUniverse:manifest.data.universe,
      strategyId:strategy,strategyName:webStrategyNames[strategy],ruleVersion:webStrategyRules[strategy],tradingDate:date,
      generatedAt:new Date().toISOString(),marketSnapshotFingerprint:result.snapshotHash,historyManifestFingerprint:manifest.hash,
      universeCount:result.total,scannedCount:result.scanned,eligibleCount:result.formal,
      excludedCount:result.coverage.excluded??null,insufficientDataCount:result.coverage.data,
      failedCount:result.coverage.failed,pendingCount:result.coverage.pending,
      verificationStatus:result.complete?'complete':'partial',
      sourceMetadata:{market:'data/market/latest.json',history:'data/research/manifest.json',
        ...(strategy===4?{officialTurnover:'lifeline-liquidity-v97.json'}:strategy===6?{macdEvidence:'data/enhanced-macd/latest.json'}:{})}};
    await fs.mkdir(path.dirname(output), {recursive: true});
    await fs.writeFile(output, JSON.stringify(archive) + '\n');
    console.log(JSON.stringify(archive));
    if(nativeCacheAudit)await verifyNativeCache(page,context,strategy,target,result,date);
  } finally {
    await browser.close();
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
