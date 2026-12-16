'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const read=require('../read-verified-low-base-rank.cjs');
const date='2026-12-15', snapshotHash='1'.repeat(64), historyHash='2'.repeat(64);
function fixture(){
 const receipt={date,market:'TPEX',url:'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/12/15&type=EW&response=json',sha256:'3'.repeat(64),count:5};
 const q={code:'1234',name:'測試',market:'TPEX',open:10,high:12,low:9,close:11};
 const f={...q,verified:true,date,tradeValue:600000001,volume:300};
 const candidate={code:q.code,name:q.name,date,close:11,volumeRatioPrev:3,amount:f.tradeValue,volume:f.volume,volumePrev:100,ma20:10,ma20Prev:10,closePrev:9,gatesPassed:3,sourceHash:'5'.repeat(64),historyFingerprint:'checked'};
 return {
  market:{tradeDateIso:date,marketCoverageReady:true,contentSha256:snapshotHash,rows:[q,{code:'5678'}]},
  facts:{schema:'LIFELINE_OFFICIAL_TURNOVER_V97',verified:true,date,snapshotContentSha256:snapshotHash,sources:[{...receipt}],records:{'1234':f}},
  native:{schema:'LOW_BASE_BREAKOUT_ARCHIVE_V1',model:'LOW_BASE_VOLUME_BREAKOUT_V1',version:'V9.30-THREE-GATE',date,snapshotHash,historyManifestHash:historyHash,total:2,marketCoverageReady:true,counts:{PASS:1,FAIL:0,EXCLUDED:0,DATA_ERROR:0,INSUFFICIENT_DATA:1},unavailable:1,complete:false,zeroConfirmed:false,candidates:[candidate],top8:['1234'],fundamentalsConnected:false,fundamentalEvidenceHash:null,performanceBacktest:false,turnoverSupplement:{date,snapshotHash,artifactSha256:'4'.repeat(64),officialReceipt:receipt,matchedEligibleRows:1}}
 };
}
const check=(x,h=historyHash)=>read(x.native,x.market,date,h,x.facts);
test('same-session TPEx evidence supplies formal rows but keeps unavailable stock partial',()=>{
 const rank=check(fixture());
 assert.equal(rank.formal,1); assert.equal(rank.unavailable,1); assert.equal(rank.complete,false);
 assert.deepEqual(rank.top8,rank.rows); assert.equal(rank.rows[0].tradeValue,600000001);
});
test('stale or different official receipts are rejected',()=>{
 let x=fixture(); x.facts.date='2026-12-14'; assert.throws(()=>check(x),/receipt differs/);
 x=fixture(); x.facts.sources[0].sha256='9'.repeat(64); assert.throws(()=>check(x),/receipt differs/);
 assert.throws(()=>check(fixture(),'8'.repeat(64)),/指紋/);
});
test('conflicting turnover and scanner error are rejected',()=>{
 let x=fixture(); x.facts.records['1234'].tradeValue++; assert.throws(()=>check(x),/turnover differs/);
 x=fixture(); x.native.counts.INSUFFICIENT_DATA=0; x.native.counts.DATA_ERROR=1; assert.throws(()=>check(x),/scan error/);
});
