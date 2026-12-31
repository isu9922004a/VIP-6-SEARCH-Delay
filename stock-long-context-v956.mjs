import {verifiedExtensionCovers} from './calendar-coverage.mjs';
// V9.56 display-only daily research. No new screening gates or intraday inference.
import {verifiedPriceWindow} from './postclose-context-v955.mjs';
import {roundStockPrice} from './nextday-daytrade-v1.mjs';
const good=x=>Number.isFinite(x)&&x>0;
const f=x=>x.toLocaleString('zh-TW',{maximumFractionDigits:2});
const pct=x=>(x>0?'+':'')+x.toFixed(2)+'%';
const day=/^\d{4}-\d{2}-\d{2}$/;
export function currentCompletedDate(index,now=new Date()){
 const cal=index?.tradingCalendar;
 if(index?.symbol!=='TAIEX'||index?.completed!==true||cal?.verified!==true||
    !Array.isArray(cal.dates)||cal.dates.some((d,i)=>!day.test(d)||i&&d<=cal.dates[i-1])||!Number.isFinite(+now))return null;
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 const today=parts.year+'-'+parts.month+'-'+parts.day;
 if(!String(cal.coverageYear).split('-').includes(parts.year)&&!verifiedExtensionCovers(cal,today))return null;
 const expected=cal.dates.filter(d=>d<today||d===today&&Number(parts.hour)*60+Number(parts.minute)>=900).at(-1);
 return expected&&index.closeDate===expected?expected:null;
}
export function matchesDailyQuote(raw,quote,date){
 const last=raw?.canonicalBars?.at(-1);
 return !!(last&&date===raw.closeDate&&last.date===date&&quote?.code===raw.stock&&quote.name===raw.name&&
  quote.market===raw.market&&String(quote.quoteDate)===date.replaceAll('-','')&&raw.close===quote.close&&
  ['open','high','low','close'].every(k=>good(quote[k])&&quote[k]===last[k]));
}
// Calculated only from actual completed daily bars; not a 60-min model.
export function longDailyContext(raw,{date,quote}={}){
 if(!date||!matchesDailyQuote(raw,quote,date))return null;
 const window=verifiedPriceWindow(raw);
 if(!window||window.bars.length<20)return null;
 const b=window.bars,last=b.at(-1),avg=n=>b.slice(-n).reduce((s,x)=>s+x.close,0)/n;
 const ma5=(last.close/avg(5)-1)*100,ma20=(last.close/avg(20)-1)*100;
 const lines=['收盤距5日均價 '+pct(ma5)+'｜距20日均價 '+pct(ma20)+(window.actionsVerified?'。':'（未還原日K，歷史除權息未核驗；僅顯示算式，不判定過熱）。')];
 const highGap=(last.high/last.close-1)*100,range=last.high-last.low;
 lines.push('今日最高 '+f(last.high)+' 元｜最低 '+f(last.low)+' 元｜收盤 '+f(last.close)+' 元。');
 if(range>0)lines.push('收盤位於今日高低區間的 '+((last.close-last.low)/range*100).toFixed(0)+'%；距今日高點 '+highGap.toFixed(2)+'%。盤中回落不等於假突破。');
 lines.push('盤後追價警戒：價位若偏離日均線或接近既有已確認壓力，先核對隔日走勢；不把盤後距離直接當買點。');
 return {date,lines};
}
// Reuse exact archived plan and verify its published net figures, not a new target.
export function longPlanDetails(row){
 const {entry,stop,target,noChase,netRisk,netReward,netRR}=row??{};
 if(![entry,stop,target,noChase,netRisk,netReward,netRR].every(good)||
    !(stop<entry&&entry<=noChase&&noChase<target)||
    [entry,stop,target,noChase].some(x=>roundStockPrice(x,'up')!==x))return null;
 // Fixed documented cost assumptions used by the existing nextday-daytrade-v1.
 const buy=entry*(1+.001425+.0005), sell=x=>x*(1-.001425-.0015-.0005);
 const risk=(buy-sell(stop))/buy,reward=(sell(target)-buy)/buy;
 if(Math.abs(risk-netRisk)>1e-8||Math.abs(reward-netReward)>1e-8||Math.abs(reward/risk-netRR)>1e-8||
    reward<.01||reward/risk<1.5)return null;
 return {target,netRR,lines:[
  '停利參考 '+f(target)+' 元｜追價上限 '+f(noChase)+' 元。',
  '按觸發價試算每張：停損 -'+f(Math.round((buy-sell(stop))*1000))+' 元｜目標 +'+f(Math.round((sell(target)-buy)*1000))+' 元｜淨風報比 1：'+netRR.toFixed(2)+'。',
  '成本假設：雙邊各0.1425%手續費及0.05%滑價、賣出現股當沖稅0.15%；實際費率及成交可能不同；跳空停損不保證成交。',
  '隔日須人工確認：突破或回測站穩才評估；超過追價上限或失守停損參考即取消，不直接追價。'
 ]};
}
