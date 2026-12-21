// Pure post-close candidate evaluator. Inputs: verified ascending daily bars,
// volume in shares, turnover in TWD; eligibility verified by caller for session.
// No live quotes, orders or future bars. Thresholds are provisional.
import {LIQUIDITY_V957} from './strategy-liquidity-v957.mjs';
export const RULE_VERSION = 'nextday-daytrade-v1';
// TWSE ordinary stock tick schedule; other instrument types must be excluded upstream.
export function roundStockPrice(price, direction) {
  if(!Number.isFinite(price)||price<=0||!['up','down'].includes(direction)) return NaN;
  const tick=price<10?.01:price<50?.05:price<100?.1:price<500?.5:price<1000?1:5;
  const units=price/tick;
  return Number(((direction==='up'?Math.ceil(units-1e-9):Math.floor(units+1e-9))*tick).toFixed(2));
}
export function evaluateNextDay({bars, date, eligible, restricted, feeRate=.001425, taxRate=.0015, slippageRate=.0005}) {
  const out=(status,reason,extra={})=>({status,reason,ruleVersion:RULE_VERSION,date,...extra});
  if(eligible!==true || restricted!==false) return out(eligible===false||restricted===true?'EXCLUDED':'INSUFFICIENT_DATA','當沖資格或交易限制');
  if(!Array.isArray(bars)||bars.length<21||bars.at(-1)?.date!==date) return out('INSUFFICIENT_DATA','日K不足或日期不符');
  const b=bars.slice(-21);
  if(b.some((x,i)=>typeof x.date!=='string'||x.date>date||(i>0&&x.date<=b[i-1].date)||!['open','high','low','close','volume'].every(k=>Number.isFinite(x[k])&&x[k]>0)||x.high<Math.max(x.open,x.close)||x.low>Math.min(x.open,x.close))) return out('INSUFFICIENT_DATA','日K無效');
  if(![feeRate,taxRate,slippageRate].every(x=>Number.isFinite(x)&&x>=0&&x<.05)) return out('INSUFFICIENT_DATA','成本參數無效');
  const t=b.at(-1), p=b.at(-2), avg=(a,k)=>a.reduce((s,x)=>s+x[k],0)/a.length;
  if(!Number.isFinite(t.turnover)||t.turnover<=0) return out('INSUFFICIENT_DATA','成交金額不足');
  const v5=avg(b.slice(-6,-1),'volume'), ratio=t.volume/v5;
  if(t.volume<LIQUIDITY_V957.minTodayShares||v5<LIQUIDITY_V957.minPrior5AverageShares||t.turnover<LIQUIDITY_V957.minDaytradeTurnoverNTD||ratio<1.25) return out('FAIL','流動性或量比不足');
  const atr=averageRange(b);
  const atrPct=atr/t.close, range=t.high-t.low, pos=range?(t.close-t.low)/range:0, wick=range?(t.high-Math.max(t.open,t.close))/range:0;
  const ma5=avg(b.slice(-5),'close'), ma10=avg(b.slice(-10),'close'), prevMa5=avg(b.slice(-6,-1),'close');
  if(atrPct<.02||atrPct>.06||pos<.6||wick>=.35||t.close<ma5||ma5<prevMa5||ma5<ma10||t.close/b.at(-6).close-1>.15||(ratio>=3&&(t.close/p.close-1<.02||pos<.7))) return out('FAIL','波動、短線方向或過熱風險');
  const {plans}=checkPlans(b,ma5,atr,feeRate,taxRate,slippageRate);
  return plans.length?out('CANDIDATE','隔日人工確認，非進場指令',{...plans[0],atrPct,ratio,turnover:t.turnover}):out('FAIL','無符合成本及停損條件的近端計畫');
}

// For already audited observations only. Never grant eligibility or publish a plan.
export function explainPlan(bars){
  const b=bars.slice(-21);
  if(b.length!==21)return null;
  const ma5=b.slice(-5).reduce((sum,x)=>sum+x.close,0)/5;
  const atr=averageRange(b);
  const {plans,stage}=checkPlans(b,ma5,atr,.001425,.0015,.0005);
  return plans.length?null:['沒有出現回測轉強或接近突破的走勢','前十天找不到更高的價位當目標',
    '停損位置不合適','停損距離超過 1.5%，可能承受太多損失','參考價格比收盤高出 2% 以上',
    '扣掉費用後，預估空間不足 1%','可能賺到的金額不到可能損失的 1.5 倍'][stage];
}
function checkPlans(b,ma5,atr,feeRate,taxRate,slippageRate){
  const t=b.at(-1);
  let stage=0;
  const prior=b.slice(-11,-1), levels=prior.map(x=>x.high).filter(x=>x>t.close).sort((a,z)=>a-z);
  const setups=[];
  // Reference prices only; exchange tick rounding and next-session eligibility
  // must be applied by integration before formal publication.
  if(t.low<=ma5*1.005&&t.close>ma5&&t.close>t.open) setups.push({type:'低位回踩轉強',entry:t.close,stop:Math.min(t.low,ma5)});
  if(t.high>t.close&&t.high/t.close-1<=.02) setups.push({type:'近端突破',entry:t.high,stop:Math.max(t.low,t.close-atr*.35)});
  const plans=[];
  for(const s of setups){
    const entry=roundStockPrice(s.entry,'up'), stop=roundStockPrice(s.stop,'down');
    const rawTarget=levels.find(x=>x>entry);
    const target=roundStockPrice(rawTarget,'down');
    stage=Math.max(stage,1);
    if(!Number.isFinite(target)||target<=entry)continue;
    stage=Math.max(stage,2);
    if(!Number.isFinite(stop)||stop<=0||stop>=entry)continue;
    stage=Math.max(stage,3);
    if(1-stop/entry>.015)continue;
    stage=Math.max(stage,4);
    if(entry/t.close-1>.02)continue;
    const buy=entry*(1+feeRate+slippageRate), sell=x=>x*(1-feeRate-taxRate-slippageRate);
    const reward=(sell(target)-buy)/buy, risk=(buy-sell(stop))/buy;
    stage=Math.max(stage,5);
    if(reward<.01||risk<=0)continue;
    stage=Math.max(stage,6);
    if(reward/risk<1.5)continue;
    plans.push({...s,entry,stop,target,netReward:reward,netRisk:risk,netRR:reward/risk,noChase:entry});
  }
  plans.sort((a,z)=>z.netRR-a.netRR||a.netRisk-z.netRisk);
  return {plans,stage};
}
function averageRange(b){
  return b.slice(-14).reduce((s,x,i)=>{const prev=b[b.length-15+i].close;return s+Math.max(x.high-x.low,Math.abs(x.high-prev),Math.abs(x.low-prev));},0)/14;
}
