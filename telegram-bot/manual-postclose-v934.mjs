const day=/^\d{4}-\d{2}-\d{2}$/;
const receipt=/^[a-f0-9]{64}$/;
const fixed=n=>n.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});

export function verifiedManualFacts934(raw,index,date,now){
 const ts=Date.parse(raw?.publishedAt),b=raw?.breadth;
 if(!day.test(date)||index?.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.completed!==true||index.closeDate!==date||
    raw?.schema!=='TELEGRAM_TWSE_MARKET_FACTS_V1'||raw.date!==date||raw.scope!=='TWSE_STOCKS'||raw.close!==index.close||
    raw.indexReceiptSha256!==index.sourceReceipt?.sha256||![raw.indexReceiptSha256,raw.fmtqikSha256,raw.miIndexSha256].every(x=>receipt.test(x||''))||
    !Number.isFinite(ts)||ts<Date.parse(date+'T15:00:00+08:00')||ts>Number(now)||!Number.isSafeInteger(raw.turnover)||raw.turnover<=0||
    ![b?.up,b?.down,b?.flat].every(n=>Number.isSafeInteger(n)&&n>=0)||b.up+b.down+b.flat<800)return null;
 return {turnover:raw.turnover,up:b.up,down:b.down,flat:b.flat};
}

export function manualVolumeLine934(index,date){
 if(index?.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.completed!==true||index.closeDate!==date||
    index.volumeUnit!=='shares'||index.dailySeriesMeta?.onlyCompletedBars!==true||index.dailySeriesMeta?.volumeSource!=='TWSE Official FMTQIK'||
    index.dailySeriesMeta?.volumeFetchError)return null;
 const bars=index.dailySeries?.slice(-6);
 if(bars?.length!==6||bars.at(-1).date!==date||!bars.every((b,i)=>day.test(b.date)&&(!i||b.date>bars[i-1].date)&&Number.isSafeInteger(b.volume)&&b.volume>0))return null;
 const latest=bars.at(-1).volume,average=bars.slice(0,-1).reduce((a,b)=>a+b.volume,0)/5;
 return '集中市場成交股數：'+fixed(latest/1e8)+' 億股｜前 5 日均量 '+fixed(latest/average)+' 倍';
}

// Used only on a manual market reply after the caller validates its index date.
// Never changes a direct verified line, named links, life-line or trident text.
export function augmentManualMarket934(text,{index,date,now,archive}={}){
 if(typeof text!=='string'||!day.test(date)||index?.closeDate!==date||!text.includes(date+' 盤後'))return text;
 const lines=text.split('\n'), facts=verifiedManualFacts934(archive,index,date,now);
 const volume=manualVolumeLine934(index,date);
 const add=[];
 if(volume&&!lines.some(line=>line.startsWith('集中市場成交股數：')))add.push(volume);
 const appendOrReplace=(prefix,line)=>{
  const old=lines.findIndex(x=>x.startsWith(prefix));
  if(old<0)add.push(line);
  else if(/尚未核驗/.test(lines[old])&&!/尚未核驗/.test(line))lines[old]=line;
 };
 appendOrReplace('上市成交金額：',facts?'上市成交金額：'+fixed(facts.turnover/1e8)+' 億元（證交所封存）':'上市成交金額：同日資料尚未核驗。');
 appendOrReplace('上市廣度：',facts?'上市廣度：'+facts.up+' 漲／'+facts.down+' 跌／'+facts.flat+' 平（僅上市股票）':'上市廣度：當日完整資料尚未核驗。');
 const link=lines.findIndex(x=>/^https:\/\/\S*market-outlook\.html$/.test(x)||/<a\b[^>]*market-outlook\.html/.test(x));
 lines.splice(link<0?lines.length:link,0,...add);
 return lines.join('\n');
}
export function rankStatus934(date,ranks){
 const count=ranks.filter(x=>x.ready===true&&x.complete===true).length;
 const partial=ranks.filter(x=>x.ready===true&&x.complete===false).length;
 const status='盤後日期：'+date+'\n六套同日榜單：'+count+'/6 套完整核驗'+(partial?'｜'+partial+' 套部分核驗':'');
 const lines=ranks.map(x=>x.strategy+'｜'+x.name+'：'+(!x.ready?'尚未核驗，不使用舊榜單':!x.complete?
  '部分核驗'+(Number.isSafeInteger(x.unavailable)&&x.unavailable>0?'（'+x.unavailable+' 檔待核對）':'')+'，非完整榜單':
  x.formal===0?'完整核驗｜當日零檔':'完整核驗'+(Number.isSafeInteger(x.formal)?'｜'+x.formal+' 檔候選':'')));
 return {status,lines};
}

