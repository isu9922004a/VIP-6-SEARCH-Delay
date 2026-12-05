// Candidate only: fixed complete-20-session cohort. Never fill missing institutional data with zeros.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import Flow from '../chips-flow-math-v930.js';
import {movementBasis} from './v935-chips-movement.mjs';
const dir=process.argv[2]||'/tmp/v930-chips-history';
const out=path.join(dir,'candidate','data','chips');
const read=async file=>JSON.parse(await fs.readFile(path.join(dir,file),'utf8'));
const coverage=await read('price-coverage-report.json'),dates=coverage.dates.slice(-20),asOf=coverage.asOf;
assert.equal(coverage.schema,'V930_CHIPS_PRICE_COVERAGE_V1');
assert.equal(dates.length,20);
assert.ok([20,21].includes(coverage.dates.length));assert.equal(dates.at(-1),asOf);
assert.ok(dates.every((d,i)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&(!i||d>dates[i-1])));
const daily=[], movementDate=coverage.dates.length===21?coverage.dates[0]:null;
let movementRows=null;
const keys=['foreign','trust','dealer','total'];
const add=(a,b)=>a+b;
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
const near=(a,b)=>Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
for(const date of coverage.dates){
 const d=await read(date+'-priced-candidate.json');
 assert.equal(d.schema,'V930_CHIPS_PRICED_CANDIDATE_V1');assert.equal(d.date,date);assert.equal(d.industryAsOf,asOf);
 assert.equal(d.rows.length,d.counts.matched);assert.equal(d.issues.length,d.counts.missingOrUnverified);
 assert.ok(d.rows.length>0);
 const rows=new Map();
 for(const r of d.rows){
  assert.equal(r.date,date);assert.ok(r.ordinaryCodeCandidate===true&&/^[1-9]\d{3}$/.test(r.code));
  assert.ok(r.market==='TWSE'||r.market==='TPEX');assert.ok(r.industry&&r.industryAsOf===asOf);
  assert.ok(Number.isFinite(r.close)&&r.close>0&&r.volumeShares>0);
  const key=r.market+':'+r.code;assert.ok(!rows.has(key));
  for(const k of keys){assert.ok(Number.isSafeInteger(r[k+'Shares']));assert.ok(near(r.estimatedNetYi[k+'Yi'],r[k+'Shares']*r.close/1e8));}
  assert.equal(r.foreignShares+r.trustShares+r.dealerShares,r.totalShares);rows.set(key,r);
 }
 if(date===movementDate)movementRows=rows;else daily.push({date,rows,counts:d.counts});
}
const latest=daily.at(-1).rows;
const selected=[...latest.keys()].filter(k=>daily.every(d=>d.rows.has(k)));
assert.ok(selected.length>0);
const byCode=new Set(),stocks={},sectorMembers=new Map(),summaries=[];
const streak=(rows,key)=>{let s=0,sign=Math.sign(rows.at(-1)[key+'Shares']);if(!sign)return 0;for(let i=rows.length-1;i>=0&&Math.sign(rows[i][key+'Shares'])===sign;i--)s+=sign;return s;};
for(const id of selected){
 const rows=daily.map(d=>d.rows.get(id)),r=rows.at(-1),prev=rows.at(-2);
 assert.ok(rows.every(x=>x.code===r.code&&x.market===r.market&&x.industry===r.industry),'inconsistent identity/classification');
 assert.ok(!byCode.has(r.code),'ambiguous stock code across markets');byCode.add(r.code);
 const st={n:r.name,market:r.market,industry:r.industry,st:keys.map(k=>streak(rows,k)),streakLookback:20,s:rows.map(x=>[x.date,...keys.map(k=>x[k+'Shares']/1000),x.estimatedNetYi.totalYi])};
 for(const [k,short] of [['foreign','f'],['trust','t'],['dealer','d'],['total','tot']]){
  for(const n of [1,5,10,20]){const w=rows.slice(-n);st[short+n]=sum(w,x=>x[k+'Shares'])/1000;st[short+n+'Yi']=sum(w,x=>x.estimatedNetYi[k+'Yi']);}
 }
 stocks[r.code]=st;
 const item={code:r.code,name:r.name,market:r.market,industry:r.industry,close:r.close,pct:Number(((r.close/prev.close-1)*100).toFixed(2)),tot1Yi:st.tot1Yi,tot5Yi:st.tot5Yi,tot1Lots:st.tot1,tot5Lots:st.tot5,rows};
 summaries.push(item);
 if(!sectorMembers.has(r.industry))sectorMembers.set(r.industry,[]);
 sectorMembers.get(r.industry).push(item);
}
const rank=(items,n,buy,limit=5)=>items.filter(x=>buy?x['tot'+n+'Yi']>0:x['tot'+n+'Yi']<0).sort((a,b)=>(buy?-1:1)*(a['tot'+n+'Yi']-b['tot'+n+'Yi'])||a.code.localeCompare(b.code)).slice(0,limit).map(({rows,...x})=>x);
const dailyTotal=(items,i,k)=>sum(items,x=>x.rows[i].estimatedNetYi[k+'Yi']);
const counts={accelerate:0,weaken:0,bottoming:0,receding:0,neutral:0};
const sectors=[];
for(const [name,members] of sectorMembers){
 const flows=dates.map((_,i)=>dailyTotal(members,i,'total')),net1dYi=flows.at(-1),net5dYi=flows.slice(-5).reduce(add,0),net20dYi=flows.reduce(add,0);
 const accelYiPerDay=net5dYi/5-net20dYi/20;
 const quadrant=Flow.quadrant(net5dYi,accelYiPerDay);counts[quadrant]++;
 const s={name,stockCount:members.length,net1dYi,net5dYi,net20dYi,accelYiPerDay,abs20dYi:sum(flows,x=>Math.abs(x)),quadrant,breakdown5d:{}};
 for(const k of keys.slice(0,3))s.breakdown5d[k+'Yi']=sum(members,x=>sum(x.rows.slice(-5),r=>r.estimatedNetYi[k+'Yi']));
 assert.ok(near(s.net5dYi,Object.values(s.breakdown5d).reduce(add,0)));
 for(const n of [1,5]){
  s['buyCount'+n+'d']=members.filter(x=>x['tot'+n+'Yi']>0).length;
  s['sellCount'+n+'d']=members.filter(x=>x['tot'+n+'Yi']<0).length;
  s['topBuyers'+n+'d']=rank(members,n,true);
  s['topSellers'+n+'d']=rank(members,n,false);
 }
 sectors.push(s);
}
sectors.sort((a,b)=>Math.abs(b.net5dYi)-Math.abs(a.net5dYi)||a.name.localeCompare(b.name));
const history10d=dates.map((date,i)=>({date,...Object.fromEntries(keys.map(k=>[k+'Yi',dailyTotal(summaries,i,k)]))})).slice(-10);
const latestSummary=history10d.at(-1);
assert.ok(near(latestSummary.totalYi,sum(sectors,s=>s.net1dYi)));
assert.equal(sum(sectors,s=>s.stockCount),selected.length);
assert.equal(Object.values(counts).reduce(add,0),sectors.length);
const meta={tradeDate:asOf,dates,productionReady:false,scope:'FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT',estimatedValue:true,valueBasis:'各交易日官方未還原收盤價乘以法人淨買賣股數，非實際成交金額',industryAsOf:asOf,industryHistoricalVerified:false,completeCohortCount:selected.length,latestMatched:latest.size,latestExcluded:latest.size-selected.length,dailyCoverage:daily.map(d=>({date:d.date,...d.counts,cohortCount:selected.length})),quadrantBasis:'X=5日淨額; Y=5日平均淨額−20日平均淨額; 圈=20日每日板塊淨額絕對值總和',streakBasis:'近20個完整交易日截尾觀察',zeroBoundary:Flow.zeroBoundary};
const sector={schema:'V930_CHIPS_SECTOR_CANDIDATE_V1',...meta,sectors,quadrantCounts:counts,marketSummary:{latest:latestSummary,history10d},topStocks:{buy1d:rank(summaries,1,true,20),sell1d:rank(summaries,1,false,20),buy5d:rank(summaries,5,true,20),sell5d:rank(summaries,5,false,20)}};
if(movementDate)sector.movement=movementBasis({dates,stocks,earliest:movementRows,earliestDate:movementDate});
const stock={schema:'V930_CHIPS_STOCKS_CANDIDATE_V1',...meta,stocks};
await fs.mkdir(out,{recursive:true});
await fs.writeFile(path.join(out,'sector-flow.json'),JSON.stringify(sector));
await fs.writeFile(path.join(out,'stocks-latest.json'),JSON.stringify(stock));
console.log('V930_CHIPS_AGGREGATION '+JSON.stringify({date:asOf,productionReady:false,cohort:selected.length,latestMatched:latest.size,excluded:latest.size-selected.length,sectors:sectors.length,quadrantCounts:counts,estimatedValue:true}));
