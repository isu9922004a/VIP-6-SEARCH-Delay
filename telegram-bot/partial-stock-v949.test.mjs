import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {getStock,getStockByName} from './core.mjs';
import {htmlChunks} from './transport-v930.mjs';

const date='2026-12-11';
const load=path=>readFileSync(new URL('../data/'+path,import.meta.url));
const snapshot=load('market/archive/'+date+'.json');
const digest=JSON.parse(snapshot).contentSha256;
function fixture(code,modify=()=>{}){
 const path=date+'/'+code+'.json',raw=JSON.parse(load('research/'+path));
 const bars=raw.dailySeries.length,entry={code,path,bars,ready:bars>=63,missing:0,zero:0,name:raw.name,market:raw.market};
 const manifest={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[code]:entry},
  researchSessions:raw.tradingCalendar.dates,snapshotContentSha256:digest};
 const mock={entry,manifest,raw,market:snapshot};
 modify(mock);
 const bytes=JSON.stringify(raw);
 entry.sha256??=createHash('sha256').update(bytes).digest('hex');
 return async url=>{
  if(url.endsWith('/research/manifest.json'))return Response.json(manifest);
  if(url.endsWith('/research/'+path))return new Response(bytes);
  if(!entry.ready&&url.endsWith('/market/latest.json'))return new Response(mock.market);
  throw Error('unexpected request '+url);
 };
}

test('3158 by name and code gets only the verified 32-session window',async()=>{
 const fetcher=fixture('3158');
 const text=await getStock('3158',date,fetcher);
 assert.equal(await getStockByName('嘉實',date,fetcher),text);
 for(const value of ['3158 嘉實（電子-資訊服務）｜2026-12-11 盤後','84.50 元','+0.40 元（0.48%）','10.468 張（10,468 股）',
  '上櫃｜資訊服務業｜成交金額 87.96 萬元','20 日量比','RSI5','0.23 倍','MA5）82.80 元','MA10）83.23 元','MA20）82.45 元','2026-10-29','連續 32 個交易日','還需連續 31 個有效交易日'])
  assert.ok(text.includes(value),value);
 assert.doesNotMatch(text,/🏆|型態 \d+ 分|高風險|低風險|NaN|undefined/);
 const [first,...other]=text.split('\n\n━━━━━━━━━━━━━━\n\n');
 assert.match(first,/突破狀態｜[^\n]*\n\n🎯 買進與停損參考/);
 assert.doesNotMatch(text,/） |買進觸發價|賣出停損參考價/);
 assert.match(other[0],/📐 波段目標測算（N 字結構）/);
 assert.doesNotMatch(other.join('\n'),/買進觸發價|賣出停損參考價/);
 assert.equal(htmlChunks(text).length,1);
});

test('1–62 sessions only provide available indicators, 63 ready sessions keep full analysis',async()=>{
 for(const [code,n] of Object.entries({1418:1,1264:4,1439:5,1259:6,1583:9,1813:10,6641:19,2754:20,6129:60,7825:62})){
  const text=await getStock(code,date,fixture(code));
  assert.ok(text.includes('連續 '+n+' 個交易日')&&text.includes('單日總成交量'));
  for(const length of [5,10,20])assert.equal(text.includes('（MA'+length+'）'),n>=length);
  assert.equal(text.includes('前五天平均'),n>=6);
  assert.doesNotMatch(text,/🏆|型態 \d+ 分|三叉戟壓力線：|生命線：/);
 }
 const full=await getStock('2945',date,fixture('2945'));
 assert.match(full,/🏆 總評：莎拉老師型態 \d+ 分/);
 assert.doesNotMatch(full,/基本行情/);
});

test('no fallback on stale, altered, interrupted or contradictory records',async()=>{
 for(const change of [
  x=>x.manifest.date='2026-12-10',x=>x.manifest.verified=false,x=>x.entry.ready=undefined,
  x=>x.entry.ready=true,x=>x.entry.bars++,x=>x.entry.sha256='0'.repeat(64),
  x=>x.raw.stock='6161',x=>x.raw.completed=false,x=>x.raw.volumeUnit='lots',
  x=>x.raw.dailySeries[0].volume=0,x=>x.raw.canonicalBars[1].close++,
  x=>x.manifest.researchSessions.splice(-3,1),x=>x.manifest.snapshotContentSha256='0'.repeat(64),
  x=>x.market=snapshot.toString().replace('"code":"3158"','"code":"9999"'),
  x=>{x.raw.dailySeries.at(-1).volume++;x.raw.canonicalBars.at(-1).volume++;}
 ]){
  await assert.rejects(getStock('3158',date,fixture('3158',change)),/STOCK_(MANIFEST_OR_DATE_INVALID|ARCHIVE_MISMATCH|PARTIAL_UNVERIFIED)/);
 }
});


test('verified short-history report can show independent fundamentals without issuing a signal',async()=>{
 const base=fixture('3158');
 const fetcher=async url=>url.endsWith('/fundamental-check/latest.json')?Response.json({
  schema:'FUNDAMENTAL_CHECK_V953',asOf:date,rows:{3158:{market:'TPEX',
   revenueMonth:'2026-11',revenue3mYoYPct:-1.2,quarter:null,quarterBasis:null,operatingMarginPct:null,operatingMarginYoyPp:null}}
 }):base(url);
 const text=await getStock('3158',date,fetcher);
 assert.match(text,/🏢 本業確認卡\n・近 3 月營收年增 -1\.20%/);
 assert.doesNotMatch(text,/🏆 總評|買進觸發價/);
 assert.equal(htmlChunks(text).length,1);
});
