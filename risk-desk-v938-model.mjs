import {verifyInstitutionalFacts} from './market-risk-snapshot-v934.mjs';

const DATE=/^20\d{2}-\d{2}-\d{2}$/;
const mean=rows=>rows.reduce((sum,n)=>sum+n,0)/rows.length;
const clamp=(n,low,high)=>Math.min(high,Math.max(low,n));
function std(rows){
 const avg=mean(rows);
 return Math.sqrt(rows.reduce((sum,n)=>sum+(n-avg)**2,0)/(rows.length-1));
}
const finite=Number.isFinite;
const labels=['極度恐懼','恐懼警戒','中性','貪婪多頭','極度貪婪'];
const colors=['#047857','#45816b','#93682e','#b64943','#a6283f'];

// Closed-session study only: no forecasts or personalized recommendations.
// The score combines trend and participation; HV is explicitly non-directional.
export function riskSentiment(snapshot){
 const b=snapshot?.breadth,d=snapshot?.ma20DeviationPct;
 if(!finite(d)||!b||!Number.isSafeInteger(b.denominator)||b.denominator<=0||
    ![b.up,b.down,b.flat,b.unmatched].every(v=>Number.isSafeInteger(v)&&v>=0)||
    b.up+b.down+b.flat+b.unmatched!==b.denominator||b.up+b.down+b.flat<b.denominator*.9)return null;
 const trend=clamp(50+d*5,0,100);
 const participation=50+50*(b.up-b.down)/b.denominator;
 const score=Math.round((trend+participation)/2);
 const band=Math.min(4,Math.floor(score/20));
 return {score,band,label:labels[band],color:colors[band]};
}
export const moodBands=labels.map((name,i)=>({name,color:colors[i]}));
export function riskExposure(hv,sentiment){
 if(!finite(hv)||hv<0||!sentiment||!finite(sentiment.score)||sentiment.score<0||sentiment.score>100)return null;
 const {score}=sentiment;
 let low,high;
 if(hv>=30){low=15;high=35;}
 else if(hv>=20){low=25;high=50;}
 else if(hv>=15){low=35;high=60;}
 else{low=45;high=70;}
 if(score<20||score>=80){low-=10;high-=10;}
 else if(score<40){low-=5;high-=5;}
 const checklist=[
   hv>=30?'波動高：降低集中度，不因股價急拉而追價。':'先看收盤有沒有站穩，不把盤中觸價當成確認。',
   score<40?'情緒偏弱：先等廣度改善，別只看少數權值股反彈。':score>=80?'情緒過熱：先查還有多少上方空間，不把強勢當成必漲。':'情緒與波動分開看；不是紅盤就能忽略風險。',
   '分批前先寫好失效條件；條件不再成立，就不加碼。'
 ];
 return {holding:[low,high],cash:[100-high,100-low],tranches:[50,30,20],checklist};
}
export function institutionalFive(index,date,receipts=[]){
 const calendar=index?.tradingCalendar?.dates;
 if(!Array.isArray(calendar)||!Array.isArray(receipts))return null;
 const i=calendar.indexOf(date);
 if(i<4)return null;
 const sessions=calendar.slice(i-4,i+1);
 if(sessions.some((d,j)=>!DATE.test(d)||(j>0&&d<=sessions[j-1])))return null;
 const facts=sessions.map(d=>{
  const matches=receipts.filter(v=>v?.date===d);
  return matches.length===1?verifyInstitutionalFacts(matches[0],d):null;
 });
 if(facts.some(v=>!v||v.scope!==facts[0].scope))return null;
 const sums=Object.fromEntries(['foreign','trust','dealer','total'].map(key=>[key,facts.reduce((s,f)=>s+f[key],0)]));
 if(!Object.values(sums).every(Number.isSafeInteger))return null;
 return {scope:facts[0].scope,from:sessions[0],to:date,...sums};
}
export function buildRiskSeries(index,snapshot){
 const {date,close,hv20Pct}=snapshot||{};
 const bars=index?.dailySeries,calendar=index?.tradingCalendar?.dates;
 if(!DATE.test(date||'')||!finite(close)||!finite(hv20Pct)||
   index?.closeDate!==date||index.completed!==true||index.dailySeriesMeta?.onlyCompletedBars!==true||
   !Array.isArray(bars)||!Array.isArray(calendar)||bars.at(-1)?.date!==date||bars.at(-1)?.close!==close)return [];
 const end=calendar.indexOf(date);
 const expected=calendar.slice(0,end+1).slice(-71),byDate=bars.slice(-71);
 if(end<51||byDate.length<52||expected.slice(-byDate.length).length!==byDate.length||
   !byDate.every((bar,i)=>bar?.date===expected[expected.length-byDate.length+i]&&DATE.test(bar.date)&&
   (!i||bar.date>byDate[i-1].date)&&finite(bar.close)&&bar.close>0&&bar.completed!==false&&bar.isComplete!==false))return [];
 const hv=[];
 for(let i=20;i<byDate.length;i++){
  const window=byDate.slice(i-20,i+1);
  const returns=window.slice(1).map((v,j)=>Math.log(v.close/window[j].close));
  const vol=std(returns)*Math.sqrt(252)*100;
  const tail=[...hv.slice(-19).map(row=>row.hv),vol];
  let bands=null;
  if(tail.length===20){
   const average=mean(tail),sd=std(tail);
   bands={upper:average+1.85*sd,average,lower:average-1.85*sd};
  }
  const last=hv.at(-1);
  const signal=last&&last.hv<30&&vol>=30?'升破 30%':
   last&&last.hv>=20&&vol<20?'降破 20%':null;
  hv.push({date:byDate[i].date,close:byDate[i].close,hv:vol,bands,signal});
 }
 const series=hv.slice(-32);
 return series.length===32&&Math.abs(series.at(-1).hv-hv20Pct)<1e-8?series:[];
}
