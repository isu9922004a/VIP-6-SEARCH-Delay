import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {loadDailyIndustries,labelStrategyRow} from './daily-industry.mjs';
import {guideReport} from './pattern-guide-v948.mjs';
import {collectDailyPush} from './worker.mjs';

const date='2026-12-11',tradeDate=date.replaceAll('-','');
const quotes=[
 {code:'2330',name:'台積電',market:'TWSE',quoteDate:tradeDate,industryName:'半導體業'},
 {code:'3227',name:'原相',market:'TPEX',quoteDate:tradeDate,industryName:'半導體業'},
 {code:'3029',name:'零壹',market:'TWSE',quoteDate:tradeDate,industryName:'資訊服務業'},
 {code:'1234',name:'分類空白',market:'TWSE',quoteDate:tradeDate}
];
function fixture(rows=quotes){
 const core={tradeDate,tradeDateIso:date,marketCoverageReady:true,rows,counts:{totalRows:rows.length}};
 const contentSha256=createHash('sha256').update(JSON.stringify(core)).digest('hex');
 return {source:{...core,generatedAt:'irrelevant',contentSha256,note:'ignored'},calendar:{verified:true,sourceSnapshotDate:date,dates:[date],sourceSnapshotHash:contentSha256}};
}
function fetcher(data){
 return async url=>url.endsWith('/research-calendar.json')?Response.json(data.calendar):
  url.endsWith('/market/latest.json')?Response.json(data.source):new Response(null,{status:404});
}
const exact=(s)=>s+'（電子-半導體）';
test('uses only validated same-date official quote identities and industry',async()=>{
 const original=fixture();
 const map=await loadDailyIndustries(date,fetcher(original));
 assert.equal(map.size,4);
 assert.equal(labelStrategyRow('1. 2330 台積電｜2,010 元',map),'1. 2330 '+exact('台積電')+'｜2,010 元');
 assert.equal(labelStrategyRow('3227 原相 182元｜1.25倍\n　照原樣',map),'3227 '+exact('原相')+' 182元｜1.25倍\n　照原樣');
 assert.equal(labelStrategyRow('1. 2330 姓名不符｜2,010 元',map),'1. 2330 姓名不符（產業未核驗）｜2,010 元');
 assert.equal(labelStrategyRow('1. 1234 分類空白｜100 元',map),'1. 1234 分類空白（產業未核驗）｜100 元');
 assert.equal(labelStrategyRow('正式候選 3 檔',map),'正式候選 3 檔');
 const tampered={...original,source:{...original.source,rows:quotes.map(q=>({...q,industryName:'水泥工業'}))}};
 assert.equal((await loadDailyIndustries(date,fetcher(tampered))).size,0);
 const wrongCalendar={...original,calendar:{...original.calendar,sourceSnapshotDate:'2026-12-10'}};
 assert.equal((await loadDailyIndustries(date,fetcher(wrongCalendar))).size,0);
 assert.equal((await loadDailyIndustries(date,fetcher(fixture([...quotes,quotes[0]])))).has('2330'),false);
});

test('manual report labels numbered stocks only in dated strategy sections',async()=>{
 const row='1. 2330 台積電｜2,010 元';
 const input=['盤後日報',row,'7｜突破月季線｜'+date,row,'8｜糾結突破｜2026-12-10',row].join('\n');
 const output=(await guideReport(input,date,fetcher(fixture()),{daily:true})).split('\n');
 assert.equal(output[1],row);
 assert.equal(output[output.indexOf('8｜糾結突破｜2026-12-10')+1],row);
 assert.match(output.join('\n'),/1\. 2330 台積電（電子-半導體）\n  ├ 💰 2,010 元\n  └ ✅ 入選：收盤上穿 60 天均價・5 日新高・放量/);
});

test('scheduled dry-run labels both rows and observations without changing report gates',async()=>{
 const r={date,verified:true,name:'策略',complete:true,formal:1,unavailable:0,rows:['2330 台積電｜2,010 元'],observations:['3227 原相 182元']};
 const opts={date,now:new Date(date+'T10:00:00Z'),fetcher:fetcher(fixture()),loadMarket:async()=>({date,text:'市場'}),loadStrategy:async n=>({ready:true,dailyRank:{...r,strategy:n}})};
 const parts=await collectDailyPush(opts);
 assert.equal(parts.filter(p=>p.includes('台積電（電子-半導體）')).length,6);
 assert.equal(parts.filter(p=>p.includes('原相（電子-半導體）')).length,6);
 assert.ok(parts.every(p=>p.length<=4096));
 assert.equal(await collectDailyPush({...opts,loadStrategy:async()=>({ready:false})}),null);
});
