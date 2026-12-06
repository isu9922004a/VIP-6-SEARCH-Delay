import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import lifecycle from '../../strategy-low-base-lifecycle-v929.js';
import {buildShortEligibility,evaluateNextDayShort,readNextDayShort,scanNextDayShort,shortDigest} from '../../nextday-short-v940.mjs';

const date='2026-12-04';
function eligibilityFixture(){
 const field='暫停現股賣出後現款買進當沖註記';
 const fields=['證券代號','證券名稱',field];
 const rows=(size,start,flag)=>Array.from({length:size},(_,i)=>[String(start+i),'報價',i===0?flag:'']);
 const sources={
  TWSE:{date:'20261204',stat:'OK',selectType:'All',tables:[{title:'115年12月04日 當日沖銷交易標的及成交量值',fields,total:800,data:rows(800,1100,'Y')}]},
  TPEX:{date:'20261204',stat:'ok',tables:[{title:'現股當沖交易標的',date:'115/12/04',fields,totalCount:600,data:rows(600,6100,'＊'),disposalData:[['6104','處置']] }]},
 };
 const quotes=[...sources.TWSE.tables[0].data.slice(0,3).map(([code])=>({code,market:'TWSE'})),
 ...sources.TPEX.tables[0].data.slice(0,6).map(([code])=>({code,market:'TPEX'}))];
 const exclusions={date,ready:true,twseCodes:[],tpexCodes:[],specialCodes:['6105']};
 return {date,quotes,sources,exclusions};
}
test('先賣後買 independently honors TWSE Y, TPEx ＊ and restrictions',()=>{
 const f=eligibilityFixture(),m=buildShortEligibility(f);
 assert.equal(m.get('1100').suspended,true);assert.equal(m.get('6100').suspended,true);
 assert.equal(m.get('1101').suspended,false);assert.equal(m.get('6104').restricted,true);assert.equal(m.get('6105').restricted,true);
 f.sources.TPEX.tables[0].data[1][2]='新未知旗標';
 assert.equal(buildShortEligibility(f).get('6101').suspended,null);
 f.sources.TPEX.tables[0].fields=f.sources.TPEX.tables[0].fields.slice(0,2);
 assert.throws(()=>buildShortEligibility(f),/先賣後買欄位/);
});
function bars(){
 const rows=Array.from({length:21},(_,i)=>({date:i===20?date:'2026-11-'+String(i+1).padStart(2,'0'),open:30,high:31,low:29,close:30,volume:1200000}));
 rows[20]={date,open:30.8,high:33.4,low:28,close:29,volume:3000000};
 return rows;
}
test('純盤後方向只接受實際上影／弱勢、足量，拒絕非正確日及不足量',()=>{
 const data=bars();const run=turnover=>evaluateNextDayShort({date,bars:data,turnover});
 assert.equal(run(90000000).status,'CANDIDATE');
 assert.match(run(90000000).signal,/高檔/);
 assert.equal(run(40000000).status,'FAIL');
 data[20].date='2026-12-05';assert.equal(run(90000000).status,'PENDING');
});
test('母體漏斗只含普通股，缺日 K 或未知旗標不作候選',async()=>{
 const b=bars(),last=b.at(-1),quotes=['1100','1101','1102','1103','9105','0050'].map(code=>({...last,code,name:code,market:'TWSE',quoteDate:date,tradeValue:90000000}));
 const eligibility=new Map(quotes.map(q=>[q.code,{date,eligible:true,restricted:false,suspended:q.code==='1100'?true:q.code==='1102'?null:false}]));
 let loads=0;
 const s=await scanNextDayShort({date,quotes,eligibility,loadVerifiedBars:async q=>{loads++;if(q.code==='1103')throw Error('missing');return {verified:true,code:q.code,date,bars:b};}});
 assert.equal(loads,2);assert.equal(s.skippedPendingCount,2);assert.deepEqual(s.candidates.map(row=>row.code),['1101']);
 assert.deepEqual(Object.values(s.funnelStats).slice(0,4),[4,2,1,1]);
});
test('real official 12/04 publication verifies exact market and archived bytes; rejects stale and mutated archive',async()=>{
 const readText=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
 const historicalHash='1ec09fccf48b776bd5194b0cd8edfd36f71bf69c56bce87e5049d3989da49ac6';
 const path='data/nextday-short/archive/'+date+'-'+historicalHash+'.json';
 const market=JSON.parse(await readText('data/market/archive/'+date+'.json'));
 const release={date,rule:'nextday-short-v940-1',path,contentSha256:historicalHash,marketSha256:market.contentSha256};
 const options={market,release,date,readText,verifyMarket:lifecycle.verifyArchive};
 const result=await readNextDayShort(options);
 assert.deepEqual([result.funnelStats.universe,result.funnelStats.initial,result.funnelStats.deep,result.funnelStats.final,result.skippedPendingCount],[1945,468,465,49,3]);
 assert.equal(result.candidates[0].code,'8111');
 await assert.rejects(()=>readNextDayShort({...options,date:'2026-12-03'}),/未對齊/);
 const raw=await readText(path);
 await assert.rejects(()=>readNextDayShort({...options,readText:async()=>raw+' '}),/指紋/);
 const doc=JSON.parse(raw);doc.scan.funnelStats.deep++;
 const mutated=JSON.stringify(doc),contentSha256=await shortDigest(mutated);
 await assert.rejects(()=>readNextDayShort({...options,readText:async()=>mutated,release:{...release,contentSha256,path:'data/nextday-short/archive/'+date+'-'+contentSha256+'.json'}}),/篩選統計異常/);
});
