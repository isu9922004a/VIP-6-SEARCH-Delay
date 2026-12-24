import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {AI_SCHEMA,MIN_SCORE,QUOTAS,ScreenScan,scoreTracks,taipeiLatestScreenDay,unpackScreenInput} from '../../ai-screen-v942-model.mjs';
import {compileScreen,evaluateMarketSignal} from '../build-ai-screen-v942.mjs';

const rows = [[100,'test'],[200,'other'],[300,'last']].map(([i,n])=>
  [String(1000+i),n,i,2e8,1.8,4,2,0,8,1,.08,5,200,2,17]);
const stub={schema:AI_SCHEMA,date:'2026-12-04',sessions:Array.from({length:21},(_,i)=>'2026-12-'+String(i+1).padStart(2,'0')).map((x,i)=>i>3?x.replace('-12-','-11-'):x).sort(),
  signal:'red',snapshotHash:'a'.repeat(64),universe:7, sourceReasons:{trade:1,thin:1,ohlcv:1,chips:1},items:rows};
test('progress and exact count reconciliation with exclusive publishing and per-track quota',()=>{
  const scan=new ScreenScan(stub);
  assert.equal(scan.next(1),false);assert.throws(()=>scan.result(),/尚未完成/);
  assert.equal(scan.next(2),true);
  const result=scan.result();
  assert.deepEqual(result.funnel,[7,5,3,2]); assert.equal(result.technical,3);assert.equal(result.highScores,3);
  assert.equal(result.reasons.quota,1);assert.equal(result.reasons.chips,1);
  assert.equal(result.reasons.baseNear,3);assert.equal(result.counts.early,QUOTAS.red.early);
  assert.ok(result.candidates.every(x=>x.track==='early'&&x.score>=MIN_SCORE&&x.sub.length===4));
  assert.deepEqual(result.candidates.map(x=>x.code),['1100','1200']);
  const noSignal=new ScreenScan({...stub,signal:'unknown'});noSignal.next();
  assert.equal(noSignal.result().candidates.length,0);assert.equal(noSignal.result().reasons.quota,3);
});
test('track gates are separate; risk deductions cap at zero and never increase score',()=>{
  const base={volumeRatio:1.02,rangePct:7,breakPct:-1,previousBreakPct:-2,ma20Pct:2,dailyPct:1,upperWick:.15,chipPct:3};
  const first=scoreTracks(base);
  assert.deepEqual(first.base.failed,[]);assert.ok(first.early.failed.includes('earlyBreak'));assert.ok(first.early.failed.includes('earlyVolume'));
  const hot=scoreTracks({...base,volumeRatio:2.1,breakPct:2,dailyPct:9,upperWick:.6,ma20Pct:14,chipPct:-4});
  assert.deepEqual(hot.early.failed,[]);assert.equal(hot.early.flags.reduce((s,f)=>s+f.points,0),42);
  assert.equal(hot.early.score,Math.max(0,hot.early.sub.reduce((a,b)=>a+b,0)-42));
});
test('snapshot rejects date rolls, universe mismatch, duplicate and any partial signal data',()=>{
  for(const bad of [{date:'2026-12-05'},{universe:6},{items:[rows[0],rows[0],rows[2]]},{signal:'bad'},{items:[[...rows[0].slice(0,-1),-1],rows[1],rows[2]]}]){
    assert.throws(()=>unpackScreenInput({...stub,...bad}));
  }
  const cal={ready:true,closures:[],specialTradingDates:[]};
  assert.equal(taipeiLatestScreenDay(cal,new Date('2026-12-07T06:59Z')),'2026-12-04');
  assert.equal(taipeiLatestScreenDay(cal,new Date('2026-12-07T07:00Z')),'2026-12-07');
  assert.equal(evaluateMarketSignal({breadth:{unmatched:0,denominator:100,up:20,down:70},risk:{signal:'UNRATED'},ma20DeviationPct:-2}),'red');
  assert.equal(evaluateMarketSignal({breadth:{unmatched:0,denominator:100,up:90,down:5},risk:{signal:'YELLOW'},ma20DeviationPct:2}),'yellow');
});
test('committed real snapshot validates; locked release replay is deterministic',async()=>{
  const pack=JSON.parse(await readFile(new URL('../../data/ai-screen/latest.json',import.meta.url)));
  const current=JSON.parse(await readFile(new URL('../../data/market/latest.json',import.meta.url)));
  const chip=JSON.parse(await readFile(new URL('../../data/chips/stocks-latest.json',import.meta.url)));
  const index=JSON.parse(await readFile(new URL('../../data/index/TAIEX.json',import.meta.url)));
  const liveRows=unpackScreenInput(pack);
  assert.ok(liveRows.length>0);
  assert.equal(Object.values(pack.coverage).reduce((a,r)=>a+r.scored,0),liveRows.length);
  assert.ok(current.tradeDateIso>=pack.date);
  if(current.tradeDateIso===pack.date&&chip.tradeDate===pack.date&&index.closeDate===pack.date&&current.contentSha256===pack.snapshotHash){
    const replay=await compileScreen({now:new Date(pack.date+'T17:00:00+08:00')});
    assert.deepEqual(replay,pack);
  }
});
test('TPEx supplement uses dated official turnover plus corresponding shares and rejects a different date',async()=>{
  const {normalizeTpexAmount}=await import('../ai-screen-tpex-v942.mjs');
  const d='2026-12-04', q={code:'8046',market:'TPEX',quoteDate:'20261204',open:51,close:51,low:50,high:52};
  const snapshot={tradeDateIso:d,contentSha256:'a'.repeat(64),rows:[q]};
  const payload={stat:'ok',date:'20261204',tables:[{fields:['代號','名稱','收盤','漲跌','開盤','最高','最低','均價','成交股數','成交金額(元)'], data:[['8046','南電','51','0','51','52','50','51','1,002','51,102']]}]};
  assert.deepEqual(normalizeTpexAmount(JSON.stringify(payload),snapshot).entries,[['8046',1002,51102]]);
  assert.throws(()=>normalizeTpexAmount(JSON.stringify({...payload,date:'20261203'}),snapshot),/日期/);
  payload.tables[0].data[0][5]='54';
  assert.throws(()=>normalizeTpexAmount(JSON.stringify(payload),snapshot),/對齊/);
});

