// Exploratory frozen-window test; explicitly conditional on today's 26-day
// quality-screened TWSE cohort, not an independent performance claim.
import {readFile} from 'node:fs/promises';
import {computeAtrSeries} from '../atr-risk.mjs';
import {checkedQuotes} from './build-price-check.mjs';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const proof=await read('data/price-check/latest.json'),dates=proof.dates;
const maps=await Promise.all(dates.map(async d=>checkedQuotes(await read('data/market/archive/'+d+'.json'),d)));
const cohorts={baseline:[],atrVolume:[]};
const codes=Object.keys(proof.records).filter(c=>{const r=proof.records[c];return r.market==='TWSE'&&r.state==='ALIGNED'&&r.sameVolume&&r.atr14>0});
for(const c of codes){
 const quotes=maps.map(m=>m.get(c));
 if(quotes.some(q=>!q||q.market!=='TWSE'||q.volumeUnit!=='shares'||q.volumeSource!=='TWSE_STOCK_DAY_ALL'||!Number.isFinite(q.volume)||q.volume<=0))continue;
 const bars=quotes.map((q,i)=>({date:dates[i],...Object.fromEntries(['open','high','low','close','volume'].map(k=>[k,q[k]]))}));
 const atr=computeAtrSeries(bars);
 for(let i=14;i<bars.length-5;i++){
  const b=bars[i], prior=bars.slice(i-5,i), high=Math.max(...prior.map(x=>x.high)),vol=prior.reduce((s,x)=>s+x.volume,0)/5;
  if(!(atr[i]>0)||b.close<=high||b.volume<1e6||vol<1e6)continue;
  const enter=bars[i+1],exit=bars[i+5];
  // No inferred fill for no-range opening/exit sessions.
  if([enter,bars[i+3],exit].some(q=>q.high===q.low))continue;
  const cost=(e,x)=>100*(x.close*(1-.001425-.003-.001)/(e.open*(1+.001425+.001))-1);
  const item={date:b.date,failed:bars.slice(i+1,i+4).some(x=>x.close<=high),net:[1,3,5].map(n=>cost(enter,bars[i+n]))};
  cohorts.baseline.push(item);
  if((b.close-high)/atr[i]>=.15&&b.volume/vol>=1.3)cohorts.atrVolume.push(item);
 }
}
function summary(rows){return {signals:rows.length,signalDates:new Set(rows.map(x=>x.date)).size,failurePercent:rows.length?+(100*rows.filter(x=>x.failed).length/rows.length).toFixed(2):null,netWinPercent:[0,1,2].map(i=>rows.length?+(100*rows.filter(x=>x.net[i]>0).length/rows.length).toFixed(2):null),averageNetPercent:[0,1,2].map(i=>rows.length?+(rows.reduce((s,x)=>s+x.net[i],0)/rows.length).toFixed(2):null)}}
console.log(JSON.stringify({date:proof.date,period:[dates[14],dates.at(-6)],universe:codes.length,baseline:summary(cohorts.baseline),atrVolume:summary(cohorts.atrVolume),notes:'探索性。同一當前26日核驗母體、非獨立歷史驗證；5日前高，前5日均量，次日開盤，T+1/3/5收盤；三天收盤失守前高，雙邊手續費0.1425%及滑價0.1%，賣出稅0.3%。不改策略。'},null,2));
