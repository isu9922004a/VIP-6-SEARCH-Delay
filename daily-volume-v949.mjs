// Taiwan equities: 1 regular trading unit = 1,000 shares. Do not round odd lots away.
const number=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:3});
export function dailyVolume(shares,detail=false){
 if(!Number.isSafeInteger(shares)||shares<0)return '待核驗';
 return number.format(shares/1000)+' 張'+(detail?'（'+number.format(shares)+' 股）':'');
}
export function volumeFromHistory(h,date,quote){
 const last=h?.canonicalBars?.at(-1),paired=h?.dailySeries?.at(-1);
 const meta=h?.dailySeriesMeta;
 if(!last||!date||h.closeDate!==date||last.date!==date||h.completed!==true||
    meta?.onlyCompletedBars!==true||h.volumeUnit!=='shares'||(meta.volumeUnit&&meta.volumeUnit!=='shares')||
    !Number.isSafeInteger(last.volume)||last.volume<0||last.close!==h.close||
    (paired&&(paired.date!==date||paired.volume!==last.volume))||
    (quote&&(quote.code!==h.stock||quote.volumeUnit!=='shares'||quote.volume!==last.volume||
      quote.quoteDate!==date.replaceAll('-','')||quote.close!==last.close)))return null;
 return last.volume;
}