test('same-session AI mask binding replay is deterministic and rejects wrong or missing signed rank bytes',async()=>{
 const {verifyAiRankSource}=await import('../build-ai-screen-v942.mjs');
 const {createHash}=await import('node:crypto');
 const sha=x=>createHash('sha256').update(x).digest('hex');
 const date='2026-12-18',snapshotHash='a'.repeat(64),universe=2;
 const historyBytes=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:snapshotHash,universe});
 const historyManifestHash=sha(historyBytes);
 const rank=(strategyId,code)=>JSON.stringify({schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',date,strategyId,snapshotHash,
   historyManifestHash,verificationStatus:'partial',rows:[{code,date}]});
 const make=(replacement)=>{const ranks=Object.fromEntries([1,2,3,4,5,6].map(i=>[i,rank(i,i===4?replacement:'1101')]));
  const manifestBytes=JSON.stringify({schema:'WEB_STRATEGY_RANK_MANIFEST_V1',date,snapshotHash,historyManifestHash,
   ranks:Object.fromEntries(Object.entries(ranks).map(([i,body])=>[i,sha(body)]))});
  return {date,snapshotHash,universe,historyBytes,manifestBytes,readRank:async i=>ranks[i]};
 };
 const first=await verifyAiRankSource(make('1101')),later=make('2330');
 const next=await verifyAiRankSource(later);
 assert.equal(first.masks.get('1101'),63);
 assert.equal(next.masks.get('1101'),55);
 assert.equal(next.masks.get('2330'),8);
 assert.notEqual(first.rankManifestSha256,next.rankManifestSha256);
 assert.deepEqual(await verifyAiRankSource(later),next);
 await assert.rejects(verifyAiRankSource({...later,readRank:async i=>(await later.readRank(i))+(i===4?' ':'')}));
 await assert.rejects(verifyAiRankSource({...later,historyBytes:historyBytes+' '}));
 await assert.rejects(verifyAiRankSource({...later,snapshotHash:'b'.repeat(64)}));
});

test('verified index session calendar survives annual API rollover and holidays',async()=>{
 const {verifiedAiSessionCalendar}=await import('../../ai-screen-v942-model.mjs');
 const index=JSON.parse(await readFile(new URL('../../data/index/TAIEX.json',import.meta.url)));
 const official={verified:true,coverageYear:'2026',sourceSha256:'a'.repeat(64),dates:['2026-12-24','2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-04']};
 const cal={verifiedSessions:verifiedAiSessionCalendar(official)};
 const legacy={ready:true,closures:[{date:'20270101'}],specialTradingDates:[]};
 for(const moment of ['2026-12-25T07:00Z','2026-12-27T07:00Z','2026-12-28T06:59Z']){
  assert.equal(taipeiLatestScreenDay(legacy,new Date(moment)),'2026-12-24');
  assert.equal(taipeiLatestScreenDay(cal,new Date(moment)),'2026-12-24');
 }
 assert.equal(taipeiLatestScreenDay(cal,new Date('2026-12-28T07:00Z')),'2026-12-28');
 assert.equal(taipeiLatestScreenDay(cal,new Date('2027-01-01T07:00Z')),'2026-12-31');
 assert.equal(taipeiLatestScreenDay(cal,new Date('2027-01-05T07:00Z')),null);
 assert.equal(verifiedAiSessionCalendar({...official,sourceSha256:'bad'}),null);
 assert.equal(verifiedAiSessionCalendar({...official,dates:['2026-12-31','2026-12-24']}),null);
 if(String(index.tradingCalendar.coverageYear)==='2026'){
  const verified=verifiedAiSessionCalendar(index.tradingCalendar);
  assert.ok(verified);
  assert.equal(taipeiLatestScreenDay({verifiedSessions:verified},new Date('2026-12-25T07:00Z')),'2026-12-24');
 }
});