export function archiveVersion934(display,tested){
 return display==='V9.34'&&tested==='V9.33'?'V9.33':display;
}

export function riskText934(snapshot,expectedDate,displayRows){
 const missing='🌡️ 台股多空情緒與波動率風險監控｜最近完成交易日資料尚未核驗。';
 if(!day.test(expectedDate)||snapshot?.date!==expectedDate||!Number.isFinite(snapshot.close)||snapshot.close<=0)return missing;
 const title='🌡️ 台股多空情緒與波動率風險監控｜'+expectedDate+' 盤後';
 const disclaimer='波動率是歷史風險指標，不是方向預測、勝率或個人下單指令。';
 if(typeof displayRows==='function'){
  const rows=displayRows(snapshot);
  if(Array.isArray(rows)&&rows.length&&rows.every(r=>Array.isArray(r)&&r.length===2&&r.every(s=>typeof s==='string'&&s.trim())))
    return [title,...rows.map(([label,value])=>label+'：'+value),disclaimer].join('\n');
 }
 const {breadth:b,turnover:t,institutional:i,risk}=snapshot;
 const validScope=x=>typeof x==='string'&&x.trim().length>0;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const finite=n=>Number.isFinite(n)&&n>=0;
 const fmt=n=>finite(n)?fixed(n):'未核驗';
 const signed=n=>Number.isFinite(n)?(n>=0?'+':'')+fixed(n/1e8)+' 億元':'未核驗';
 const scopeText={
  TWSE:'上市',TPEX:'上櫃',TWSE_TPEX:'上市＋上櫃',TWSE_STOCKS:'僅上市股票',
  TWSE_TPEX_STOCKS:'上市＋上櫃股票',ALL_STOCKS:'全市場股票'
 };
 const scope=s=>scopeText[s]||s;
 const lines=[title,
  '加權指數 '+fixed(snapshot.close)+' 點｜MA20 '+fmt(snapshot.ma20)+'｜MA60 '+fmt(snapshot.ma60),
  'HV20（20 日年化歷史波動率）：'+(finite(snapshot.hv20Pct)?fixed(snapshot.hv20Pct)+'%':'尚未核驗')];
 if(b&&validScope(b.scope)&&[b.up,b.down].every(count)){
  let summary='漲跌廣度（'+scope(b.scope)+'）：'+b.up+' 漲／'+b.down+' 跌'+(count(b.flat)?'／'+b.flat+' 平':'');
  if(count(b.denominator)&&b.denominator>0&&finite(b.percent)&&b.percent<=100)summary+='｜上漲占 '+fmt(b.percent)+'%（母體 '+b.denominator+'）';
  if([b.limitUp,b.limitDown].every(count))summary+='｜漲停 '+b.limitUp+'／跌停 '+b.limitDown;
  else if([b.nearLimitUp,b.nearLimitDown].every(count))lines.push('接近漲跌停：上 '+b.nearLimitUp+'／下 '+b.nearLimitDown+'（漲跌幅達 ±9.5%，非官方鎖停）');
  lines.push(summary);
 }else lines.push('漲跌廣度：同日資料尚未核驗。');
 lines.push(t&&validScope(t.scope)&&finite(t.amount)?'成交金額（'+scope(t.scope)+'）：'+fixed(t.amount/1e8)+' 億元':'成交金額：同日資料尚未核驗。');
 if(i&&validScope(i.scope)&&Number.isFinite(i.total)){
  lines.push('三大法人（'+scope(i.scope)+'）：合計 '+signed(i.total));
  if([i.foreign,i.trust,i.dealer].every(Number.isFinite))lines.push('外資 '+signed(i.foreign)+'｜投信 '+signed(i.trust)+'｜自營商 '+signed(i.dealer));
 }else lines.push('三大法人：同日資料尚未核驗。');
 if(typeof risk?.label==='string'&&risk.label.trim())lines.push('風險觀察：'+risk.label.trim());
 lines.push(disclaimer);
 return lines.join('\n');
}
