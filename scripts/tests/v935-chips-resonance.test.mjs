import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measureResonance} from '../../chips-resonance-v935.mjs';
const date='2026-12-04',prev='2026-12-03';
const row=(code,close=10,day=date)=>({code,name:'樣本 '+code,close,date:day});
const ranks=()=>Array.from({length:6},(_,i)=>({strategy:i+1,date,status:i===1?'partial':'complete',rows:[],observations:[]}));
const periods={date,cohort:3,buckets:[{name:'半導體',companies:[{code:'2330',net5:2},{code:'2303',net5:-3}]},{name:'電子零組件',companies:[{code:'2313',net5:1}]}]};
test('two co-listed official candidates get audited date, sector, breadth and partial labels',()=>{
 const x=ranks();x[0].rows=[row('2330'),row('2313')];x[1].rows=[row('2330')];x[1].observations=[row('2313')];x[2].rows=[row('2330')];
 const r=measureResonance(date,x,periods);
 assert.equal(r.cohort,3);assert.deepEqual(r.matches.map(s=>s.code),['2330']);
 assert.deepEqual(r.matches[0].strategies,[{strategy:1,status:'complete'},{strategy:2,status:'partial'},{strategy:3,status:'complete'}]);
 assert.equal(r.matches[0].net5,2);assert.equal(r.matches[0].sectorNet5,-1);
});
test('wrong date, unverified receipts and noncohort rows never count as a vote',()=>{
 const x=ranks();x[0].rows=[row('2330'),row('9999')];x[1].rows=[row('9999')];
 x[2].rows=[row('2330',10,prev)];x[2].date=prev;x[3].rows=[row('2330')];x[3].status='unverified';
 const r=measureResonance(date,x,periods);
 assert.deepEqual(r.matches,[]);assert.deepEqual(r.coverage.filter(y=>y.status==='unverified').map(y=>y.strategy),[3,4]);
 assert.equal(measureResonance(prev,x,periods),null);
});
test('duplicate codes, inconsistent price and corrupted cross-date rows fail closed',()=>{
 const x=ranks();x[0].rows=[row('2330')];x[1].rows=[row('2330',9)];x[2].rows=[row('2330')];
 const r=measureResonance(date,x,periods);assert.equal(r.inconsistent,1);assert.deepEqual(r.matches,[]);
 assert.equal(measureResonance(date,x,{...periods,cohort:2}),null);
 x[0].rows.push(row('2330'));assert.equal(measureResonance(date,x,periods),null);
 x[0].rows=[row('2330',10,prev)];assert.equal(measureResonance(date,x,periods),null);
});

test('industry cross includes one formal hit, excludes observations, stale ranks and other groups',async()=>{
 const {measureIndustryStrategies}=await import('../../chips-concentration-v935.mjs');
 const x=ranks();
 x[0].rows=[row('2330'),row('2313')];
 x[1].observations=[row('2303')];
 x[2].date=prev;x[2].rows=[row('2303',10,prev)];
 x[4].rows=[row('2313')];
 const actual=measureIndustryStrategies(date,x,periods);
 assert.deepEqual(actual.byIndustry.get('半導體').map(y=>[y.code,y.strategies.length]),[['2330',1]]);
 assert.deepEqual(actual.byIndustry.get('電子零組件').map(y=>[y.code,y.strategies.length]),[['2313',2]]);
 assert.equal(actual.coverage.find(t=>t.strategy===3).status,'unverified');
 assert.equal(measureIndustryStrategies(prev,x,periods),null);
});

test('resonance detail reuses unbacktested quality and verified risk only for the exact close and release',async()=>{
 const {buildResonanceDetail}=await import('../../chips-resonance-v935.mjs');
 const {riskVersion}=await import('../../chips-risk-v935.mjs');
 const dates=Array.from({length:20},(_,i)=>'2026-11-'+(i+1).toString().padStart(2,'0'));
 const date=dates.at(-1),health={latest:date,chipsDate:date},sector='半導體';
 const code='2330',stock={code,sector,close:119};
 const bind={releaseId:'bundle',sourceSnapshotHash:'fingerprint',tradeDate:date,dates};
 const ledger={...bind,sector,stocks:[{code,name:'測試個股',closes:dates.map((_,i)=>100+i),
   rows:dates.map(()=>[0,1,0,1]),turnovers:dates.map(()=>100e8)}]};
 const parent={...bind,cohort:1,sectors:[{name:sector,count:1}],
   risk:{schema:riskVersion,tradeDate:date,historyValidated:false,cohort:1,stocks:[],sectors:[]}};
 const get=(over={})=>buildResonanceDetail({stock,ledger,parent,health,date,...over});
 const d=get();
 assert.equal(d.quality.historyValidated,false);
 assert.equal(d.quality.code,code);assert.ok(d.dailyPct>0);
 assert.equal(d.riskVerified,true);assert.equal(d.margin,'unverified');assert.equal(d.breakout,null);
 assert.equal(get({stock:{...stock,close:120}}),null);
 assert.equal(get({health:{...health,latest:'2026-11-23'}}),null);
 assert.equal(get({ledger:{...ledger,releaseId:'elsewhere'}}),null);
 assert.equal(get({parent:{...parent,risk:undefined}}).riskVerified,false);
});
