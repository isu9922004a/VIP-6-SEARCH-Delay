/** Fixed, reproducible research replay. No publication or strategy side effects. */
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {COST,validateSnapshot} from './build-short-performance-v959.mjs';
import {evaluateStrategy,deriveHistory} from '../custom-screener-strategies.mjs';
import {computeAtrSeries} from '../atr-risk.mjs';
import {evaluateBreakoutReview} from '../strategy-breakout-review-v958.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const mean=a=>a.reduce((n,x)=>n+x,0)/a.length;
const r2=x=>Math.round(x*100)/100;
const valid=b=>b&&['open','high','low','close','volume'].every(k=>Number.isFinite(b[k])&&b[k]>0)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
const ordinary=(q)=>q&&/^[1-9]\d{3}$/.test(q.code)&&!/^91\d{2}$/.test(q.code)&&!q.isSpecialProduct&&!/ETF|ETN|DR|REIT|WARRANT|PREFERRED|BOND|FUND|BENEFICIARY/.test(String(q.securityType||q.productType||'').toUpperCase())&&!/受益證券|權證|特別股|基金/.test(q.name||'');
const eq=(q,b)=>q&&b&&['open','high','low','close','volume'].every(k=>q[k]===b[k]);
const marketOk=(m,d)=>validateSnapshot(m,d);
const hashOk=(o)=>{const{contentSha256,...body}=o??{};return contentSha256===sha(JSON.stringify(body));};
const horizons=[1,3,5,10,20];
const getGate=(b)=>{const high=Math.max(...b.slice(-6,-1).map(x=>x.high)),now=b.at(-1),range=now.high-now.low;return {high,closeConfirm:now.close>high,wick:range>0?(now.high-Math.max(now.open,now.close))/range:null,location:range>0?(now.close-now.low)/range:null};};
export const gapOk=(signal,next,breakout=null)=>next.open<signal.close*1.03-1e-9&&(breakout===null||next.open>=breakout);
export function priorFailure(b){
  // Freeze each previous closing breakout at its own prior five-day high. No future days.
  const t=b.length-1;
  for(let i=Math.max(5,t-6);i<t;i++){
    const level=Math.max(...b.slice(i-5,i).map(x=>x.high));
    if(b[i].close>level&&b.slice(Math.max(i+1,t-2),t+1).some(x=>x.close<level))return true;
  }
  return false;
}
export function squeeze(b){
  if(b.length<80)return false;
  const t=b.length-1,now=b[t],avg5=mean(b.slice(-5).map(x=>x.tradeValue>0?x.tradeValue:x.close*x.volume));
  const ma20=mean(b.slice(-20).map(x=>x.close)),hi=Math.max(...b.slice(-60).map(x=>x.high));
  const v5=mean(b.slice(-5).map(x=>x.volume)),v20=mean(b.slice(-20).map(x=>x.volume));
  if(avg5<1e8||now.close<ma20||(hi-now.close)/hi>.08||v5/v20>.8||now.volume<1e6||mean(b.slice(-6,-1).map(x=>x.volume))<1e6)return false;
  const widths=[];
  for(let j=t-59;j<=t;j++){
    const a=b.slice(j-19,j+1).map(x=>x.close),m=mean(a);
    widths.push(4*Math.sqrt(mean(a.map(x=>(x-m)**2)))/m);
  }
  return widths.filter(w=>w<=widths.at(-1)).length/widths.length<=.35;
}
export function features(b){
  const sessions=b.map(x=>x.date),d=deriveHistory(b,sessions),last=b.at(-1),prev=b.at(-2);
  const {high,closeConfirm,wick,location}=getGate(b);
  const liquid=last.volume>=1e6&&d.volMa5>=1000;
  return {...d,volumeLots:last.volume/1000,liquid,high,closeConfirm,wick,location,trend:d.ma20>d.prevMa20&&d.close>d.ma60,
    strong:wick!==null&&location!==null&&wick<=.35&&location>=.6,
    cool:d.close/d.ma20<1.08,failedRecently:priorFailure(b),priorVolume:prev.volume};
}
export function signalRules(b,q,{squeezeObserved=false}={}){
  if(b.length<60||!ordinary(q))return null;
  const f=features(b),last=b.at(-1),prev=b.at(-2);
  const amount=q.tradeValueSource==='OFFICIAL_REPORTED'?q.officialTradeValue:null;
  const industry=String(q.industryName||q.industry||''),ic=String(q.industryCode||'').padStart(2,'0');
  const sector=!!(industry||ic!=='00')&&!['17','22','14'].includes(ic)&&!/金融|銀行|保險|證券|金控|生技|營建|建材營造/.test(industry);
  const b5=f.liquid&&sector&&Number.isFinite(amount)&&amount>5e8&&amount/q.volume>=q.low-.02&&amount/q.volume<=q.high+.02&&last.volume>2*prev.volume&&last.close>f.ma20&&prev.close<=f.prevMa20;
  const b8=evaluateStrategy('tangled_ma_breakout',{...f,high:last.high}).matched;
  const b11=squeeze(b);
  const launch=squeezeObserved&&f.liquid&&f.volumeLots>=Math.max(1000,1.5*f.volMa5)&&f.closeConfirm&&f.wick!==null&&f.wick<=.3&&f.location>=.65&&f.ma20>f.prevMa20&&f.cool;
  return {f,b5,b8,b11,launch};
}
export function measureTrade({signal,history,future,breakout,exitMode='close'}){
  if(!valid(signal)||!future.length||future.some(x=>!valid(x))||future[0].high===future[0].low)return null;
  const entry=future[0].open;
  // Full path eligibility is determined before reporting performance; not an entry filter.
  if(future.at(-1).high===future.at(-1).low)return null;
  let exit=future.at(-1).close,mae=0,mfe=0,stopped=false,stop=null;
  if(exitMode!=='close'){
    const atr=computeAtrSeries(history,14).at(-1);
    if(!(atr>0)||!(entry-2*atr>0))return null;
    stop=entry-2*atr;
  }
  for(const [i,bar] of future.entries()){
    if(stop!==null&&(bar.open<=stop||bar.low<=stop)){
      if(bar.high===bar.low)return null; // no assured exit
      exit=bar.open<=stop?bar.open:stop;stopped=true;
      mae=Math.min(mae,(exit/entry-1)*100); // do not count post-exit lows
      // Intraday order unknown: no claiming same-day high before stop.
      break;
    }
    mae=Math.min(mae,(bar.low/entry-1)*100);mfe=Math.max(mfe,(bar.high/entry-1)*100);
    if(exitMode==='trailing'){
      const atr=computeAtrSeries([...history,...future.slice(0,i+1)],14).at(-1);
      if(atr>0)stop=Math.max(stop,bar.high-3*atr);
    }
  }
  return {net:(exit*(1-COST.feeEachSide-COST.sellTax)/(entry*(1+COST.feeEachSide))-1)*100,
    gross:(exit/entry-1)*100,mae,mfe,stopped,breakout,failed:breakout!==null&&future.some(x=>x.close<breakout)};
}
export function summarize(samples,{missing=0,immature=0,skipped=0,failures=[]}={}){
 const pct=(a,p)=>a.length?r2(a.filter(p).length/a.length*100):null;
 const avg=(a,k)=>a.length?r2(mean(a.map(x=>x[k]))):null;
 const s=samples.map(x=>x.net).sort((a,b)=>a-b),i=Math.floor(s.length/2);
 const med=s.length?r2(s.length%2?s[i]:(s[i-1]+s[i])/2):null;
 return {samples:s.length,netPositiveRate:pct(samples,x=>x.net>0),avgNetPct:avg(samples,'net'),medianNetPct:med,
    winRate:pct(samples,x=>x.gross>0),avgCloseReturnPct:avg(samples,'gross'),avgMaxGainPct:avg(samples,'mfe'),avgMaePct:avg(samples,'mae'),hit5PctRate:pct(samples,x=>x.mfe>=5),
    breakoutSamples:failures.length,failedBreakoutRate:pct(failures,x=>x.failed),stopped:pct(samples,x=>x.stopped),missing,immature,skipped};
}
const variantNames={
  5:['baseline','trend','close_confirm','candle_quality','breakout_quality','cool','no_chase','prior_failure','v958_clear','all_filters','market_regime','atr_stop','atr_trailing'],
  8:['baseline','close_confirm','candle_quality','no_chase','all_filters','market_regime','atr_stop','atr_trailing'],
  11:['baseline','launch','market_regime','launch_market_regime','atr_stop','atr_trailing','launch_atr_stop','launch_atr_trailing']
};
export async function buildBreakoutBacktest({root=process.cwd(),onVerifiedEvidence}={}){
  const read=async p=>readFile(resolve(root,p));
  const json=async p=>JSON.parse(await read(p));
  const [ref,long,market,index]=await Promise.all(['data/breakout-reference/latest.json','data/long-history/latest.json','data/market/latest.json','data/index/TAIEX.json'].map(json));
  if(!hashOk(ref)||!hashOk(long)||ref.schema!=='BREAKOUT_REFERENCE_V1'||long.schema!=='LONG_HISTORY_V1'||ref.sourceHash!==long.contentSha256||long.snapshotHash!==market.contentSha256||ref.date!==market.tradeDateIso||long.date!==ref.date||!marketOk(market,ref.date))throw Error('Unverified reference/market lineage');
  const dates=ref.dates;
  if(!Array.isArray(dates)||dates.length<85||dates.at(-1)!==ref.date||dates.some((d,i)=>!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d)||(i&&d<=dates[i-1]))||JSON.stringify(long.dates.slice(-dates.length))!==JSON.stringify(dates)||index.tradingCalendar?.verified!==true)throw Error('Unverified calendar');
  if(index.symbol!=='TAIEX'||index.completed!==true||index.closeDate!==ref.date||index.dailySeriesMeta?.onlyCompletedBars!==true||!Array.isArray(index.dailySeries)||index.dailySeries.at(-1)?.date!==ref.date||index.dailySeries.some((b,i)=>!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||i&&b.date<=index.dailySeries[i-1].date||!Number.isFinite(b.close)||b.close<=0))throw Error('Index price history unverified');
  const calendarSet=new Set(index.tradingCalendar.dates);
  if(dates.some(d=>!calendarSet.has(d)))throw Error('Calendar missing reference session');
  const maps={},receiptMap=new Map(ref.receipts.map(r=>[r.market+':'+r.date,r]));
  if(receiptMap.size!==2*(dates.length-1)||receiptMap.size!==ref.receipts.length)throw Error('Incomplete reference receipts');
  const quoteMaps=new Map(),quoteHashes={},missingSnapshots=[];
  // Archived same-day quote universe defines signals. Earlier research days only warm up.
  const signalDays=dates.slice(-30);
  for(const date of signalDays){
    let m;
    try{m=date===ref.date?market:await json('data/market/archive/'+date+'.json');}catch{missingSnapshots.push(date);continue;}
    const q=marketOk(m,date);if(!q){missingSnapshots.push(date);continue;}
    quoteMaps.set(date,q);quoteHashes[date]=m.contentSha256;
  }
  for(const exchange of ['TWSE','TPEX']){
    const arr=[];let previousHash=null;
    for(const [i,date] of dates.entries()){
      const bytes=gunzipSync(await read('data/research/days/'+exchange+'-'+date+'.json.gz')),d=JSON.parse(bytes),hash=sha(bytes);
      const provenance=long.dailyHashes.find(x=>x.market===exchange&&x.date===date);
      const receipt=receiptMap.get(exchange+':'+date);
      if(d.schema!=='OFFICIAL_MARKET_DAY_V1'||d.date!==date||d.market!==exchange||d.volumeUnit!=='shares'||provenance?.url!==d.source||!d.rows?.length)throw Error('Invalid official day '+exchange+' '+date);
      // Source raw hashes can differ only if independently authenticated by the receipt:
      // exact normalized daily bytes, exchange source hash and previous bytes must all match.
      if(i&&(receipt?.prevHash!==previousHash||receipt?.dayHash!==hash||receipt?.previous!==dates[i-1]||receipt?.count!==d.rows.length||receipt?.sourceHash!==provenance?.sha256||!Array.isArray(receipt.excluded)))throw Error('Reference mismatch '+exchange+' '+date);
      const denied=new Set(receipt?.excluded??[]), map=new Map();
      for(const b of d.rows){
        if(b.date!==date||map.has(b.code)||!/^\d{4}$/.test(b.code))throw Error('Bad day rows '+date);
        const q=quoteMaps.get(date)?.get(b.code);
        map.set(b.code,{...b,verified:valid(b),sameBasis:i>0&&!denied.has(b.code),tradeValue:eq(q,b)&&q.tradeValueSource==='OFFICIAL_REPORTED'?q.officialTradeValue:null});
      }
      arr.push(map);previousHash=hash;
    }
    maps[exchange]=arr;
  }
  if(typeof onVerifiedEvidence==='function')await onVerifiedEvidence({maps,dates,referenceSha256:ref.contentSha256,market});
  const indexBars=new Map(index.dailySeries.map(x=>[x.date,x]));
  const book=new Map();
  for(const [strategy,variants] of Object.entries(variantNames))for(const variant of variants)book.set(strategy+':'+variant,{strategy:Number(strategy),variant,signalCount:0,dates:new Set(),records:Object.fromEntries(horizons.map(h=>[h,{samples:[],missing:0,immature:0,skipped:0,failures:[]}]))});
  const metrics={eligibleStockDays:0,missingSignalQuote:0,insufficient61:0,insufficient80:0,signalDays:signalDays.length};
  const add=(id,variant,b,i,full,level,checkOpen=false,exitMode='close')=>{
    const g=book.get(id+':'+variant),signal=b.at(-1);g.signalCount++;g.dates.add(signal.date);
    for(const h of horizons){
      const r=g.records[h];
      if(i+h>=dates.length){r.immature++;continue;}
      const future=full.slice(i+1,i+h+1);
      if(future.length!==h||future.some(x=>!x?.verified||!x.sameBasis)){r.missing++;continue;}
      if(checkOpen&&!gapOk(signal,future[0],id===8?getGate(b).high:null)){r.skipped++;continue;}
      const v=measureTrade({signal,history:b,future,breakout:level,exitMode});
      if(!v){r.missing++;continue;}r.samples.push(v);
      // Always use a fixed 5-day closing re-break failure window, independent of return horizon.
      const f5=full.slice(i+1,i+6);
      if(level!==null&&f5.length===5&&f5.every(x=>x?.verified&&x.sameBasis))r.failures.push({failed:f5.some(x=>x.close<level)});
    }
  };
  for(const exchange of ['TWSE','TPEX']){
    const arr=maps[exchange],codes=new Set(arr.flatMap(x=>[...x.keys()]));
    for(const code of codes){
      const full=arr.map(x=>x.get(code)),priorSq=new Set();let seg=[];
      for(let i=0;i<dates.length;i++){
        const bar=full[i]; if(!bar?.verified){seg=[];continue;}
        if(!bar.sameBasis)seg=[];seg.push(bar);
        if(seg.length>=80&&squeeze(seg))priorSq.add(i);
        if(!signalDays.includes(dates[i]))continue;
        const q=quoteMaps.get(dates[i])?.get(code);
        if(!ordinary(q)||q.market!==exchange||!eq(q,bar)){metrics.missingSignalQuote++;continue;}
        if(seg.length<60){metrics.insufficient61++;continue;}
        metrics.eligibleStockDays++;if(seg.length<80)metrics.insufficient80++;
        const observed=[1,2,3,4,5].some(k=>priorSq.has(i-k)&&i-k>=i-seg.length+1);
        const rules=signalRules(seg,q,{squeezeObserved:observed});if(!rules)continue;
        const {f,b5,b8,b11,launch}=rules;
        const lev=f.closeConfirm?f.high:null;
        const idx=dates.slice(i-19,i+1).map(d=>indexBars.get(d));
        const regime=idx.length===20&&idx.every(x=>Number.isFinite(x?.close)&&x.close>0)&&idx.at(-1).close>mean(idx.map(x=>x.close));
        const run=(id,variant,open=false,mode='close')=>add(id,variant,seg,i,full,lev,open,mode);
        if(b5){
          run(5,'baseline');if(f.trend)run(5,'trend');if(f.closeConfirm)run(5,'close_confirm');if(f.strong)run(5,'candle_quality');
          if(f.closeConfirm&&f.strong)run(5,'breakout_quality');if(f.cool)run(5,'cool');run(5,'no_chase',true);if(!f.failedRecently)run(5,'prior_failure');
          const review=evaluateBreakoutReview({date:bar.date,quote:q,sessions:seg.map(x=>x.date),liquidity:{pass:true},report:{stock:code,market:exchange,closeDate:bar.date,completed:true,isComplete:true,volumeUnit:'shares',dailySeriesMeta:{onlyCompletedBars:true},priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC'},dailySeries:seg}});
          if(review.status==='CLEAR')run(5,'v958_clear');
          if(f.trend&&f.closeConfirm&&f.strong&&f.cool&&!f.failedRecently)run(5,'all_filters',true);
          if(regime)run(5,'market_regime');run(5,'atr_stop',false,'stop');run(5,'atr_trailing',false,'trailing');
        }
        if(b8){
          run(8,'baseline');if(f.closeConfirm)run(8,'close_confirm');if(f.strong)run(8,'candle_quality');run(8,'no_chase',true);
          if(f.closeConfirm&&f.strong)run(8,'all_filters',true);if(regime)run(8,'market_regime');run(8,'atr_stop',false,'stop');run(8,'atr_trailing',false,'trailing');
        }
        if(b11){run(11,'baseline');if(regime)run(11,'market_regime');run(11,'atr_stop',false,'stop');run(11,'atr_trailing',false,'trailing');}
        if(launch){run(11,'launch');if(regime)run(11,'launch_market_regime');run(11,'launch_atr_stop',false,'stop');run(11,'launch_atr_trailing',false,'trailing');}
      }
    }
  }
  const groups=[...book.values()].map(g=>({strategy:g.strategy,variant:g.variant,signalCount:g.signalCount,signalDates:g.dates.size,horizons:Object.fromEntries(horizons.map(h=>['t'+h,summarize(g.records[h].samples,g.records[h])]))}));
  const body={schema:'BREAKOUT_AB_RESEARCH_V1',asOf:ref.date,marketSha256:market.contentSha256,sourceHash:long.contentSha256,referenceSha256:ref.contentSha256,
   indexSha256:sha(await read('data/index/TAIEX.json')),quoteSnapshotHashes:quoteHashes,researchOnly:true,entryBasis:'NEXT_OPEN',cost:COST,
   start:signalDays[0],end:signalDays.at(-1),referenceStart:dates[0],missingSnapshots,coverage:metrics,groups,
   notes:['Research only; NOT a validated win rate or deployment recommendation. Fixed replay of past 30 completed official archive sessions; #5/#8 common warmup >=60, #11 >=80. Discontinuous price or missing data resets warmup; excluded future paths are not filled. No same-day trade claim.',
   'Returns, MAE, MFE and win rates are percent. Fixed five-session failure is reported only for actual closing breakouts with five verified future observations in the measurable sample of each horizon; non-breakout candidates are not in denominator. Denominators can differ by horizon. Same stock may signal on more than one day; independent count is smaller.',
   'Squeeze baseline retains current close×volume turnover proxy only where official turnover missing in prior 5 days; no proxy for #5. Baseline and launch are different signal populations, not a matched causal test.',
   'ATR exit modes model prior-close stops, open-gap fills and conservative unknown intraday sequence; no guarantee of execution, no broker slippage or min fee. No retrospective order. Incomplete horizons excluded; do not compare non-identical cohorts as causal evidence.']};
  return {...body,contentSha256:sha(JSON.stringify(body))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const r=await buildBreakoutBacktest();const s=JSON.stringify(r,null,2)+'\n';
 const out=process.argv.indexOf('--out');if(out>=0){if(!process.argv[out+1])throw Error('--out requires a filename');await writeFile(resolve(process.argv[out+1]),s);}else console.log(s);
}
