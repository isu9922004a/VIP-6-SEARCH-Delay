const priceFields = ['open', 'high', 'low', 'close'];
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

export function verifiedTurnoverSource(source, market, date) {
 const url = market === 'TPEX'
  ? 'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=' + date.replaceAll('-', '/') + '&type=EW&response=json'
  : 'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=' + date.replaceAll('-', '') + '&type=ALLBUT0999';
 return ['TWSE', 'TPEX'].includes(market) && source?.market === market && source.date === date &&
  source.url === url && /^[a-f0-9]{64}$/.test(source.sha256) && positiveInteger(source.count);
}

// Normalize a verified market archive. When the snapshot only has estimated
// turnover, use both quantity and value from the same verified daily report.
export async function normalizeNextDayArchive({archive,date,verifyArchive,liquidity}){
 if(typeof verifyArchive!=='function'||await verifyArchive(archive,date)!==true)throw Error('官方封存未核驗');
 if(archive.tradeDateIso!==date||archive.marketCoverageReady!==true||!Array.isArray(archive.rows)||archive.counts?.totalRows!==archive.rows.length)throw Error('行情母體或日期不符');
 const compact=date.replaceAll('-',''), seen=new Set();
 const sources = new Map();
 if(liquidity?.schema==='LIFELINE_OFFICIAL_TURNOVER_V97'&&liquidity.verified===true&&liquidity.date===date&&
    liquidity.snapshotContentSha256===archive.contentSha256&&Array.isArray(liquidity.sources)){
  for(const market of ['TWSE','TPEX']){
   const matches=liquidity.sources.filter(source=>source?.market===market);
   if(matches.length===1&&verifiedTurnoverSource(matches[0],market,date))sources.set(market,matches[0]);
  }
 }
 return archive.rows.map(q=>{
  if(typeof q.code!=='string'||!q.code||seen.has(q.code)||q.quoteDate!==compact||!['TWSE','TPEX'].includes(q.market))throw Error('行情代號、市場或日期異常');
  seen.add(q.code);
  const volume=q.volumeUnit==='shares'?q.volume:undefined;
  const tradeValue=q.tradeValueSource==='OFFICIAL_REPORTED'&&Number.isFinite(q.officialTradeValue)?q.officialTradeValue:undefined;
  if(!Number.isFinite(volume)||tradeValue===undefined){
   const turnoverSource=sources.get(q.market),fact=liquidity?.records?.[q.code];
   if(turnoverSource&&fact?.verified===true&&fact.code===q.code&&fact.market===q.market&&fact.date===date&&
      priceFields.every(key=>Number.isFinite(q[key])&&fact[key]===q[key])&&positiveInteger(fact.volume)&&positiveInteger(fact.tradeValue)){
    return {...q,quoteDate:date,volume:fact.volume,tradeValue:fact.tradeValue,turnoverSource};
   }
  }
  return {...q,quoteDate:date,volume,tradeValue};
 });
}

// A fresh exchange receipt may reconcile only volume in the in-memory final bar.
export function pendingNextDayVolumeRevision(h,q,date){
 const last=h?.bars?.at(-1);
 return h?.verified===true&&h.code===q.code&&h.date===date&&q.quoteDate===date&&last?.date===date&&
  positiveInteger(last.volume)&&positiveInteger(q.volume)&&last.volume!==q.volume&&positiveInteger(q.tradeValue)&&
  priceFields.every(k=>Number.isFinite(q[k])&&q[k]>0&&last[k]===q[k])&&
  (q.turnoverSource?verifiedTurnoverSource(q.turnoverSource,q.market,date):
   q.volumeUnit==='shares'&&q.tradeValueSource==='OFFICIAL_REPORTED'&&q.officialTradeValue===q.tradeValue);
}
export function confirmNextDayVolumeRevision({history,q,date,marketSha256,archivedReportSha256,fresh}){
 const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const fact=fresh?.records?.[q.code];
 if(!pendingNextDayVolumeRevision(history,q,date)||!validHash(marketSha256)||!validHash(archivedReportSha256)||
    !verifiedTurnoverSource(fresh?.source,q.market,date)||fact?.verified!==true||fact.code!==q.code||
    fact.date!==date||fact.market!==q.market||fact.volume!==q.volume||fact.tradeValue!==q.tradeValue||
    !priceFields.every(k=>fact[k]===q[k]))return null;
 const last=history.bars.at(-1);
 const evidence={code:q.code,market:q.market,date,archivedVolume:last.volume,
  confirmedVolume:q.volume,confirmedTradeValue:q.tradeValue,archivedReportSha256,
  ...(q.turnoverSource?{publishedTurnoverSha256:q.turnoverSource.sha256}:{publishedMarketSha256:marketSha256}),
  recheckedTurnoverSha256:fresh.source.sha256};
 return {history:{...history,bars:[...history.bars.slice(0,-1),{...last,volume:q.volume}]},evidence};
}

// The manifest must be tied to the independently verified market archive.
export function makeNextDayHistoryLoader({manifest,archive,date,readText,digest}){
 if(manifest?.verified!==true||manifest.date!==date||manifest.snapshotContentSha256!==archive.contentSha256||manifest.universe!==archive.rows.length||!Array.isArray(manifest.researchSessions)||manifest.researchSessions.at(-1)!==date)throw Error('歷史清單未對齊');
 const sessions=manifest.researchSessions.slice(-21);
 return async(q,signal)=>{
  const m=manifest.stocks?.[q.code];
  if(!m||m.code!==q.code||m.market!==q.market||m.path!==date+'/'+q.code+'.json'||!/^[a-f0-9]{64}$/.test(m.sha256))throw Error('歷史清單缺少有效來源');
  const raw=await readText('data/research/'+m.path,signal);
  if(await digest(raw)!==m.sha256)throw Error('歷史檔案雜湊不符');
  const h=JSON.parse(raw), bars=h.canonicalBars?.slice(-21);
  if(h.stock!==q.code||h.market!==q.market||h.closeDate!==date||h.completed!==true||
     h.volumeUnit!=='shares'||h.dailySeriesMeta?.onlyCompletedBars!==true||
     h.officialArchiveEvidence?.date!==date||h.officialArchiveEvidence?.stock!==q.code||
     sessions.length!==21||!Array.isArray(bars)||bars.length!==Math.min(m.bars,21)||
     !bars.length||bars.some((b,i)=>b.date!==sessions[21-bars.length+i]))throw Error('歷史日K未核驗');
  const identity={verified:true,code:q.code,date,bars};
  if(h.securityType==='DR')return {...identity,excludedReason:'存託憑證'};
  if(h.securityType!=='COMMON'||h.tickRuleVerified!==true)throw Error('普通股資格未核驗');
  return bars.length<21?{...identity,shortHistory:true}:identity;
 };
}
