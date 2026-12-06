(function(root,factory){
 const core=typeof module==='object'&&module.exports?require('./lifeline-structure-v936.js'):root.ShitouLifelineStructure936;
 const api=factory(core);if(typeof module==='object'&&module.exports)module.exports=api;else root.ShitouLifelineStructureSource936=api;
})(globalThis,function(core){
'use strict';
const hash=/^[0-9a-f]{64}$/;
function pureHttps(s,hosts){
 try{const u=new URL(s);return u.protocol==='https:'&&hosts.includes(u.hostname)&&!u.username&&!u.password;}catch{return false;}
}
const sameTail=(dates,bars)=>Array.isArray(dates)&&dates.length>=bars.length&&bars.every((b,i)=>b.date===dates[dates.length-bars.length+i]);
function fromVerifiedRecord(record,{kind,lifeLine,study=null}={}){
 if(!core||record?.completed!==true||record.dailySeriesMeta?.onlyCompletedBars!==true||
    record.tradingCalendar?.verified!==true||!Array.isArray(record.tradingCalendar.dates)||
    !['stock','market'].includes(kind))return null;
 const market=kind==='market',asOf=record.closeDate;
 const bars=market?record.dailySeries:(record.canonicalBars??record.dailySeries);
 const basis=market?'OFFICIAL_INDEX_LEVEL':'UNADJUSTED_OFFICIAL_OHLC';
 if(record.priceAdjustment?.verified!==true||record.priceAdjustment?.basis!==basis||
    !Array.isArray(bars)||bars.at(-1)?.date!==asOf||bars.at(-1)?.close!==record.close||
    (market&&(record.instrumentType!=='TAIEX'||record.market!=='TWSE_INDEX'))||
    (!market&&(!/^\d{4,6}$/.test(record.stock)||!['TWSE','TPEX'].includes(record.market))))return null;
 if(study){
   const binding=study.validatedBars,dates=Array.isArray(binding)?binding.slice(-30):[];
   if(!dates.length||dates.at(-1).date!==asOf||study.close!==record.close||
      dates.some((b,i)=>{
        const row=bars[bars.length-dates.length+i];
        return !row||['date','open','high','low','close','volume'].some(k=>row[k]!==b[k]);
      }))return null;
   lifeLine=study.event?.lifeLinePrice;
 }
 const dates=record.tradingCalendar.dates.filter(d=>d<=asOf);
 const tip=bars.slice(-core.RULES.volumeWindow);
 let verified=false,source;
 if(market){
   const receipt=record.sourceReceipt,checks=receipt?.shareChecks??receipt?.officialChecks;
   const months=new Set((Array.isArray(checks)?checks:[]).flatMap(x=>{
     const m=typeof x?.url==='string'&&x.url.match(/^https:\/\/www\.twse\.com\.tw\/exchangeReport\/FMTQIK\?response=json&date=(\d{6})01$/);
     return m&&hash.test(x.sha256??'')?[m[1]]:[];
   }));
   verified=!study?.sourceVolumeAudit?.uncertain&&record.volumeUnit==='shares'&&record.dailySeriesMeta.volumeSource==='TWSE Official FMTQIK'&&
      record.dailySeriesMeta.volumeFetchError===null&&hash.test(receipt?.sha256??'')&&sameTail(dates,tip)&&
      tip.every(b=>months.has(b.date.slice(0,7).replace('-',''))&&Object.hasOwn(receipt?.confirmedShares??{},b.date)&&receipt.confirmedShares[b.date]===b.volume);
   source='TWSE Official FMTQIK';
 }else{
   const receipt=record.officialArchiveEvidence,parts=receipt?.sourceDays?.slice(-tip.length),unit=record.dailySeriesMeta.volumeUnitSource;
   const hosts=record.market==='TWSE'?['www.twse.com.tw']:['www.tpex.org.tw'];
   verified=!study?.sourceVolumeAudit?.uncertain&&record.volumeUnit==='shares'&&record.dailySeriesMeta.volumeUnit==='shares'&&
     Array.isArray(unit)&&unit.length>0&&unit.every(u=>u.field==='volume'&&u.outputUnit==='shares')&&
     receipt?.stock===record.stock&&receipt.market===record.market&&receipt.date===asOf&&parts?.length===tip.length&&
     parts.every((p,i)=>p.date===tip[i].date&&hash.test(p.sourceSha256??'')&&pureHttps(p.source,hosts))&&sameTail(dates,tip);
   source=record.market+'｜交易所指定日官方成交股數';
 }
 return core.analyze({bars,asOf,completed:true,lifeLine,volume:{verified,source,unit:'shares',tradeDate:asOf}});
}
// Use the captured exchange rows only when every displayed candle is bound to
// the same completed session, price basis and share denomination.
function stockReportVolume(record,study,rows){
 const kind=record?.market,asOf=record?.closeDate,calendar=record?.tradingCalendar;
 const receipt=record?.officialArchiveEvidence,units=record?.dailySeriesMeta?.volumeUnitSource;
 const source=record?.canonicalBars??record?.dailySeries;
 const tip=Array.isArray(rows)?rows.slice(-30):[];
 if(!['TWSE','TPEX'].includes(kind)||record.completed!==true||record.isComplete===false||
    record.dailySeriesMeta?.onlyCompletedBars!==true||record.volumeUnit!=='shares'||record.dailySeriesMeta.volumeUnit!=='shares'||
    !Array.isArray(units)||!units.length||units.some(u=>u.field!=='volume'||u.outputUnit!=='shares')||
    record.priceAdjustment?.verified!==true||record.priceAdjustment.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
    study?.sourceVolumeAudit?.uncertain||record.sourceVolumeAudit?.uncertain||
    study?.dataAsOf!==asOf||String(study.code)!==String(record.stock)||!Array.isArray(source)||
    receipt?.stock!==record.stock||receipt?.market!==kind||receipt?.date!==asOf||
    calendar?.verified!==true||!Array.isArray(calendar.dates)||tip.length<6||tip.at(-1).date!==asOf||
    tip.at(-1).close!==record.close||!sameTail(calendar.dates.filter(d=>d<=asOf),tip))return null;
 const evidence=receipt.sourceDays?.slice(-tip.length),expected=source.slice(-tip.length);
 if(!evidence||evidence.length!==tip.length||!tip.every((b,i)=>{
  const raw=expected[i],p=evidence[i]; if(!p||!raw)return false;
  const compact=b.date.replaceAll('-','');
  const expectedUrl=kind==='TWSE'?'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date='+compact+'&type=ALLBUT0999':
    'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+compact+'&id=&response=json';
  // Preserve the TPEX archive's existing verified official path and explicit date.
  const sourceMatches=kind==='TWSE'?p.source===expectedUrl:pureHttps(p.source,['www.tpex.org.tw'])&&
    new URL(p.source).pathname==='/www/zh-tw/afterTrading/dailyQuotes'&&new URL(p.source).searchParams.get('type')==='EW'&&
    new URL(p.source).searchParams.get('response')==='json'&&new URL(p.source).searchParams.get('date')?.replace(/\D/g,'')===compact;
  return raw&&Number.isSafeInteger(b.volume)&&b.volume>=0&&p.date===b.date&&hash.test(p.sourceSha256??'')&&sourceMatches&&
    ['date','open','high','low','close','volume'].every(k=>raw[k]===b[k]);
 }))return null;
 const average5=tip.slice(-6,-1).reduce((sum,b)=>sum+b.volume,0)/5,last=tip.at(-1).volume;
 return average5>0?{verified:true,date:asOf,unit:'股',last,average5,ratio:last/average5,source:kind+'｜交易所官方日報'}:null;
}
function stockReportVolumeFromSnapshot(record,study,rows,archive,proof){
 if(record?.officialArchiveEvidence)return stockReportVolume(record,study,rows);
 const bound=record?.officialHistoryEvidence;
 if(!bound||!proof||!archive?.officialArchiveEvidence||
    record.completed!==true||record.isComplete===false||record.closeDate!==archive.closeDate||
    record.close!==archive.close||record.stock!==archive.stock||record.market!==archive.market||
    record.volumeUnit!=='shares'||record.dailySeriesMeta?.volumeUnit!=='shares'||record.sourceVolumeAudit?.uncertain||
    !hash.test(bound.sha256??'')||bound.sha256!==proof.sha256||
    bound.date!==proof.date||bound.date!==archive.closeDate||bound.code!==proof.code||bound.code!==archive.stock||
    bound.market!==proof.market||bound.market!==archive.market||
    bound.historyFingerprint!==proof.historyFingerprint||
    proof.historyFingerprint!==archive.officialArchiveEvidence.historyFingerprint)return null;
 return stockReportVolume(archive,study,rows);
}
return Object.freeze({fromVerifiedRecord,stockReportVolume,stockReportVolumeFromSnapshot});
});
