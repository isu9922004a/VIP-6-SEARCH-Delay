// Normalize only an archive already verified by the existing official archive verifier.
// Eligibility remains a separate mandatory verified input; never infer it from quotes.
export async function normalizeNextDayArchive({archive,date,verifyArchive}){
 if(typeof verifyArchive!=='function'||await verifyArchive(archive,date)!==true)throw Error('官方封存未核驗');
 if(archive.tradeDateIso!==date||archive.marketCoverageReady!==true||!Array.isArray(archive.rows)||archive.counts?.totalRows!==archive.rows.length)throw Error('行情母體或日期不符');
 const compact=date.replaceAll('-',''), seen=new Set();
 return archive.rows.map(q=>{
  if(typeof q.code!=='string'||!q.code||seen.has(q.code)||q.quoteDate!==compact||!['TWSE','TPEX'].includes(q.market))throw Error('行情代號、市場或日期異常');
  seen.add(q.code);
  return {...q,quoteDate:date,volume:q.volumeUnit==='shares'?q.volume:undefined,tradeValue:q.tradeValueSource==='OFFICIAL_REPORTED'&&Number.isFinite(q.officialTradeValue)?q.officialTradeValue:undefined};
 });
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
