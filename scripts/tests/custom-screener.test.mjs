import assert from 'node:assert/strict';
import test from 'node:test';
import {assignRanks, assignTrustMembership, deriveHistory, evaluateStrategy, institutionalMetrics, isMaTangledBreakout, STRATEGIES} from '../../custom-screener-strategies.mjs';
import {summarize, verifyScreenerInput} from '../../custom-screener-ui.mjs';

const input={code:'2330', changePct:6, close:110, prevClose:82, high:111, high3dPrev:111, high5dPrev:111,high20dPrev:111,
 volumeLots:3050,volMa5:1400,ma5:105,ma10:101,ma20:98,ma60:90,prevMa5:95,prevMa10:95,prevMa20:95,prevMa60:89,
 foreignConsecutiveBuyDays:1,trustConsecutiveBuyDays:1,trustBuyRank:500,volumeRank:250,turnoverRank:250,
 chipConcentration1d:21,chipConcentration5d:11,top1BrokerBuyRatio1d:11,shareCapitalNtd:500000001};
const edges=[['changePct',1],['volumeLots',2800],['chipConcentration1d',20],['trustBuyRank',501],['turnoverRank',251],
 ['ma60',89],['trustConsecutiveBuyDays',0],['volumeRank',251],['shareCapitalNtd',500000000]];
STRATEGIES.forEach((def,i)=>test(def.name+'：命中、排除、缺欄位',()=>{
 const result=evaluateStrategy(def.id,input);
 assert.equal(result.matched,true);assert.equal(result.dataMode,'exact');
 const [field,value]=edges[i];
 assert.equal(evaluateStrategy(def.id,{...input,[field]:value}).matched,false);
 const missing=evaluateStrategy(def.id,{...input,[field]:null,institutionalProxy1d:null,institutionalProxy5d:null});
 if(field==='chipConcentration1d')assert.equal(missing.dataMode,'proxy_institutional');
 else assert.ok(missing.missingFields.includes(field==='trustBuyRank'?'trustTop500Verified':field));
 assert.equal(missing.matched,false);
}));
test('只用昨日的糾結離散，含 3.5% 邊界',()=>{
 const s={...input,prevMa5:103.5,prevMa10:100,prevMa20:102};
 assert.equal(isMaTangledBreakout(s),true);
 assert.equal(isMaTangledBreakout({...s,prevMa5:103.51}),false);
 assert.equal(isMaTangledBreakout({...s,close:105}),false);
 assert.equal(isMaTangledBreakout({...s,changePct:3}),false);
});
test('代理是明示模式，TOP1 不可拿法人代理，缺股本要獨立標出',()=>{
 const s={...input,chipConcentration1d:null,chipConcentration5d:null,institutionalProxy1d:21,institutionalProxy5d:11,
  top1BrokerBuyRatio1d:null,shareCapitalNtd:null};
 for(const def of STRATEGIES.slice(2,8)){
  const v=evaluateStrategy(def.id,s);
  assert.equal(v.dataMode,'proxy_institutional');assert.equal(v.matched,true);
 }
 const v=evaluateStrategy(STRATEGIES[8].id,s);
 assert.equal(v.dataMode,'missing_broker_data');assert.equal(v.matched,false);
 assert.deepEqual(v.missingFields.sort(),['shareCapitalNtd','top1BrokerBuyRatio1d']);
 const e=evaluateStrategy(STRATEGIES[2].id,{...s,chipConcentration1d:0});
 assert.equal(e.dataMode,'exact');assert.equal(e.matched,false);
});
test('歷史不含當日高點和量，不跨過缺失交易日',()=>{
 const sessions=Array.from({length:61},(_,i)=>new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10));
 const bars=sessions.map((date,i)=>({date,close:i+1,high:i+2,volume:(i+1)*1000}));
 const d=deriveHistory(bars,sessions);
 assert.equal(d.high5dPrev,61);assert.equal(d.volMa5,58);assert.equal(d.ma60,31.5);assert.equal(d.prevMa60,30.5);
 assert.equal(deriveHistory(bars.slice(0,-2).concat(bars.at(-1)),sessions).high5dPrev,null);
 assert.equal(deriveHistory(bars.slice(-5),sessions.slice(-5)).volMa5,null);
});
test('法人5日濃度用同期淨張數和同期成交張數，不用個別比例平均',()=>{
 const r=Array.from({length:5},(_,i)=>['d'+i,50,0,-20,30]);
 const q=r.map((x,i)=>({date:x[0],volumeLots:100*(i+1)}));
 const v=institutionalMetrics(r,q);
 assert.equal(v.institutionalProxy1d,6);assert.equal(v.institutionalProxy5d,10);
 assert.equal(v.foreignConsecutiveBuyDays,5);assert.equal(v.trustConsecutiveBuyDays,0);
 assert.equal(institutionalMetrics(r,q.slice(1)).institutionalProxy5d,null);
 assert.equal(institutionalMetrics(r,q.map((a,i)=>i===4?{...a,date:'wrong'}:a)).institutionalProxy1d,null);
});
test('排名：同值依代碼穩定排序，只列正投信買超，不把局部排名當全市場',()=>{
 const rows=[{code:'2222',trust:20},{code:'1111',trust:20},{code:'3333',trust:0}];
 assert.equal(assignRanks(rows,'trust','trustBuyRank',{positiveOnly:true}),true);
 assert.deepEqual(rows.map(r=>r.trustBuyRank),[2,1,0]);
 assert.equal(assignRanks([...rows,{code:'4444',trust:null}],'trust','r'),false);
});
test('資料面板拒絕錯日、錯快照、母體重複；缺漏不是零命中',()=>{
 const now=new Date('2026-12-08T08:00:00Z'),hash='a'.repeat(64);
 const calendar={ready:true,closures:[],specialTradingDates:[]};
 const row={code:'2330',name:'台積電',market:'TWSE',close:200};
 const market={marketCoverageReady:true,tradeDateIso:'2026-12-08',marketCalendar:calendar,contentSha256:hash,rows:[row]};
 const data={schema:'CUSTOM_SCREENER_V1',date:market.tradeDateIso,snapshotHash:hash,historyManifestHash:hash,rows:[row],universe:1};
 assert.equal(verifyScreenerInput(data,market,now),data);
 assert.throws(()=>verifyScreenerInput({...data,date:'2026-12-07'},market,now));
 assert.throws(()=>verifyScreenerInput({...data,snapshotHash:'b'.repeat(64)},market,now));
 assert.throws(()=>verifyScreenerInput({...data,universe:2,rows:[row,row]},{...market,rows:[row,row]},now));
 const out=summarize([row],STRATEGIES[8]);
 assert.equal(out.matches.length,0);assert.equal(out.incomplete,1);
 assert.equal(out.missing.top1BrokerBuyRatio1d,1);
});

test('部分投信資料只在最壞排名仍入圍時通過',()=>{
 const rows=[{code:'1111',trustBuyLots:20},{code:'2222',trustBuyLots:10},{code:'3333',trustBuyLots:0},{code:'4444'}];
 assignTrustMembership(rows,2);
 assert.deepEqual(rows.map(r=>r.trustTop500Verified),[1,null,0,null]);
 assert.ok(rows.every(r=>!Object.hasOwn(r,'trustBuyRank')));
});
