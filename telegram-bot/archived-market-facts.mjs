const shaHex=/^[a-f0-9]{64}$/;
export function parseArchivedTwseMarketFacts(data,index,date,now){
 const bits=data?.breadth,archiveTime=Date.parse(data?.publishedAt);
 if(data?.schema!=='TELEGRAM_TWSE_MARKET_FACTS_V1'||data.date!==date||data.scope!=='TWSE_STOCKS'||
    data.indexReceiptSha256!==index?.sourceReceipt?.sha256||!shaHex.test(data.indexReceiptSha256||'')||
    !shaHex.test(data.fmtqikSha256||'')||!shaHex.test(data.miIndexSha256||'')||
    data.close!==index.close||!Number.isFinite(archiveTime)||archiveTime<Date.parse(date+'T15:00:00+08:00')||archiveTime>+now||
    !Number.isSafeInteger(data.turnover)||data.turnover<=0||
    ![bits?.up,bits?.down,bits?.flat].every(n=>Number.isSafeInteger(n)&&n>=0)||bits.up+bits.down+bits.flat<=0)return null;
 return {turnover:data.turnover,breadth:{up:bits.up,down:bits.down,flat:bits.flat}};
}
