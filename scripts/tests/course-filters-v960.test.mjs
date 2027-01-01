import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {COURSE_DEFS,COURSE_SCHEMA,COURSE_WINDOW,STRATEGY_NAMES,labelNumber,evaluateCourseDaily,verifyCourseFilters,courseText} from '../../course-filters-v960.mjs';
import {verifyQuantBoard,loadVerifiedLiquidity} from '../../strategy-liquidity-v957.mjs';
import {buildCourseFilters,inspectCourseMarket} from '../build-course-filters-v960.mjs';
import {menuCommand,menuReply} from '../../telegram-bot/quant-menu.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'), stamp=p=>({...p,contentSha256:hash(p)});
const date='2026-12-24', now=new Date(date+'T08:00:00Z');
const dates=[]; for(let d=new Date('2026-11-20T00:00:00Z');d.toISOString().slice(0,10)<=date;d.setUTCDate(d.getUTCDate()+1))if(d.getUTCDay()!==0&&d.getUTCDay()!==6)dates.push(d.toISOString().slice(0,10));
assert.equal(dates.length,COURSE_WINDOW);
const gate={code:'2330',market:'TWSE',swing:{pass:true,status:'PASS'},breakoutReviewV958:{status:'CLEAR'}};
function series(cs,vols={}){return cs.map((close,i)=>({code:'2330',name:'測試',market:'TWSE',quoteDate:dates[i].replaceAll('-',''),volume:vols[i]??1e6,volumeUnit:'shares',open:close-.1,high:close+.2,low:close-.6,close,change:i?close-cs[i-1]:0}));}
const longPrices=Array.from({length:25},(_,i)=>100+i*.2);longPrices[22]=104;longPrices[23]=104.1;longPrices[24]=105;
const longSeries=series(longPrices,{24:1.4e6});
const stallSeries=series([...Array(21).fill(100),110,108,105,101],{21:2.5e6});
const ready={excluded:false,exReady:true};
test('long/short research filters are independent, direction-labeled and never an order',()=>{
 assert.equal(Object.keys(STRATEGY_NAMES).length,13);
 assert.ok(Array.from({length:12},(_,i)=>STRATEGY_NAMES[i+1]).every(n=>n.endsWith('（多）')));
 for(let i=1;i<=12;i++)assert.equal(labelNumber(i),[5,8,11].includes(i)?STRATEGY_NAMES[i].replace('（多）','（多-起漲）'):STRATEGY_NAMES[i]);
 assert.equal(labelNumber('short'),STRATEGY_NAMES.short);
 assert.match(STRATEGY_NAMES.short,/（空）$/);
 const long=evaluateCourseDaily(longSeries,gate,ready);assert.equal(long.length,1);assert.equal(long[0].state,'OBSERVE');
 assert.equal(long[0].id,'PULLBACK_LONG');assert.equal(long[0].level,longSeries.at(-2).high);
 const short=evaluateCourseDaily(stallSeries,gate,ready);assert.equal(short.length,1);assert.equal(short[0].id,'STALL_SHORT');assert.equal(short[0].state,'RISK');assert.match(short[0].reasons[0],/非現股放空資格/);
 assert.equal(evaluateCourseDaily(series(Array(25).fill(100)),gate,ready).length,0);
});
test('missing data, volume scope, price discontinuity, and liquidity fail closed',()=>{
 for(const bad of [longSeries.slice(1),longSeries.map((bar,i)=>i===24?{...bar,volume:999999}:bar),longSeries.map((bar,i)=>i===20?{...bar,volumeUnit:'lots'}:bar),longSeries.map((bar,i)=>i===20?{...bar,change:99}:bar),longSeries.map((bar,i)=>i===20?{...bar,code:'2317'}:bar)])
   assert.equal(evaluateCourseDaily(bad,gate,ready),null);
 assert.equal(evaluateCourseDaily(longSeries,{swing:{pass:false}},ready),null);
 for(const opts of [{excluded:true,exReady:true},{excluded:false,exReady:false}])assert.equal(evaluateCourseDaily(longSeries,gate,opts)[0].state,'WAIT');
 assert.equal(evaluateCourseDaily(longSeries,{...gate,breakoutReviewV958:{status:'DATA'}},ready)[0].state,'WAIT');
});
function fixture(){
 const q=longSeries.at(-1),core={tradeDateIso:date,tradeDate:date.replaceAll('-',''),marketCoverageReady:true,rows:[q],counts:{totalRows:1}},market={...stamp(core),exclusionStatus:{ready:true,date,twseCodes:[],tpexCodes:[],specialCodes:[]}};
 const calendar={verified:true,sourceSnapshotDate:date,sourceSnapshotHash:market.contentSha256,dates};
 const index={symbol:'TAIEX',completed:true,closeDate:date,tradingCalendar:{verified:true,coverageYear:2026,dates:[...dates,'2026-12-28','2026-12-29','2026-12-30','2026-12-31']}};
 const historyManifestHash='a'.repeat(64),liquidity={date,snapshotHash:market.contentSha256,historyManifestHash,records:{2330:gate}};
 const p={schema:COURSE_SCHEMA,asOf:date,marketSha256:market.contentSha256,historyManifestHash,sourceDates:dates,sourceHashes:Object.fromEntries(dates.map(d=>[d,d===date?market.contentSha256:'b'.repeat(64)])),definitions:COURSE_DEFS,universe:1,evaluated:1,dataPending:0,liquidityExcluded:0,rows:evaluateCourseDaily(longSeries,gate,ready).map(r=>({code:q.code,name:q.name,market:q.market,close:q.close,...r}))};
 return {board:stamp(p),market,calendar,index,liquidity,now};
}
test('verified board requires actual session, market checksum, counts, gate, no duplicate/illegal scores',async()=>{
 const f=fixture(),p=await verifyCourseFilters(f);assert.ok(p);assert.match(courseText(p),/回檔再轉強（多）/);assert.match(courseText(p),/爆量三日未創高（空）/);assert.match(courseText(p),/尚未驗證歷史勝率/);
 for(const patch of [{now:new Date('2026-12-28T08:00Z')},{market:{...f.market,tradeDateIso:'2026-12-23'}},{market:{...f.market,rows:[{...f.market.rows[0],volume:99999}]}},{calendar:{...f.calendar,sourceSnapshotHash:'c'.repeat(64)}},{liquidity:{...f.liquidity,historyManifestHash:'c'.repeat(64)}},{liquidity:{...f.liquidity,records:{2330:{...gate,swing:{pass:false}}}}}])assert.equal(await verifyCourseFilters({...f,...patch}),null);
 const {contentSha256,...raw}=f.board;
 const row=raw.rows[0];
 for(const patch of [{evaluated:0},{sourceDates:[...dates.slice(1),'2026-12-28']},{rows:[row,row]},{rows:[{...row,name:'錯誤'}]},{rows:[{...row,close:999}]},{rows:[{...row,id:'STALL_SHORT',state:'OBSERVE'}]}])assert.equal(await verifyCourseFilters({...f,board:stamp({...raw,...patch})}),null);
 assert.equal(await verifyCourseFilters({...f,board:{...f.board,rows:[]}}),null);
 assert.match(courseText(null),/尚未核驗，不使用舊榜/);
});
test('TG filters callback uses same verifier, dates, gate and never prints stale tickers',async()=>{
 const f=fixture(),dict={'data/index/TAIEX.json':f.index,'data/market/research-calendar.json':f.calendar,'data/market/latest.json':f.market,'data/course-filters/latest.json':f.board};
 for(const text of ['/filters','/filters@test','教材多空濾網'])assert.deepEqual(menuCommand(text),{type:'course_filters'});
 const readers={read:async path=>({data:dict[path]}),expectedSession:()=>date,quantRisk:{verifyQuantBoard,load:async()=>f.liquidity}};
 const r=await menuReply(menuCommand('/filters'),()=>{},now,readers);assert.match(r,/2330 測試/);assert.match(r,/tab=filters/);
 const stale=await menuReply(menuCommand('/filters'),()=>{},new Date('2026-12-28T08:00:00Z'),readers);assert.match(stale,/尚未核驗/);assert.doesNotMatch(stale,/2330/);
});
test('committed latest board reconstructs byte-for-byte when same-date; stale optional board is hidden', async()=>{
 const read=p=>readFile(new URL('../../'+p,import.meta.url),'utf8');
 const [board,market,index,calendar]=await Promise.all(['data/course-filters/latest.json','data/market/latest.json','data/index/TAIEX.json','data/market/research-calendar.json'].map(async p=>JSON.parse(await read(p))));
 const replayNow=new Date(market.tradeDateIso+'T08:00:00Z'),liquidity=await loadVerifiedLiquidity({date:market.tradeDateIso,market,readText:read});
 if(board.asOf!==market.tradeDateIso||index.closeDate!==market.tradeDateIso||!liquidity){
  assert.equal(await verifyCourseFilters({board,market,index,calendar,liquidity,now:replayNow}),null);return;
 }
 const rebuilt=await buildCourseFilters({expectedDate:board.asOf,read:p=>read('data/'+p)});
 assert.deepEqual(rebuilt,board);
 assert.ok(await verifyCourseFilters({board,market,index,calendar,liquidity,now:replayNow}));
 assert.ok(inspectCourseMarket(market,board.asOf).size===board.universe);
});
