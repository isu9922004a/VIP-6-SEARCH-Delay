import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {copyModel,input,output} from '../scripts/build-telegram-stock-site-model.mjs';
import {getStock,summarize,stockTrident} from './core.mjs';
import {stockLesson} from './stock-reply-v949.mjs';
import {officialQuote,stockPostclose,institutionalLines} from './stock-postclose.mjs';
const sha=async bytes=>createHash('sha256').update(bytes instanceof ArrayBuffer?new Uint8Array(bytes):bytes).digest('hex');
const file=path=>readFile(new URL('../'+path,import.meta.url));
const obj=async p=>JSON.parse(await file(p));
const date='2026-12-11',code='3227',path='data/research/'+date+'/'+code+'.json';
const raw=await obj(path),market=await obj('data/market/archive/'+date+'.json');
const liveManifest=await obj('data/research/manifest.json');
const releaseManifest=await obj('data/chips/archive/2026-12-08/e6c41620377af59bb438.json');
const report=summarize(raw,date,code);
const trg=stockTrident(report.rows,report.close);

test('Telegram model is an exact generated copy of the site functions',async()=>{
 assert.equal(await readFile(output,'utf8'),copyModel(await readFile(input,'utf8')));
});

test('original stock query preserves score, grade and risk, then adds audited quote, RSI5 and original N-pattern',async()=>{
 const entry={...liveManifest.stocks[code],ready:true,code,name:raw.name,market:raw.market,path:date+'/'+code+'.json',sha256:await sha(await file(path))};
 const m={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[code]:entry},
  snapshotContentSha256:market.contentSha256,researchSessions:raw.tradingCalendar.dates};
 const reply=await getStock(code,date,async u=>{
  const p=new URL(u).pathname.replace('/VIP-6-SEARCH-Delay/','');
  return p==='data/research/manifest.json'?Response.json(m):p==='data/market/latest.json'?Response.json(market):
   p===path?new Response(await file(path)):new Response(null,{status:404});
 });
 const base=stockLesson(raw,date,{report,name:raw.name,site:'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/',trident:trg});
 assert.equal(reply.replace(/📊 盤後量價補充[\s\S]+?(?=📝 備註)/,''),base);
 assert.match(reply,/原相 3227.*型態 34 分（D 級）.*182\.5 元（\+0\.27%）.*179\.5 元（-1\.37%）/s);
 assert.match(reply,/上櫃｜半導體業｜成交金額 1\.88 億元/);
 assert.match(reply,/走勢階段：箱型整理｜等收盤確認/);
 assert.match(reply,/MA60 183\.43/);
 assert.match(reply,/20 日量比 0\.92 倍.*RSI5 34\.8/);
 assert.match(reply,/B 195｜回檔參考 C 182\.5｜結構防守 A 157/);
 assert.match(reply,/原回檔點 C 已失守/);
 assert.match(reply,/三大法人：同日資料尚未核驗/);
});
test('refuses mismatched market snapshot and never substitutes estimated turnover',async()=>{
 assert.equal(await officialQuote(raw,date,market,'0'.repeat(64),sha),null);
 assert.equal(await officialQuote({...raw,market:'TWSE'},date,market,market.contentSha256,sha),null);
 const q=await officialQuote(raw,date,market,market.contentSha256,sha);
 assert.match(stockPostclose(raw,date,{...q,tradeValueSource:'ESTIMATED'},null,trg),/成交金額 待核驗/);
});
test('checks institutional release digest and distinctly marks December 8 as historical',async()=>{
 const sessions=[...releaseManifest.historyDates,'2026-12-09','2026-12-10',date];
 const read=async p=>{if(p==='data/chips/manifest.json')return {data:releaseManifest};
  const bytes=await file(p);return {data:JSON.parse(bytes),bytes};};
 const lines=await institutionalLines(raw,date,sessions,read,sha);
 assert.match(lines,/同日資料尚未核驗/);
 assert.match(lines,/2026-12-08（歷史參考，不代表基準日）/);
 assert.match(lines,/外資：\+265\.054 張/);
 assert.match(lines,/連 7 日買/);
 const check=await institutionalLines(raw,date,sessions,read,async()=> '0'.repeat(64));
 assert.doesNotMatch(check,/2026-12-08|265/);
});

test('only a same-session matching release permits a directional chips summary',async()=>{
 const sessions=releaseManifest.historyDates;
 const read=async p=>{
  if(p==='data/chips/manifest.json')return {data:releaseManifest};
  const bytes=await file(p);return {data:JSON.parse(bytes),bytes};
 };
 const d=releaseManifest.tradeDate;
 const lines=await institutionalLines(raw,d,sessions,read,sha,releaseManifest.sourceSnapshotHash);
 assert.match(lines,/合計：\+159\.872 張.*近 5 日 \+648\.342 張/);
 assert.match(lines,/合計都買超.*不影響評分/);
 assert.doesNotMatch(lines,/歷史參考/);
 const wrong=await institutionalLines(raw,d,sessions,read,sha,'0'.repeat(64));
 assert.doesNotMatch(wrong,/買超|265/);
});

test('independently verified institutional data is visible even before 63 bars, with no score',async()=>{
 const id='2249',archive=date+'/'+id+'.json',p='data/research/'+archive;
 const record=await obj(p);
 const entry={code:id,ready:false,name:record.name,market:record.market,bars:record.dailySeries.length,
  zero:0,missing:0,path:archive,sha256:await sha(await file(p))};
 const m={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[id]:entry},
  snapshotContentSha256:market.contentSha256,researchSessions:record.tradingCalendar.dates};
 const reply=await getStock(id,date,async u=>{
  const url=new URL(u).pathname.replace('/VIP-6-SEARCH-Delay/','');
  if(url==='data/research/manifest.json')return Response.json(m);
  if(url==='data/market/latest.json')return Response.json(market);
  if(url==='data/chips/manifest.json')return Response.json(releaseManifest);
  if(url===p||url==='data/chips/'+releaseManifest.files.stocks.path)return new Response(await file(url));
  throw Error(url);
 });
 assert.match(reply,/基本行情.*連續 35 個交易日.*2026-12-08（歷史參考.*外資：\+20 張.*合計：\+17 張/s);
 assert.doesNotMatch(reply,/🏆|型態 \d+ 分|合計都買超/);
});
