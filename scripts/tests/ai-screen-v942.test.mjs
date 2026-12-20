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
