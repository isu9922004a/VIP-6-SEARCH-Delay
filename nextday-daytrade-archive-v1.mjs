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