test('AI supplement refresh is idempotent on the exact committed release',async()=>{
 const {tpexSupplementPlan}=await import('../collect-ai-screen-tpex-v942.mjs');
 const root=new URL('../../',import.meta.url);
 const read=async p=>JSON.parse(await readFile(new URL(p,root)));
 const market=await read('data/market/latest.json'),index=await read('data/index/TAIEX.json'),screen=await read('data/ai-screen/latest.json');
 if(market.tradeDateIso!=='2026-12-18'||index.closeDate!==market.tradeDateIso||screen.date!==market.tradeDateIso)return;
 const args={root:(await import('node:url')).fileURLToPath(root),market,index,screen};
 const receipt=await read('data/ai-screen/tpex/2026-12-15.json');
 assert.equal(receipt.entries.length,848);
 assert.equal(receipt.sourceSha256,'34f579dd36a8b88c7b3335a2336ddc11d7268d0f23e355582c9b1c69e128f537');
 assert.equal(screen.coverage.TPEX.scored,122);
 const current=await tpexSupplementPlan(args);
 assert.deepEqual(current.pending,[]);
 assert.equal(current.refreshAI,false);
 const unbound=await tpexSupplementPlan({...args,screen:{...screen,tpexReceipts:[]}});
 assert.ok(unbound.unincorporated.includes('2026-12-15'));
 assert.equal(unbound.refreshAI,true);
});

test('same-session chips audit supplies only exact official TPEx bytes, never a stale or incomplete audit',async()=>{
 const {readAuditedTpexAmount}=await import('../collect-ai-screen-tpex-v942.mjs');
 const {sourceUrl}=await import('../build-official-research-history.mjs');
 const {createHash}=await import('node:crypto');
 const {mkdtemp,mkdir,writeFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const root=await mkdtemp(join(tmpdir(),'ai-audit-'));
 try{
   const dir=join(root,'turnover-audit');await mkdir(dir);
   const days=Array.from({length:20},(_,i)=>'2026-12-'+String(i+1).padStart(2,'0'));
   const date=days.at(-1),day=days.at(-2);
   const snapshot={tradeDateIso:day,contentSha256:'a'.repeat(64),rows:[{code:'8046',market:'TPEX',quoteDate:day.replaceAll('-',''),open:51,close:51,low:50,high:52}]};
   const body=JSON.stringify({stat:'ok',date:day.replaceAll('-',''),tables:[{fields:['代號','名稱','收盤','漲跌','開盤','最高','最低','均價','成交股數','成交金額(元)'],data:[['8046','南電','51','0','51','52','50','51','1,002','51,102']]}]});
   const sha=v=>createHash('sha256').update(v).digest('hex');
   const report={schema:'V935_TURNOVER_MATCH_AUDIT_V1',tradeDate:date,dates:days,expectedReceipts:40,verifiedReceipts:40,counts:{missingArchive:0,missingQuote:0,missingSource:0},
     summaries:days.map(d=>({date:d,sources:['TWSE','TPEX'].map(m=>({date:d,market:m,verified:true,url:sourceUrl(m,d),sha256:d===day&&m==='TPEX'?sha(body):'b'.repeat(64)}))}))};
   const rawFile=join(dir,day+'-TPEX.raw'),summary=join(dir,'summary.json');
   await writeFile(rawFile,body);await writeFile(summary,JSON.stringify(report));
   assert.deepEqual((await readAuditedTpexAmount(root,day,date,snapshot)).entries,[['8046',1002,51102]]);
   assert.equal(await readAuditedTpexAmount(root,day,'2026-12-21',snapshot),null);
   assert.equal(await readAuditedTpexAmount(root,day,date,{...snapshot,tradeDateIso:date}),null);
   for(const change of [{verifiedReceipts:39},{counts:{...report.counts,missingSource:1}},{summaries:report.summaries.slice(1)}]){
     await writeFile(summary,JSON.stringify({...report,...change}));
     assert.equal(await readAuditedTpexAmount(root,day,date,snapshot),null);
   }
   await writeFile(summary,JSON.stringify(report));await writeFile(rawFile,body+' ');
   assert.equal(await readAuditedTpexAmount(root,day,date,snapshot),null);
 }finally{await rm(root,{recursive:true,force:true});}
});
