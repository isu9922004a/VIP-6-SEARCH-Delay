'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const read = require('../read-verified-macd-rank.cjs');
const {VERSION} = require('../../enhanced-macd-v923.js');
const date = '2026-12-14', hash = 'a'.repeat(64);
const sessions = Array.from({length:100},(_,i)=>new Date(Date.parse(date)-(99-i)*864e5).toISOString().slice(0,10));
const market = {tradeDateIso:date,contentSha256:hash,rows:[{code:'6757'}]};
const domains={TWSE:'www.twse.com.tw',TPEX:'www.tpex.org.tw'};
function fixture(){
  const candidate={code:'6757',name:'台灣虎航',market:'TWSE',date,close:54.9,qualifiesA:true,
    gates:{cross:true,volume:true,capital:true},score:{total:47.433},previousMacd:{},macd:{},
    riskFlags:[],capital:4595300000,volumeRatio:4.093};
  const priorDay=structuredClone(candidate);
  return {schema:'ENHANCED_MACD_SCAN_V2',version:VERSION,date,snapshotHash:hash,volumeUnit:'shares',capitalUnit:'NTD',
    priceBasis:'UNADJUSTED_OFFICIAL_OHLC',sessions:[...sessions],
    sources:Object.entries(domains).flatMap(([market,domain])=>['quotes','companies','status'].map(dataset=>({market,dataset,date,
      status:200,sha256:hash,source:'https://'+domain+'/official'}))),
    historySources:sessions.flatMap(date=>Object.entries(domains).map(([market,domain])=>({market,date,sha256:hash,source:'https://'+domain+'/history'}))),
    result:{date,complete:true,total:1998,pool:{TWSE:{total:1098,common:1088},TPEX:{total:900,common:900}},
      errors:[],incomplete:[],qualified:[candidate],top8:[priorDay]}};
}
test('archived MACD output preserves the website rank, score, precision and coverage',()=>{
  const got=read(fixture(),market,date);
  assert.equal(got.total,1998);
  assert.equal(got.complete,true);
  assert.equal(got.formal,1);
  assert.deepEqual(got.rows,[{code:'6757',name:'台灣虎航',close:54.9,date,score:47.433,volumeRatio:4.09,capital:4595300000}]);
  assert.deepEqual(got.rows,got.top8);
});
test('a valid, complete archive with no candidates remains empty',()=>{
  const f=fixture();f.result.qualified=[];f.result.top8=[];assert.equal(read(f,market,date).formal,0);
});
for(const [label,mutate,expected] of [
  ['stale date',f=>{f.date='2026-12-11'},/official session/],
  ['same date, different market snapshot',f=>{f.snapshotHash='b'.repeat(64)},/official session/],
  ['missing receipt',f=>{f.sources.pop()},/source receipts/],
  ['untrusted source',f=>{f.sources[0].source='https://tpex.org.tw.example/receipt'},/source receipts/],
  ['duplicate history receipt',f=>{f.historySources[0]=f.historySources[1]},/historical receipts/],
  ['incomplete row',f=>{f.result.incomplete.push({code:'6757'})},/incomplete coverage/],
  ['reversed top ranks',f=>{f.result.top8=[]},/candidate order/],
  ['failed candidate gate',f=>{f.result.qualified[0].gates.capital=false},/candidate invalid/],
]) test('rejects '+label,()=>{const f=fixture();mutate(f);assert.throws(()=>read(f,market,date),expected)});
