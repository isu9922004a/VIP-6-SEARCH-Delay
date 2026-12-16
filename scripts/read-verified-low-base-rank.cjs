'use strict';
const assert = require('node:assert/strict');
const A = require('../strategy-low-base-archive-v929.js');
const hex = /^[a-f0-9]{64}$/;
const officialUrl = date => 'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+date.replaceAll('-','/')+'&type=EW&response=json';

function readVerifiedLowBaseRank(native, market, date, historyManifestHash, facts) {
  const snapshotHash=market.contentSha256, total=market.rows.length;
  assert.equal(market.tradeDateIso,date);
  assert.equal(market.marketCoverageReady,true);
  assert.ok(hex.test(historyManifestHash));
  const checked=A.validate(native,{date,snapshotHash,historyManifestHash});
  assert.ok(checked.ok, checked.reason);
  assert.equal(native.total,total);
  assert.equal(native.marketCoverageReady,true);
  assert.equal(native.counts.DATA_ERROR,0,'A scan error is not missing history');
  const s=native.turnoverSupplement, r=s?.officialReceipt;
  assert.ok(s && s.date===date && s.snapshotHash===snapshotHash &&
    hex.test(s.artifactSha256) &&
    r?.market==='TPEX' && r.date===date && r.url===officialUrl(date) && hex.test(r.sha256) &&
    Number.isSafeInteger(s.matchedEligibleRows) && s.matchedEligibleRows>0 && s.matchedEligibleRows<=total &&
    Number.isSafeInteger(r.count) && r.count>=s.matchedEligibleRows,
    'Same-session official turnover supplement required');
  assert.ok(facts?.verified===true && facts.schema==='LIFELINE_OFFICIAL_TURNOVER_V97' &&
    facts.date===date && facts.snapshotContentSha256===snapshotHash &&
    facts.sources?.filter(x=>x.market==='TPEX'&&x.date===date&&x.url===r.url&&x.sha256===r.sha256&&x.count===r.count).length===1,
    'Official TPEx source receipt differs from the native rank');
  const byCode=new Map(market.rows.map(q=>[String(q.code),q]));
  assert.equal(byCode.size,total,'Duplicate market identity');
  const rows=native.candidates.map(({code,name,date,close,volumeRatioPrev,amount,ma20,ma20Prev,closePrev,volume})=>{
    const q=byCode.get(code);
    assert.ok(q && q.close===close && q.name===name,'Candidate identity or close differs from official snapshot');
    if(q.market==='TPEX'&&q.tradeValueSource!=='OFFICIAL_REPORTED'){
      const f=facts.records?.[code];
      assert.ok(f?.verified===true && f.market==='TPEX' && f.date===date && f.code===code &&
        f.volume===volume && f.tradeValue===amount && ['open','high','low','close'].every(k=>f[k]===q[k]),
        'Supplemented candidate turnover differs from its official record');
    }
    return {code,name,date,close,volumeRatioPrev,tradeValue:amount,ma20,ma20Prev,closePrev};
  });
  const {INSUFFICIENT_DATA:data,EXCLUDED:excluded}=native.counts;
  const coverage={data,failed:0,pending:0,deferred:0,unparsed:0,excluded};
  // The native archive does not store the same funnel stages as the browser.
  // Do not manufacture intermediate counts.
  return {date,snapshotHash,total,scanned:total,planned:total,deferred:0,complete:native.complete,
    unavailable:data,coverage,formal:rows.length,rows,observations:[],top8:rows.slice(0,8)};
}
module.exports=readVerifiedLowBaseRank;
