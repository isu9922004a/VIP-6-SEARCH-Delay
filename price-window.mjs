// Scope is 26 completed sessions only. Never mark the entire unadjusted archive as adjusted.
import {breakoutWatch} from './breakout-watch-v949.mjs';
import {verifiedEducationBars,supportDefense,trueGap,highOpenFade} from './stock-education-v961.mjs';
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const price=n=>n.toFixed(2)+' 元';
const digest=async str=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const path='data/price-check/latest.json';
export async function verifiedPriceRelease(readText,{date,snapshotHash,historyManifestHash}={}){
  try{
    const {contentSha256,...p}=JSON.parse(await readText(path));
    const days=p.dates;
    if(p.schema!=='PRICE_WINDOW_V1'||p.date!==date||!hex(p.snapshotHash)||!hex(p.historyManifestHash)||
        (snapshotHash!==undefined&&snapshotHash!==p.snapshotHash)||
        (historyManifestHash!==undefined&&historyManifestHash!==p.historyManifestHash)||
        !Array.isArray(days)||days.length!==26||days.at(-1)!==date||
        !days.every((d,i)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&(!i||days[i-1]<d))||
        !Array.isArray(p.dailyHashes)||p.dailyHashes.length!==26||!p.dailyHashes.every(hex)||
        p.dailyHashes.at(-1)!==p.snapshotHash||!p.records||!hex(contentSha256)||
        await digest(JSON.stringify(p))!==contentSha256)return null;
    for(const board of ['TWSE','TPEX']){
      const receipts=p.sources?.[board];
      if(!Array.isArray(receipts)||!receipts.length||!receipts.every(r=>r.market===board&&
         r.schema==='V935_EXCHANGE_EX_RIGHTS_RESULTS_1'&&hex(r.sha256)&&Array.isArray(r.rows)&&r.count===r.rows.length&&
         r.rows.every(([d,c])=>days.includes(d)&&d>=r.start&&d<=r.end&&/^[A-Z0-9]{4,8}$/.test(c)))||
         days.some(d=>receipts.filter(r=>r.start<=d&&d<=r.end).length!==1))return null;
    }
    return p;
  }catch{return null;}
}

const reasons={
  HISTORY:'連續交易日資料不足',EX_RIGHTS:'期間有除權息，未還原價格不能直接比較',
  REFERENCE:'交易參考價資料不足',RESET:'官方交易參考價與前收不一致',
  QUOTE:'逐日行情尚未對齊',EX_PENDING:'除權息紀錄待核對'
};
export function pendingConclusion(reason){
  return {state:'DATA_INSUFFICIENT',lines:[(reasons[reason]||'歷史價格待核對')+'，暫不判斷支撐、缺口與回吐。']};
}
export function stockConclusion(raw,proof,release){
  const b=verifiedEducationBars(raw),code=raw?.stock,item=release?.records?.[code];
  if(!b||!item||!hex(proof?.sha256)||proof.sha256!==item.sha256||proof.date!==raw.closeDate||
    proof.code!==code||proof.market!==raw.market||item.market!==raw.market||release.date!==raw.closeDate||
    !b.every((bar,i)=>bar.date===release.dates?.[i]))return pendingConclusion();
  if(item.state!=='ALIGNED')return pendingConclusion(item.state);
  if(release.sources[raw.market].some(r=>r.rows.some(([,c])=>c===code))||
     raw.corporateActions?.some(e=>!e?.date||e.date>=b[0].date&&e.date<=raw.closeDate))return pendingConclusion('EX_RIGHTS');
  const lines=[],last=b.at(-1),close=last.close,level=Math.max(...b.slice(-6,-1).map(x=>x.high));
  const previous=breakoutWatch(b);
  if(previous?.failed)lines.push('前次突破防守 '+price(previous.line)+'在 '+previous.failed.slice(5).replace('-','/')+
    ' 失守。'+(close>previous.line?'雖已站回，原突破仍算失敗。':'目前仍未重新站上。'));
  lines.push('前 5 日高點 '+price(level)+'，收盤 '+price(close)+'。'+
    (close>level?'收盤已突破。':last.high>=level?'盤中碰到前高，收盤沒站上。':'收盤還沒站上前高。'));
  lines.push('隔日觀察｜'+(close>level?'開盤若跌破前高，等收盤站回。':'等收盤站上前高，不因盤中碰到就追價。')+
    '開高達 3% 先等拉回。');
  const support=item.sameVolume===true?supportDefense(b):{state:'DATA_INSUFFICIENT'};
  const gap=trueGap(b),fade=highOpenFade(b);
  // Keep the existing 20-day / 1.5% test and three-session spacing. Display
  // actual traded lows separately from a confirmed recovery, never a target.
  const prior=b.slice(-21,-1),low=Math.min(...prior.map(z=>z.low));
  const tests=prior.map((z,i)=>({...z,i})).filter(z=>z.low<=low*1.015&&z.close>=low);
  const observed=tests.length>=2&&tests.at(-1).i-tests[0].i>=3&&last.close>=low?
    {zoneLow:low,zoneHigh:Math.max(...tests.map(z=>z.low))}:null;
  const range=o=>o.zoneLow.toFixed(2)+'～'+price(o.zoneHigh);
  const day=o=>o.date.slice(5).replace('-','/');
  lines.push('支撐防守｜'+(support.state==='DATA_INSUFFICIENT'?'近 11 日成交股數未對齊，暫不列價。':
    support.state==='NO_PATTERN'?(observed?'前 20 日低點多次落在 '+range(observed)+'，尚未確認守穩。':'近 6 日沒有符合條件的跌破收回。'):
    day(support)+' 收回 '+range(support)+'，'+({WAIT_RETEST:'等隔日回測。',RETEST_HELD:'隔日回測守住。',NOT_CONFIRMED:'隔日未確認守穩。',INVALIDATED:'後續再度失守。'})[support.state]));
  lines.push('近 10 日缺口｜'+(gap.state==='NO_PATTERN'?'沒有。':day(gap)+(gap.direction==='UP'?' 向上 ':' 向下 ')+range(gap)+'，'+
    ({OPEN:'尚未回補。',TOUCH:'碰到邊緣。',PARTIAL_FILL:'部分回補。',FULL_FILL:'完全回補。',INVALIDATED:'已回補且收盤穿越另一端。'})[gap.state]));
  lines.push('高開回吐｜'+(fade.state==='NO_PATTERN'?'今天沒有符合條件的回吐。':
    '開盤 '+price(fade.open)+'，收盤 '+price(fade.close)+'，已回到昨收 '+price(fade.previousClose)+' 或以下。'));
  return {state:'RESEARCH_ONLY',date:raw.closeDate,lines,support,gap,fade,canSimulate:!!(item.sameVolume&&item.entryGuard)};
}

export async function readConclusion(raw,proof,readText,snapshotHash){
  if(!hex(proof?.sha256)||!raw?.stock)return pendingConclusion();
  const release=await verifiedPriceRelease(readText,{date:raw.closeDate,snapshotHash});
  return stockConclusion(raw,proof,release);
}
