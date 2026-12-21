import {LIQUIDITY_V957} from './strategy-liquidity-v957.mjs';
// Pure post-close conditions. Missing inputs are distinct from a failed threshold.
export const MODES=Object.freeze({exact:'exact',proxy:'proxy_institutional',missing:'missing_broker_data'});
const num=Number.isFinite;
const gate=(label,keys,check)=>({label,keys,check});
const above=(k,n,label)=>gate(label,[k],s=>s[k]>n);
const up=(k,p,label)=>gate(label,[k,p],s=>s[k]>s[p]);
const high=n=>gate('近'+n+'日新高',['high','high'+n+'dPrev'],s=>s.high>=s['high'+n+'dPrev']);
const rank=(k,n,label)=>gate(label,[k],s=>s[k]>=1&&s[k]<=n);
const cross=gate('收盤由季線下站上季線',['close','ma60','prevClose','prevMa60'],s=>s.close>s.ma60&&s.prevClose<s.prevMa60);
const floor=gate('最低流動性：當日及前5日均量皆至少1000張',['volumeLots','volMa5'],s=>s.volumeLots>=LIQUIDITY_V957.minTodayShares/1000&&s.volMa5>=LIQUIDITY_V957.minPrior5AverageShares/1000);
const liquid=gate('成交量逾前5日均量2倍',['volumeLots','volMa5'],s=>s.volMa5>0&&s.volumeLots>2*s.volMa5);
const trustRank=gate('投信買超前500',['trustTop500Verified'],s=>s.trustTop500Verified===1);
const foreign=above('foreignConsecutiveBuyDays',0,'外資當日買超');
const trust=above('trustConsecutiveBuyDays',0,'投信當日買超');
const ma20=up('ma20','prevMa20','20MA↑');
const tangledKeys=['prevMa5','prevMa10','prevMa20','ma5','ma10','ma20','close','changePct'];
export function isMaTangledBreakout(s,tolerance=.035){
 if(!num(tolerance)||tolerance<0||!tangledKeys.every(k=>num(s[k])))return false;
 const prior=[s.prevMa5,s.prevMa10,s.prevMa20],min=Math.min(...prior);
 return min>0&&(Math.max(...prior)-min)/min<=tolerance+Number.EPSILON &&
   s.close>Math.max(s.ma5,s.ma10,s.ma20)&&s.changePct>3;
}
const cp=(n)=>above('changePct',n,'漲幅逾'+n+'%');
const v=(n)=>above('volumeLots',n,'成交量逾'+n+'張');
const make=(id,name,gates,chip=null)=>Object.freeze({id,name,gates:Object.freeze(gates),chip,dataMode:chip?.broker?MODES.missing:chip?MODES.proxy:MODES.exact});
export const STRATEGIES=Object.freeze([
 make('breakout_ma20_ma60','突破月季線',[floor,cp(1),high(5),liquid,cross,v(500),ma20]),
 make('tangled_ma_breakout','糾結突破',[floor,high(5),liquid,gate('均線糾結突破',tangledKeys,isMaTangledBreakout),v(1000),up('close','ma60','收盤高於60MA'),ma20]),
 make('chip_whale','籌碼大戶選股',[cp(0),foreign,v(2000),up('close','ma10','收盤高於10MA')],{days:1,min:20}),
 make('bull_trust_concentrated','多頭主投集中',[cp(1),high(3),v(1000),trustRank,ma20],{days:1,min:15}),
 make('chip_concentrated_turnover','籌碼集中成交值',[cp(0),v(1000),up('close','ma10','收盤高於10MA'),rank('turnoverRank',250,'成交值前250')],{days:1,min:10}),
 make('four_ma_up_chip_concentrated','四線上揚籌碼集中',[cp(0),high(20),gate('四線多頭排列',['ma5','ma10','ma20','ma60'],s=>s.ma5>s.ma10&&s.ma10>s.ma20&&s.ma20>s.ma60),v(1000),up('close','ma20','收盤高於20MA'),up('ma20','ma60','20MA高於60MA'),up('ma60','prevMa60','60MA↑')],{days:5,min:10}),
 make('bull_foreign_trust_chip','多頭土洋同買籌碼集中',[cp(1),high(3),foreign,trust,v(1000),ma20],{days:1,min:10}),
 make('chip_concentrated_volume','籌碼集中成交量',[cp(0),v(1000),up('close','ma10','收盤高於10MA'),rank('volumeRank',250,'成交量前250')],{days:1,min:10}),
 make('breakout_ma60_major','突破季線 主力',[cp(3),high(3),liquid,cross,v(1000),above('shareCapitalNtd',500_000_000,'實收股本逾5億元')],{broker:true,min:10}),
]);
export function evaluateStrategy(id,s,{tangleTolerance=.035}={}){
 const def=STRATEGIES.find(x=>x.id===id);
 if(!def)throw new RangeError('Unknown strategy: '+id);
 if(num(s.trustBuyRank))s={...s,trustTop500Verified:Number(s.trustBuyRank>=1&&s.trustBuyRank<=500)};
 const failedReasons=[],missingFields=[],signals=[];
 let dataMode=MODES.exact;
 function test(g){
  const missing=g.keys.filter(k=>!num(s[k]));
  if(missing.length){missingFields.push(...missing);return;}
  const pass=g.check===isMaTangledBreakout?g.check(s,tangleTolerance):g.check(s);
  (pass?signals:failedReasons).push(g.label);
 }
 def.gates.forEach(test);
 if(def.chip){
  const {broker,days,min}=def.chip;
  const k=broker?'top1BrokerBuyRatio1d':'chipConcentration'+days+'d';
  const proxy='institutionalProxy'+days+'d';
  if(num(s[k]))test(above(k,min,broker?'TOP1券商買超占比逾'+min+'%':'券商集中度逾'+min+'%'));
  else if(!broker){
   dataMode=MODES.proxy;
   test(above(proxy,min,'法人代理逾'+min+'%'));
  }else {
   dataMode=MODES.missing;
   missingFields.push(k);
  }
 }
 const unique=[...new Set(missingFields)];
 failedReasons.push(...unique.map(k=>'缺少：'+k));
 return {matched:failedReasons.length===0,failedReasons,dataMode,missingFields:unique,signals};
}

