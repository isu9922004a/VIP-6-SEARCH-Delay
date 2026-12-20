import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {appendDailyFundamentals,fundamentalCheckLines,loadFundamentalCheck} from './fundamental-check.mjs';
import {guideReport} from './pattern-guide-v948.mjs';
import {collectDailyPush} from './worker.mjs';
import indexAssets from './site-assets.mjs';

const date='2026-12-14';
const source={schema:'FUNDAMENTAL_CHECK_V953',asOf:date,rows:{'2330':{
 market:'TWSE',revenueMonth:'2026-11',revenue3mYoYPct:15,quarter:'2026-Q3',quarterBasis:'YTD',
 operatingMarginPct:50.1,operatingMarginYoyPp:null
}}};
const quote={code:'2330',name:'台積電',market:'TWSE',quoteDate:date.replaceAll('-',''),industryName:'半導體業'};
const market={tradeDate:quote.quoteDate,tradeDateIso:date,marketCoverageReady:true,rows:[quote],counts:{totalRows:1}};
const hash=createHash('sha256').update(JSON.stringify(market)).digest('hex');
const calendar={verified:true,sourceSnapshotDate:date,dates:[date],sourceSnapshotHash:hash};
const row='2330 台積電｜2,010 元';
const fetcherFor=(s)=>async url=>Response.json(url.includes('/fundamental-check/')?s:url.endsWith('/research-calendar.json')?calendar:url.endsWith('/market/latest.json')?{...market,contentSha256:hash}:null);
test('snapshot is optional, dated, schema-gated, market-matched, and uses the verified quarter basis',async()=>{
 for(const bad of [null,{...source,schema:'wrong'},{...source,asOf:'2026-12-15'},{...source,asOf:'2026-02-30'},{...source,rows:[]}]){
  assert.equal(await loadFundamentalCheck(date,fetcherFor(bad)),null);
 }
 assert.equal(await loadFundamentalCheck('2026-12-13',fetcherFor(source)),null);
 assert.equal(await loadFundamentalCheck(date,async()=>{throw Error('offline');}),null);
 const s=await loadFundamentalCheck(date,fetcherFor(source));
 const card=fundamentalCheckLines(s,'2330','TWSE').join('\n');
 assert.match(card,/近 3 月營收年增 \+15\.00%（截至 2026-11）/);
 assert.match(card,/2026 Q3 累計營益率 50\.10%，年變動待核對/);
 assert.match(card,/資料核對日：2026-12-14/);
 assert.match(fundamentalCheckLines(s,'2330','TPEX').join('\n'),/本業資料待核對/);
 const single={...s,rows:{'2330':{...s.rows['2330'],quarterBasis:'SINGLE',operatingMarginYoyPp:-1}}};
 assert.match(fundamentalCheckLines(single,'2330','TWSE').join('\n'),/單季營益率.*-1\.00 個百分點/);
 const pending={...s,rows:{'2330':{...s.rows['2330'],quarter:'2026-Q4',revenueMonth:'2026-12'}}};
 assert.match(fundamentalCheckLines(pending,'2330','TWSE').join('\n'),/本業資料待核對/);
});
test('attach after rank reason only and never replace text on identity mismatch',()=>{
 const industries=new Map([['2330',{name:'台積電',market:'TWSE'}]]);
 const rendered=row+'｜入選：單純展示\n　其餘原樣';
 assert.match(appendDailyFundamentals(row,rendered,industries,source),/入選：單純展示\n　🏢 本業：.*\n　其餘原樣/);
 assert.equal(appendDailyFundamentals(row.replace('台積電','台積錯'),rendered,industries,source),rendered);
 assert.equal(appendDailyFundamentals(row,row,industries,source),row);
 assert.equal(appendDailyFundamentals(row,rendered,industries,null),rendered);
});
test('manual and scheduled daily show the new note only on validated formal rows',async()=>{
 const fetcher=fetcherFor(source);
 const input='4｜主力生命線成本｜'+date+'\n1. '+row+'\n觀察名單（不列正式候選）\n1. '+row;
 const text=await guideReport(input,date,fetcher,{daily:true});
 assert.equal(text.match(/🏢 本業：/g)?.length,1);
 assert.match(text,/  ├ ✅ 入選：[^\n]+\n  └ 🏢 本業：[^\n]+\n  │   [^\n]+\n\n👀 觀察名單/);
 const r={date,verified:true,name:'策略',complete:true,formal:1,unavailable:0,rows:[row],observations:[row]};
 const opts={date,now:new Date(date+'T10:00:00Z'),fetcher,loadMarket:async()=>({date,text:'市場'}),loadStrategy:async n=>({ready:true,dailyRank:{...r,strategy:n}})};
 const parts=await collectDailyPush(opts);
 assert.equal(parts.filter(p=>p.includes('🏢 本業：')).length,6);
 assert.ok(parts.filter(p=>p.includes('🏢 本業：')).every(p=>p.match(/🏢 本業：/g).length===1));
 assert.ok(parts.every(p=>p.length<=4096));
 const without=await collectDailyPush({...opts,fetcher:fetcherFor(null)});
 assert.equal(without.length,parts.length);
 assert.ok(without.every(p=>!p.includes('🏢 本業：')));
});
test('static binding allows only the exact snapshot path',async t=>{
 const mock=t.mock.method(globalThis,'fetch',async()=>Response.json(source));
 assert.equal((await indexAssets.fetch(new Request('https://site-assets.internal/data/fundamental-check/latest.json'))).status,200);
 assert.equal((await indexAssets.fetch(new Request('https://site-assets.internal/data/fundamental-check/other.json'))).status,404);
 assert.equal(mock.mock.callCount(),1);
});


test('a later latest snapshot uses the closest genuine point-in-time archive',async()=>{
 const fetcher=async (u,init)=>{
  assert.equal(init?.redirect,'manual');
  assert.ok(!('cache' in init));
  return Response.json(u.endsWith('archive-index.json')?{schema:'FUNDAMENTAL_CHECK_ARCHIVE_V1',dates:[date,'2026-12-15','2026-12-99']}:u.endsWith('archive/'+date+'.json')?source:{...source,asOf:'2026-12-15'});
 };
 assert.equal((await loadFundamentalCheck(date,fetcher)).asOf,date);
 assert.equal(await loadFundamentalCheck('2026-12-13',fetcher),null);
 const wrong=async (u,init)=>u.includes('/archive/')?Response.json({...source,asOf:'2026-12-13'}):fetcher(u,init);
 assert.equal(await loadFundamentalCheck(date,wrong),null);
});
