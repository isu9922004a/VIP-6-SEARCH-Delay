import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dailyRebound,createStockRebound,indexRebound} from '../../rebound-v966.mjs';
import {loadLongHistory,verifiedLongHistoryRecord} from '../../stock-long-history-v964.mjs';
import {verifiedPriceRelease,stockConclusion} from '../../price-window.mjs';
import {formatSummary,verdict} from '../../telegram-bot/stock-summary.mjs';
const stockRebound=createStockRebound(verifiedLongHistoryRecord);
const b=closes=>closes.map((close,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:close,close,high:close+.1,low:close-.1,volume:1000000}));
test('61 completed bars; uptrend expansion, genuine weak rebound, compression, falling day',()=>{
 const rising=b(Array.from({length:61},(_,i)=>100+i*i/200));
 const strong=dailyRebound(rising,{volumeVerified:true});
 assert.equal(strong.state,'STRONG');assert.equal(strong.extra,false);
 rising.at(-1).volume=1500000;assert.equal(dailyRebound(rising,{volumeVerified:true}).extra,true);
 assert.equal(dailyRebound(rising,{volumeVerified:false}).extra,false);
 const weak=b([...Array.from({length:60},(_,i)=>200-i),142]);
 assert.equal(dailyRebound(weak).state,'WEAK');assert.match(dailyRebound(weak).label,/弱勢反彈/);
 assert.equal(dailyRebound(b(Array(61).fill(100))).state,'WAIT');
 rising.at(-1).close=10;assert.equal(dailyRebound(rising).state,'PENDING');
 assert.equal(dailyRebound(weak.slice(1)).state,'PENDING');
});
test('official index receipt, calendar gaps, dates and noncompleted data fail closed',()=>{
 const bars=b(Array.from({length:61},(_,i)=>100+i*i/200)),date=bars.at(-1).date;
 const index={symbol:'TAIEX',market:'TWSE_INDEX',instrumentType:'TAIEX',completed:true,closeDate:date,close:bars.at(-1).close,
  dailySeries:bars,dailySeriesMeta:{onlyCompletedBars:true,lastDate:date},priceAdjustment:{basis:'OFFICIAL_INDEX_LEVEL',verified:true},
  sourceReceipt:{sha256:'a'.repeat(64),expectedCompletedDate:date},tradingCalendar:{verified:true,dates:bars.map(b=>b.date)}};
 assert.equal(indexRebound(index,date).state,'STRONG');
 for(const mutate of [x=>x.completed=false,x=>x.sourceReceipt.expectedCompletedDate='2026-01-01',x=>x.tradingCalendar.dates.splice(10,1),x=>x.dailySeries[20].date='2026-01-01',x=>x.priceAdjustment.verified=false]){
  const y=structuredClone(index);mutate(y);assert.equal(indexRebound(y,date).state,'PENDING');
 }
 assert.equal(indexRebound(index,'2026-01-01').state,'PENDING');
});
test('current sealed stock report, comparable window and index: no new verdict or price',async t=>{
 const root=new URL('../../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8');
 const long=JSON.parse(read('data/long-history/shards/TWSE-2.json')),date=long.date,code='2385';
 const rawBytes=read('data/research/'+date+'/'+code+'.json'),raw=JSON.parse(rawBytes);
 const proof={date,code,market:raw.market,sha256:createHash('sha256').update(rawBytes).digest('hex')},snapshotHash=long.snapshotHash;
 const release=await verifiedPriceRelease(read,{date,snapshotHash});
 const ctx=await loadLongHistory(read,{raw,proof,snapshotHash,historyManifestHash:release?.historyManifestHash,preferShard:true});
 const view=stockConclusion(raw,proof,release);
 if(view.state!=='RESEARCH_ONLY'||!ctx||ctx.record.verifiedSessions<61||ctx.record.reportOverlap<61)return t.skip('current real report has insufficient comparable history');
 const r=stockRebound({raw,proof,release,longHistory:ctx,snapshotHash,view});assert.notEqual(r.state,'PENDING');assert.equal(r.date,date);
 assert.equal(stockRebound({raw,proof,release,longHistory:{...ctx},snapshotHash,view}).state,'PENDING');
 assert.equal(stockRebound({raw:{...raw,corporateActions:[{date}]},proof,release,longHistory:ctx,snapshotHash,view}).state,'PENDING');
 assert.equal(stockRebound({raw,proof,release,longHistory:ctx,snapshotHash,view:{state:'DATA_INSUFFICIENT'}}).state,'PENDING');
 const m={code,name:raw.name,date,close:raw.close,verified:true,ma5:raw.close,ma20:raw.close,priorHigh:raw.close,high:raw.close,low:raw.close,grade:'D',score:40,supports:[],levels:[]};
 const old=formatSummary(m),next=formatSummary({...m,rebound:r});assert.match(next,/真假反彈/);assert.equal(next.replace(/^• 真假反彈.*\n/m,''),old);
 assert.deepEqual(verdict(m),verdict({...m,rebound:r}));
 const idx=JSON.parse(read('data/index/TAIEX.json'));assert.notEqual(indexRebound(idx,idx.closeDate).state,'PENDING');
});

test('read-only market sidecar checks date and calendar before classifying',async()=>{
 const {verifiedMarketRebound}=await import('../../market-rebound-v966.mjs');
 const freshness=(await import('../../research-v83/market-freshness.js')).default;
 const index=JSON.parse(readFileSync(new URL('../../data/index/TAIEX.json',import.meta.url),'utf8'));
 const now=new Date(index.closeDate+'T11:00:00Z');
 assert.deepEqual(verifiedMarketRebound(index,{now,freshness}),indexRebound(index,index.closeDate));
 const stale=structuredClone(index);
 stale.tradingCalendar.dates=[...stale.tradingCalendar.dates.filter(d=>d<=index.closeDate),'2099-01-02'];
 assert.equal(verifiedMarketRebound(stale,{now:new Date('2099-01-02T11:00:00Z'),freshness}).state,'PENDING');
 assert.equal(verifiedMarketRebound({...index,tradingCalendar:{verified:false}},{now,freshness}).state,'PENDING');
});
