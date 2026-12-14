import {industryLabel} from './industry-label.mjs';
// Manual lookups only. Never turn a partial history into an eligible research report.
import {stockBreakout} from '../stock-breakout-v951.mjs';
import {quoteLine,indicatorLine,stockCards,researchNotice,stockPrice,stockMean,missingStockWave,stockEntryLines} from './stock-postclose.mjs';
import {dailyVolume,volumeFromHistory} from '../daily-volume-v949.mjs';

const fields=['open','high','low','close'];
const signed=n=>(n>0?'+':'')+stockPrice(n);

function verifiedBars(raw,entry,sessions,date){
 const bars=raw.dailySeries,canonical=raw.canonicalBars,proof=raw.officialArchiveEvidence;
 if(entry.ready!==false||!Number.isInteger(entry.bars)||entry.bars<1||entry.bars>=63||
    entry.zero!==0||entry.missing!==0||raw.stock!==entry.code||raw.market!==entry.market||
    raw.name!==entry.name||raw.marketDate!==date||raw.closeDate!==date||raw.completed!==true||
    raw.isComplete!==true||raw.dailySeriesMeta?.onlyCompletedBars!==true||
    raw.priceAdjustment?.verified!==true||raw.priceAdjustment.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
    proof?.schema!=='OFFICIAL_RESEARCH_ARCHIVE_V1'||proof.stock!==entry.code||proof.date!==date||
    proof.market!==entry.market||!Array.isArray(proof.sourceDays)||proof.sourceDays.length!==entry.bars||
    !Array.isArray(sessions)||sessions.at(-1)!==date||!Array.isArray(bars)||!Array.isArray(canonical)||
    bars.length!==entry.bars||canonical.length!==entry.bars)return null;
 const expected=sessions.slice(-bars.length);
 for(const [i,b] of bars.entries()){
  if(!b||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||b.date!==expected[i]||
     (i>0&&b.date<=bars[i-1].date)||proof.sourceDays[i]?.date!==b.date||
     !Number.isSafeInteger(b.volume)||b.volume<=0||
     fields.some(k=>!Number.isFinite(b[k])||b[k]<=0)||
     b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||
     ['date','volume',...fields].some(k=>b[k]!==canonical[i]?.[k]))return null;
 }
 return bars;
}

export async function partialStockReply({raw,entry,manifest,market,date,sha256,name,site,loadChips,loadFundamental}){
 const bars=verifiedBars(raw,entry,manifest.researchSessions,date);
 if(!bars||!market||manifest.verified!==true||manifest.date!==date)return null;
 // The published digest covers the market snapshot, excluding publication metadata.
 const {generatedAt,contentSha256,note,exclusionStatus,...core}=market;
 if(core.tradeDateIso!==date||core.tradeDate!==date.replaceAll('-','')||core.marketCoverageReady!==true||
    !Array.isArray(core.rows)||!/^[0-9a-f]{64}$/.test(contentSha256)||contentSha256!==manifest.snapshotContentSha256||
    await sha256(new TextEncoder().encode(JSON.stringify(core)))!==contentSha256)return null;
 const matches=core.rows.filter(q=>q?.code===entry.code),q=matches[0];
 if(matches.length!==1||q.name!==entry.name||q.market!==entry.market||
    fields.some(k=>q[k]!==bars.at(-1)[k]))return null;
 const shares=volumeFromHistory(raw,date,q);
 if(shares===null)return null;

 const n=bars.length;
 const change=Number.isFinite(q.change)&&Number.isFinite(q.pct)?
  signed(q.change)+'（'+q.pct.toFixed(2)+'%）':'待核驗';
 const header=['📌 '+entry.code+' '+name+industryLabel(q.industryName??q.industryCode)+'｜'+date+' 盤後',
  '• 收盤 '+stockPrice(q.close)+'；漲跌 '+change];
 const levels=['🧭 當日價位（由高到低）',
  ...[['最高',q.high],['最新收盤價',q.close],['開盤',q.open],['最低',q.low]]
   .sort((a,b)=>b[1]-a[1]||Number(b[0]==='最新收盤價')-Number(a[0]==='最新收盤價'))
   .map(([label,v])=>'▸ '+(label==='最新收盤價'?'📍 ':'')+label+'：'+stockPrice(v)),
  '',missingStockWave];
 const means=[],positions=[];
 for(const days of [5,10,20,60]){
  if(n<days)continue;
  const mean=bars.slice(-days).reduce((sum,b)=>sum+b.close,0)/days;
  const gap=(q.close/mean-1)*100;
  const position=Math.abs(gap)<0.005?'收盤接近均價':'收盤比均價'+(gap>0?'高 ':'低 ')+Math.abs(gap).toFixed(2)+'%';
  if(days===5||days===20)means.push(stockMean(days)+' '+stockPrice(mean));
  positions.push(stockMean(days)+' '+stockPrice(mean)+'，'+position+'。');
 }
 header.push('• '+(means.join('｜')||'均價資料尚不足 5 天'),
  '📋 基本行情｜已核驗連續 '+n+' 個交易日，完整分析需要 63 天。','突破狀態｜'+stockBreakout(null).title);
 header.push('',...stockEntryLines());
 const fundamental=await loadFundamental?.();
 if(fundamental?.length)header.push('',...fundamental);
 const daily=['📖 日線觀察','▸ 量和力道：','  單日總成交量 '+dailyVolume(shares,true)];
 if(n>=6){
  const avg=bars.slice(-6,-1).reduce((sum,b)=>sum+b.volume,0)/5;
  const ratio=shares/avg;
  daily.push('  今日成交量是前五天平均的 '+(ratio<0.005?'不到 0.01':ratio.toFixed(2))+' 倍。');
 }
 if(positions.length)daily.push('▸ 均線怎麼看：',...positions.map(p=>'  '+p));
 daily.push('','📊 盤後量價補充｜'+date,quoteLine(q));
 if(n>=6)daily.push(indicatorLine(bars));
 const risk=['⚠️ 風險提醒','▸ 為什麼沒有完整分析？',
  '  從 '+bars[0].date+' 起有連續成交紀錄，還需連續 '+(63-n)+' 個有效交易日才滿 63 天。',
  '  資料不足，暫不評分或分級，也不判斷生命線、三叉戟防線及假突破風險。',
  '','📋 下一個交易日觀察','▸ 🔎 短線觀察：待有效日線補齊後再判斷。','',researchNotice];
 return stockCards(header.join('\n'),levels.join('\n'),daily.join('\n'),risk.join('\n'),await loadChips?.(),
  '📝 僅供盤後參考，開盤後請自行確認。歷史均價未還原，除權息可能影響數值比較。\n🔗 '+site);
}
