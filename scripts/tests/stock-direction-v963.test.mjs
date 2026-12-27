import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildDirectionCheck,loadDirectionFlow,directionMacd,directionRsi} from '../../stock-direction-v963.mjs';
import {verifiedPriceRelease} from '../../price-window.mjs';
import indicator from '../../indicator-multi-v1.js';
import {readFile} from 'node:fs/promises';

const hash='a'.repeat(64),code='3042',market='TWSE';
const days=Array.from({length:90},(_,i)=>new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10));
const date=days.at(-1);
function fixture(direction=1,{actionVerified=true,shortOnly=false,flowDirection=direction}={}){
 const closes=days.map((_,i)=>100+direction*(i*.2+i*i*.01));
 // Make a downtrend positive throughout.
 if(direction<0)closes.forEach((v,i)=>closes[i]=200+direction*(i*.2+i*i*.01));
 const bars=days.map((d,i)=>({date:d,open:closes[i]-.1,high:closes[i]+1,low:closes[i]-1,close:closes[i],volume:1000000}));
 const take=shortOnly?bars.slice(-26):bars;
 const raw={stock:code,name:'樣本',market,securityType:'COMMON_STOCK',closeDate:date,close:bars.at(-1).close,completed:true,isComplete:true,suspended:false,tickRuleVerified:true,volumeUnit:'shares',
  tradingCalendar:{verified:true,source:'交易所',dates:days},dailySeriesMeta:{onlyCompletedBars:true,lastDate:date},
  priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC',corporateActionsVerified:actionVerified},
  canonicalBars:take,dailySeries:structuredClone(take),corporateActions:[],
  officialArchiveEvidence:{schema:'OFFICIAL_RESEARCH_ARCHIVE_V1',stock:code,market,date,sourceDays:take.map(b=>({date:b.date,source:'official',sourceSha256:hash}))}};
 const proof={code,market,date,sha256:hash};
 const release={schema:'PRICE_WINDOW_V1',date,snapshotHash:hash,historyManifestHash:hash,dates:days.slice(-26),
 records:{[code]:{market,state:'ALIGNED',sha256:hash}},sources:{[market]:[{market,sha256:hash,rows:[]}]}};
 const rows=days.slice(-20).map(d=>[d,flowDirection,flowDirection,flowDirection,flowDirection*3]);
 const flow={date,code,market,snapshotHash:hash,sourceSha256:hash,dates:days.slice(-20),rows};
 return {raw,proof,release,flow,snapshotHash:hash};
}
test('same-direction complete observations are directional only; existing MACD recurrence and Wilder RSI',()=>{
 for(const side of [1,-1]){
  const f=fixture(side),r=buildDirectionCheck(f);
  assert.equal(r.momentum.state,side>0?'BULL':'BEAR');assert.equal(r.trend.state,r.momentum.state);assert.equal(r.chips.state,r.momentum.state);
  assert.equal(r.summary.verifiedCount,3);assert.equal(r.summary.state,r.momentum.state);
  assert.match(r.lines[3],/三項方向一致.*不是買賣訊號/);
  assert.equal(r.momentum.rsi5,side>0?100:0);
  const m=indicator.macd(f.raw.dailySeries).at(-1);
  assert.ok(Math.abs(m.hist-r.momentum.macd.hist)<.0001);
 }
});
test('26 comparable sessions never invent long MACD or MA60; actions missing long only preliminary',()=>{
 for(const f of [fixture(1,{shortOnly:true}),fixture(1,{actionVerified:false})]){
  const r=buildDirectionCheck(f);
  assert.equal(r.momentum.state,'PRELIMINARY');assert.equal(r.momentum.macd,null);assert.equal(r.trend.ma60,null);
  assert.equal(r.summary.verifiedCount,2);assert.equal(r.summary.state,'PENDING');assert.match(r.lines[0],/MACD.*待核對/);
 }
});
test('price data stale, mismatched, corporate action or invalid rows fail closed independently of chips',()=>{
 for(const patch of [
  f=>f.proof.date='2026-01-01',
  f=>f.proof.sha256='b'.repeat(64),
  f=>f.release.records[code].state='EX_RIGHTS',
  f=>f.release.sources[market][0].rows=[[date,code]],
  f=>f.raw.corporateActions=[{date}],
  f=>f.raw.canonicalBars.at(-1).close+=1,
  f=>f.release.dates.splice(2,1),
  f=>f.raw.tradingCalendar.dates.splice(80,1),
 ]){
  const f=fixture();patch(f);const r=buildDirectionCheck(f);
  assert.equal(r.momentum.state,'PENDING');assert.equal(r.trend.state,'PENDING');assert.equal(r.summary.state,'PENDING');
 }
});
test('mix, missing rows, opposite day and institutional directions do not manufacture agreement',()=>{
 let f=fixture(1,{flowDirection:-1}),r=buildDirectionCheck(f);
 assert.equal(r.summary.state,'MIXED');assert.equal(r.summary.verifiedCount,3);
 f=fixture();f.flow.rows.slice(-5).forEach(row=>row.splice(1,4,-.5,-.5,-.5,-1.5));
 r=buildDirectionCheck(f);assert.equal(r.chips.state,'MIXED');assert.match(r.chips.text,/最近5天偏賣，拉長到10天仍偏買/);
 f=fixture();f.flow.rows.at(-1).splice(1,4,-1,-1,-1,-3);r=buildDirectionCheck(f);
 assert.equal(r.chips.state,'BULL');assert.match(r.chips.text,/轉向仍需觀察/);
 for(const patch of [g=>g.flow=null,g=>g.flow.market='TPEX',g=>g.flow.snapshotHash='b'.repeat(64),g=>g.flow.rows.pop(),g=>g.flow.rows.at(-1)[4]=999]){
  f=fixture();patch(f);r=buildDirectionCheck(f);assert.equal(r.chips.state,'PENDING');assert.equal(r.summary.verifiedCount,2);
 }
});
test('negative but shrinking MACD histogram is cooling, never bullish; RSI not fabricated',()=>{
 // Declining trend that flattens but remains negative: MACD still below zero,
 // decreasing negative histogram magnitude. Find a deterministic ending point.
 const f=fixture(-1);
 let found=false;
 for(let n=1;n<20;n++){
  const g=fixture(-1),b=g.raw.canonicalBars,start=b.length-n;
  for(let i=start;i<b.length;i++){
   const c=b[i-1].close-.05;
   Object.assign(b[i],{open:c+.1,close:c,high:c+1,low:c-1});
  }
  g.raw.dailySeries=structuredClone(b);g.raw.close=b.at(-1).close;
  const m=directionMacd(b);
  if(m.hist<0&&m.hist>m.prevHist){
   const r=buildDirectionCheck(g);assert.match(r.momentum.text,/空方力道降溫，不等於轉多/);assert.notEqual(r.momentum.state,'BULL');found=true;break;
  }
 }
 assert.ok(found);
 assert.equal(directionRsi([{close:1}],5),null);
});
test('institutional download independently checks exact hash, date, market identity and 20 sessions',async()=>{
 const f=fixture(),id='c'.repeat(20),path='releases/'+id+'/stocks-latest.json';
 const c={schema:'V930_CHIPS_STOCKS_V1',productionReady:true,scope:'FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT',tradeDate:date,releaseId:id,sourceSnapshotHash:hash,dates:f.flow.dates,stocks:{[code]:{market,n:f.raw.name,s:f.flow.rows}}};
 const bytes=()=>JSON.stringify(c),m={schema:'V930_CHIPS_MANIFEST_V1',verified:true,productionReady:true,releaseApproved:true,sourceSnapshotHash:hash,tradeDate:date,releaseId:id,historyDates:c.dates,files:{stocks:{path,sha256:createHash('sha256').update(bytes()).digest('hex')}}};
 const read=p=>p==='data/chips/manifest.json'?JSON.stringify(m):bytes();
 const arg={raw:f.raw,proof:f.proof,snapshotHash:hash};
 assert.ok(await loadDirectionFlow(read,arg));
 c.stocks[code].s[0][1]=4;assert.equal(await loadDirectionFlow(read,arg),null);
 m.files.stocks.sha256=createHash('sha256').update(bytes()).digest('hex');assert.equal(await loadDirectionFlow(read,arg),null);
});
test('historical 3042 user example: use only current sealed data, preserve original prices',async t=>{
 const d='2026-12-24',read=p=>readFile(p,'utf8');
 let rawBytes,marketData;
 try{rawBytes=await read('data/research/'+d+'/3042.json');marketData=JSON.parse(await read('data/market/latest.json'));}catch{return t.skip('fixture unavailable locally');}
 if(marketData.tradeDateIso!==d)return t.skip('market rolled forward');
 const raw=JSON.parse(rawBytes),proof={code:raw.stock,market:raw.market,date:d,sha256:createHash('sha256').update(rawBytes).digest('hex')};
 const release=await verifiedPriceRelease(read,{date:d,snapshotHash:marketData.contentSha256});
 assert.ok(release,'latest verified price window');
 const flow=await loadDirectionFlow(read,{raw,proof,snapshotHash:marketData.contentSha256});
 assert.ok(flow,'official chips coverage');
 const r=buildDirectionCheck({raw,proof,release,flow});
 assert.equal(raw.close,121);assert.equal(r.momentum.state,'PRELIMINARY');assert.equal(r.trend.state,'BEAR');assert.equal(r.chips.state,'MIXED');
 assert.equal(r.momentum.rsi5.toFixed(1),'48.5');assert.equal(Math.round(r.chips.five),-517);assert.equal(Math.round(r.chips.ten),753);
 assert.equal(r.summary.verifiedCount,2);assert.equal(r.summary.state,'PENDING');
});
