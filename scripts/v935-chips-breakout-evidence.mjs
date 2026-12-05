import {createHash} from 'node:crypto';
import Research from '../research-common-v1.js';
import Contract from '../worker-data-contract-v1.js';
import {stockLifeModel} from '../telegram-bot/stock-lifeline-v934.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const dateFormat=/^\d{4}-\d{2}-\d{2}$/;
const ohlcv=['open','high','low','close','volume'];

// Both inputs must be the already sealed, separately dated exchange-derived archives.
// In particular, slicing today's report would let the source incorporate later revisions.
function verifyDaily({raw,manifest,code,market,date,snapshotSha}){
 if(!Buffer.isBuffer(raw)||!dateFormat.test(date)||!/^\d{4}$/.test(code)||
    !['TWSE','TPEX'].includes(market)||!(/^[a-f0-9]{64}$/.test(snapshotSha))||
    manifest?.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||manifest.verified!==true||
    manifest.date!==date||manifest.snapshotContentSha256!==snapshotSha||
    manifest.researchSessions?.at(-1)!==date)return null;
 const entry=manifest.stocks?.[code],sha256=digest(raw);
 if(entry?.ready!==true||entry.market!==market||entry.code!==code||entry.path!==date+'/'+code+'.json'||
    entry.sha256!==sha256)return null;
 const r=JSON.parse(raw);
 const archive=r.officialArchiveEvidence;
 if(r.market!==market||r.stock!==code||r.closeDate!==date||r.marketDate!==date||
    r.completed!==true||r.isComplete!==true||r.volumeUnit!=='shares'||r.securityType!=='COMMON'||
    r.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC'||r.priceAdjustment.verified!==true||
    archive?.schema!=='OFFICIAL_RESEARCH_ARCHIVE_V1'||archive.stock!==code||archive.market!==market||archive.date!==date||
    r.canonicalBars?.length!==entry.bars||r.canonicalBars.at(-1)?.close!==r.close||
    JSON.stringify(r.canonicalBars)!==JSON.stringify(r.dailySeries))return null;
 const checked=Research.validate(Research.normalizeInput(r));
 if(!Contract.verify(r).ok||!checked.ok||!checked.calendarVerified||checked.bars?.length<63||checked.bars.at(-1)?.date!==date)return null;
 return {r,bars:checked.bars,sha256};
}
export function verifyChipsBreakoutPair({code,market,tradeDate,priorDate,calendarDates,today,prior}={}){
 try{
  if(!Array.isArray(calendarDates)||calendarDates.at(-1)!==tradeDate||calendarDates.at(-2)!==priorDate||
     !calendarDates.every((d,i)=>dateFormat.test(d)&&(!i||calendarDates[i-1]<d)))return null;
  const a=verifyDaily({...today,code,market,date:tradeDate}),b=verifyDaily({...prior,code,market,date:priorDate});
  if(!a||!b)return null;
  const window=b.bars.slice(-62),rest=a.bars.slice(-63,-1);
  if(rest.length!==window.length||rest.some((bar,i)=>bar.date!==window[i].date||ohlcv.some(k=>bar[k]!==window[i][k])))return null;
  // A prior-date confirmed life line, rather than a reference recomputed from today's bars.
  const life=stockLifeModel(b.r);
  const line=life?.currentRole==='SUPPORT'&&life.referenceOnly===false&&Number.isFinite(life.line)&&
    life.event?.k3Date<=priorDate?{price:life.line,k3Date:life.event.k3Date}:null;
  return {tradeDate,priorDate,todayReport:a.r,priorReport:b.r,todaySha:a.sha256,priorSha:b.sha256,priorLife:line};
 }catch{return null;}
}
