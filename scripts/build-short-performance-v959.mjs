// Historical post-close research only. No reconstructed missing sessions,
// future bars in signal-day filters, corporate-action-incompatible prices, or
// implied fills. Existing long-horizon performance stays a separate replay.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex');
const r2=x=>Math.round(x*100)/100;
const mean=xs=>xs.length?r2(xs.reduce((a,b)=>a+b,0)/xs.length):null;
const rate=(xs,p)=>xs.length?r2(xs.filter(p).length/xs.length*100):null;
const positive=x=>Number.isFinite(x)&&x>0;
export const COST=Object.freeze({feeEachSide:0.001425,sellTax:0.003,description:'試算買賣各0.1425%手續費、賣出0.3%證交稅；未納入滑價、最低費用或券商折扣。T+1亦採0.3%保守稅率。'});
export const SCHEMA='POSTCLOSE_PERF_RISK_V959';
export const HORIZONS=[1,3,5];
export function validateSnapshot(m,date){
 const {generatedAt,contentSha256,note,exclusionStatus,...core}=m??{};
 if(typeof date!=='string'||m?.tradeDateIso!==date||m?.tradeDate!==date.replaceAll('-','')||m.marketCoverageReady!==true||
    !Array.isArray(m.rows)||m.rows.length!==m.counts?.totalRows||sha(JSON.stringify(core))!==contentSha256)return null;
 const quotes=new Map();
 for(const q of m.rows){
   if(!/^\d{4}$/.test(q.code)||quotes.has(q.code)||!['TWSE','TPEX'].includes(q.market)||q.quoteDate!==m.tradeDate)return null;
   quotes.set(q.code,q);
 }
 return quotes;
}
function quoteValid(q,market){return q!=null&&['TWSE','TPEX'].includes(market)&&q.market===market&&['open','high','low','close'].every(k=>positive(q[k]))&&q.high>=Math.max(q.open,q.close)&&q.low<=Math.min(q.open,q.close)&&Number.isFinite(q.change)&&Number.isSafeInteger(q.volume)&&q.volume>0;}
function continuous(previous,today){return Math.abs(today.close-today.change-previous.close)<=.011;}
export function verifyRank(a,market,date,strategy){
 const q=validateSnapshot(market,date);
 if(!q||a?.schema!=='WEB_STRATEGY_RANK_ARCHIVE_V1'||a.date!==date||a.tradingDate!==date||
    a.strategy!==strategy||a.strategyId!==strategy||a.auditMode!=='production'||
    !['complete','partial'].includes(a.verificationStatus)||
    a.snapshotHash!==market.contentSha256||a.marketSnapshotFingerprint!==market.contentSha256||
    !/^[a-f0-9]{64}$/.test(a.historyManifestHash??'')||a.historyManifestFingerprint!==a.historyManifestHash||
    !Array.isArray(a.rows)||a.rows.length!==a.formal||
    !Array.isArray(a.top8)||a.top8.length!==Math.min(a.formal,8))return null;
 const seen=new Set();
 for(const row of a.rows){if(!q.has(row.code)||seen.has(row.code)||row.date!==date||row.close!==q.get(row.code).close)return null;seen.add(row.code);}
 if(a.top8.some((r,i)=>r.code!==a.rows[i].code||r.close!==a.rows[i].close))return null;
 return a.top8;
}
export function measure({prior,signal,future,market}){
 // Prior 5 excludes the signal date. All dates must be exact calendar sessions,
 // caller uses calendar position, not a stock's sparse row sequence.
 if(prior.length!==5||!future.length||!prior.concat(signal,future).every(q=>quoteValid(q,market)))return null;
 const all=[...prior,signal,...future];
 if(all.slice(1).some((q,i)=>!continuous(all[i],q)))return null;
 const high=Math.max(...prior.map(q=>q.high)),entry=future[0].open;
 const breakout=signal.close>high, rejected=signal.high>high&&signal.close<=high;
 const priorAverage=prior.reduce((s,b)=>s+b.volume,0)/5;
 if(signal.volume<1000000||priorAverage<1000000)return null; // V9.57 baseline
 const gap=(entry/signal.close-1)*100;
 const skip=gap>=3-1e-8||(breakout&&entry<high)||rejected;
 // Conservative one-price day exclusion: cannot establish entry/exit fills.
 if(future[0].high===future[0].low||future.at(-1).high===future.at(-1).low)return null;
 const exit=future.at(-1).close;
 return {net:(exit*(1-COST.feeEachSide-COST.sellTax)/(entry*(1+COST.feeEachSide))-1)*100,
   mae:(Math.min(...future.map(b=>b.low))/entry-1)*100,breakout,failed:breakout&&future.some(b=>b.close<high),skip,gap};
}
export function summarize(samples){
 const breakouts=samples.filter(x=>x.breakout),kept=samples.filter(x=>!x.skip);
 const stats=s=>({samples:s.length,netPositiveRate:rate(s,x=>x.net>0),avgNetPct:mean(s.map(x=>x.net)),avgMaePct:mean(s.map(x=>x.mae)),
   breakoutSamples:s.filter(x=>x.breakout).length,failedBreakoutRate:rate(s.filter(x=>x.breakout),x=>x.failed)});
 return {baseline:stats(samples),avoidRisk:stats(kept),skipped:samples.length-kept.length,breakoutSamples:breakouts.length};
}
export async function buildShortPerformance({root=process.cwd(),market,calendar,read=async p=>readFile(resolve(root,p),'utf8')}={}){
 const date=market?.tradeDateIso, dates=calendar?.dates;
 if(!validateSnapshot(market,date)||calendar?.verified!==true||calendar.sourceSnapshotDate!==date||
    calendar.sourceSnapshotHash!==market.contentSha256||!Array.isArray(dates)||dates.at(-1)!==date||
    dates.some((d,i)=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||(i&&d<=dates[i-1])))throw Error('PERF_CALENDAR_UNVERIFIED');
 const days=dates.slice(-35), results=[], receipts={};
 const load=async p=>{try{return JSON.parse(await read(p));}catch{return null;}};
 const raw=new Map(),quotes=new Map();
 for(const day of days){
   const m=day===date?market:await load('data/market/archive/'+day+'.json');
   const q=validateSnapshot(m,day);if(q){raw.set(day,m);quotes.set(day,q);receipts[day]=m.contentSha256;}
 }
 for(let strategy=1;strategy<=6;strategy++){
   const metrics=Object.fromEntries(HORIZONS.map(h=>[h,{samples:[],missing:0,immature:0}]));
   let archivedDays=0,partialDays=0,signals=0,missingRankDays=0;
   for(let i=Math.max(5,days.length-30);i<days.length;i++){
      const day=days[i],m=raw.get(day);
      const rank=await load('data/web-strategy-ranks/'+day+'/strategy-'+strategy+'.json');
      const rows=m&&verifyRank(rank,m,day,strategy);
      if(!rows){missingRankDays++;continue;}
      archivedDays++;if(rank.verificationStatus==='partial')partialDays++;
      for(const r of rows){
        const signal=quotes.get(day)?.get(r.code);signals++;
        const prior=days.slice(i-5,i).map(d=>quotes.get(d)?.get(r.code));
        for(const h of HORIZONS){
          const rec=metrics[h];
          if(i+h>=days.length){rec.immature++;continue;}
          const future=days.slice(i+1,i+h+1).map(d=>quotes.get(d)?.get(r.code));
          const v=measure({prior,signal,future,market:signal?.market});
          if(v)rec.samples.push(v);else rec.missing++;
        }
      }
   }
   results.push({strategy,archivedDays,partialDays,missingRankDays,signals,horizons:Object.fromEntries(HORIZONS.map(h=>['t'+h,{...summarize(metrics[h].samples),missing:metrics[h].missing,immature:metrics[h].immature}]))});
 }
 const payload={schema:SCHEMA,asOf:date,marketSha256:market.contentSha256,start:days.at(-30),end:date,
   quoteSnapshotHashes:receipts,entryBasis:'NEXT_OPEN',exitBasis:'HORIZON_CLOSE',cost:COST,
   results,scope:'歷史封存前8名（第1至6套），部分榜單另計。其餘策略沒有同口徑封存，不產生假樣本。',
   note:'假設成交，非實際績效。以訊號日前5日高點辨識收盤突破；隔日高開3%以上、低開跌破突破價或盤中越前高但收盤未站上，列入不追價對照。只採同市同代號連續官方快照，價格基準不連續或未成熟的樣本不計。'};
 return {...payload,contentSha256:sha(JSON.stringify(payload))};
}