export function deriveHistory(bars,sessions){
 const byDate=new Map(bars.map(b=>[b.date,b]));
 const recent=n=>sessions.slice(-n).map(d=>byDate.get(d));
 const calc=(n,offset,key,fn)=>{
  if(sessions.length<n+offset)return null;
  const rows=recent(n+offset).slice(0,n);
  return rows.length===n&&rows.every(b=>num(b?.[key])&&(key==='volume'?b[key]>=0:b[key]>0))?fn(rows.map(b=>b[key])):null;
 };
 const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
 const [today,prior]=[byDate.get(sessions.at(-1)),byDate.get(sessions.at(-2))];
 const prevClose=prior?.close??null,close=today?.close??null,high=today?.high??null;
 const x={close,prevClose,high,changePct:close>0&&prevClose>0?(close-prevClose)/prevClose*100:null};
 for(const n of [5,10,20,60]){
  x['ma'+n]=calc(n,0,'close',mean);
  x['prevMa'+n]=calc(n,1,'close',mean);
 }
 for(const n of [3,5,20]){
  const key='high'+n+'dPrev';
  x[key]=calc(n,1,'high',v=>Math.max(...v));
  x['is'+n+'dHigh']=num(high)&&num(x[key])?high>=x[key]:null;
 }
 // Prior five complete sessions, expressed in trading lots.
 const vol=calc(5,1,'volume',mean);
 x.volMa5=vol===null?null:vol/1000;
 return x;
}

export function institutionalMetrics(rows,quotes){
 const last=rows.at(-1),quote=quotes.at(-1);
 const valid=r=>Array.isArray(r)&&[1,2,3,4].every(k=>num(r[k]))&&Math.abs(r[1]+r[2]+r[3]-r[4])<.002;
 const ratio=(rs,qs)=>{
  if(!rs.length||rs.length!==qs.length||!rs.every((r,i)=>valid(r)&&r[0]===qs[i]?.date&&num(qs[i].volumeLots)&&qs[i].volumeLots>0))return null;
  return rs.reduce((a,r)=>a+r[4],0)/qs.reduce((a,q)=>a+q.volumeLots,0)*100;
 };
 const out={institutionalProxy1d:ratio([last],[quote]),institutionalProxy5d:rows.length>=5?ratio(rows.slice(-5),quotes.slice(-5)):null};
 ['foreign','trust','dealer'].forEach((name,i)=>{
  let k=0;
  if(valid(last)&&last[0]===quote?.date){
   for(let j=rows.length-1;j>=0&&valid(rows[j])&&rows[j][0]===quotes[j]?.date&&rows[j][i+1]>0;j--)k++;
   out[name+'ConsecutiveBuyDays']=k;
  }else out[name+'ConsecutiveBuyDays']=null;
 });
 out.trustBuyLots=valid(last)&&last[0]===quote?.date?last[2]:null;
 return out;
}

export function assignRanks(rows,key,target,{positiveOnly=false}={}){
 const sorted=rows.filter(r=>num(r[key])&&(!positiveOnly||r[key]>0))
  .sort((a,b)=>b[key]-a[key]||a.code.localeCompare(b.code));
 // A missing cohort can understate an official rank; do not label it as global.
 if(rows.some(r=>!num(r[key])))return false;
 rows.forEach(r=>{r[target]=0;});
 sorted.forEach((r,i)=>{r[target]=i+1;});
 return true;
}

// Find provable top-500 membership without mislabeling a partial exact rank.
// Every unobserved stock could rank ahead, so the known rank plus the unknown
// count is the worst case; unresolved cutoff membership stays null.
export function assignTrustMembership(rows,cutoff=500){
 const unknown=rows.filter(r=>!num(r.trustBuyLots)).length;
 const sorted=rows.filter(r=>num(r.trustBuyLots)&&r.trustBuyLots>0)
  .sort((a,b)=>b.trustBuyLots-a.trustBuyLots||a.code.localeCompare(b.code));
 rows.forEach(r=>{r.trustTop500Verified=num(r.trustBuyLots)&&r.trustBuyLots<=0?0:null;});
 sorted.forEach((r,i)=>{
  const rank=i+1;
  r.trustTop500Verified=rank+unknown<=cutoff?1:rank>cutoff?0:null;
 });
}
