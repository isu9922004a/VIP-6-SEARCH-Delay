'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const {stockReportVolume,stockReportVolumeFromSnapshot}=require('../../lifeline-structure-source-v936.js');
const {certifyVolume,hasVolumeProof,monthUrl}=require('../update-index-snapshot.cjs');
const latest=require('../../data/index/TAIEX.json');
for(const code of ['2330','8299'])test(code+' only plots one bound official share series',()=>{
 const stock=require('../../data/research/2026-12-04/'+code+'.json'),study={code,dataAsOf:stock.closeDate},input=stock.dailySeries;
 const r=stockReportVolume(stock,study,input);assert.ok(r?.verified);assert.equal(r.last,input.at(-1).volume);assert.equal(r.average5,input.slice(-6,-1).reduce((a,b)=>a+b.volume,0)/5);
 for(const invalid of [{...stock,volumeUnit:'lots'},{...stock,stock:'2002'},{...stock,completed:false},{...stock,closeDate:'2026-12-03'},
  {...stock,officialArchiveEvidence:{...stock.officialArchiveEvidence,sourceDays:stock.officialArchiveEvidence.sourceDays.slice(0,-1)}}])
  assert.equal(stockReportVolume(invalid,study,input),null);
 const rows=structuredClone(input);rows.at(-20).volume+=1;
 assert.equal(stockReportVolume(stock,study,rows),null);
 assert.equal(stockReportVolume(stock,{...study,sourceVolumeAudit:{uncertain:true}},input),null);
});
test('normal stock search carries a linked archive proof but not the raw receipt',()=>{
 const stock=require('../../data/research/2026-12-04/2330.json');
 const item=require('../../data/research/manifest.json').stocks['2330'];
 const proof={code:stock.stock,date:stock.closeDate,market:stock.market,sha256:item.sha256,historyFingerprint:stock.officialArchiveEvidence.historyFingerprint};
 const source={...stock,officialHistoryEvidence:proof};delete source.officialArchiveEvidence;
 const study={code:stock.stock,dataAsOf:stock.closeDate},rows=stock.dailySeries.slice(-61);
 assert.equal(stockReportVolumeFromSnapshot(source,study,rows,stock,proof)?.last,28455807);
 assert.equal(stockReportVolumeFromSnapshot(source,study,rows,stock,null),null);
 assert.equal(stockReportVolumeFromSnapshot({...source,officialHistoryEvidence:{...proof,sha256:'f'.repeat(64)}},study,rows,stock,proof),null);
 assert.equal(stockReportVolumeFromSnapshot(source,{...study,sourceVolumeAudit:{uncertain:true}},rows,stock,proof),null);
 const mismatch=structuredClone(rows);mismatch.at(-1).volume++;
 assert.equal(stockReportVolumeFromSnapshot(source,study,mismatch,stock,proof),null);
});
test('TAIEX certifies exact shares, closes and months across the full 35-session window',()=>{
 assert.equal(hasVolumeProof(latest),true);assert.equal(latest.sourceReceipt.confirmedShares['2026-12-04'],10774189769);
 const x=structuredClone(latest),tail=x.dailySeries.slice(-35),months=[...new Set(tail.map(b=>b.date.slice(0,7)))];
 const samples=months.map(month=>({month,url:monthUrl(month),payload:{stat:'OK',date:month.replace('-','')+'01',fields:['日期','成交股數','發行量加權股價指數'],data:tail.filter(b=>b.date.startsWith(month)).map(b=>[b.date,b.volume,b.close])}}));
 delete x.sourceReceipt.confirmedShares;delete x.sourceReceipt.shareChecks;assert.equal(hasVolumeProof(x),false);
 const certified=certifyVolume(x,samples);assert.equal(hasVolumeProof(certified),true);assert.equal(certified.dailySeries,x.dailySeries);
 assert.throws(()=>certifyVolume(x,samples.slice(1)),/缺少/);
 samples[0].payload.data[0][1]+=1;assert.throws(()=>certifyVolume(x,samples),/不一致/);
});
