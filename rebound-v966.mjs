// Daily close research only. No entry eligibility, score, stop or rank changes.
const positive=n=>Number.isFinite(n)&&n>0;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const dateOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const pending=(date=null)=>({state:'PENDING',date,label:'⚪ 資料待核對',summary:'缺少61個連續可比交易日，或資料日期／除權息尚未確認，先不判斷。',details:[]});
const fmt=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
const barOk=b=>dateOk(b?.date)&&['open','high','low','close'].every(k=>positive(b[k]))&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
const aligned=(bars,dates,date,close)=>Array.isArray(bars)&&bars.length===61&&Array.isArray(dates)&&dates.length>=61&&
 dates.slice(-61).every((d,i)=>dateOk(d)&&(!i||d>dates[dates.length-62+i])&&d===bars[i]?.date)&&
 bars.every(barOk)&&bars.at(-1).date===date&&bars.at(-1).close===close;
const mean=(bars,n,end)=>bars.slice(end-n,end).reduce((s,b)=>s+b.close,0)/n;
const means=(bars,end)=>Object.fromEntries([5,10,20,60].map(n=>[n,mean(bars,n,end)]));
const spread=m=>(Math.max(m[5],m[10],m[20])-Math.min(m[5],m[10],m[20]))/m[20];
export function dailyRebound(bars,{market=false,volumeVerified=false}={}){
 if(!Array.isArray(bars)||bars.length<61)return pending();
 const b=bars.slice(-61),last=b.at(-1),prev=b.at(-2);
 if(!b.every((x,i)=>barOk(x)&&(!i||x.date>b[i-1].date)))return pending();
 const a=means(b,b.length),p=means(b,b.length-1);
 const weak20=last.close<a[20]&&a[20]<p[20],weak60=last.close<a[60]&&a[60]<p[60],weak=weak20||weak60;
 const up=last.close>prev.close,expands=a[5]>a[10]&&a[10]>a[20]&&[5,10,20].every(n=>a[n]>p[n])&&spread(a)>spread(p);
 const strong=up&&!weak&&last.close>a[5]&&expands;
 const compression=!weak&&!strong&&spread(a)<=.02;
 const state=weak?'WEAK':strong?'STRONG':'WAIT';
 const label=weak?(up?'🟢 弱勢反彈':'🟢 走勢偏弱'):strong?'🔴 強勢向上':up?'🟡 反彈待確認':'🟡 整理待確認';
 const which=[weak20?'月線（20日）':null,weak60?'季線（60日）':null].filter(Boolean).join('、');
 const summary=weak?'仍在下彎的'+which+'下方，'+(up?'今天漲不代表已翻多。':'目前未確認轉強。'):
  strong?'今天收盤上漲，5、10、20日均價一起上升且差距擴大，短線走勢偏強；不代表反轉或明天必漲。':
  (compression?'短期均價靠得很近，尚未出現一致向上。':'短期均價還沒有一起向上拉開，尚未確認續漲。');
 const priorHigh=Math.max(...b.slice(-6,-1).map(x=>x.high)),unit=market?' 點':' 元';
 const next=last.close>priorHigh?'收盤已超過前5日高點 '+fmt(priorHigh)+unit+'，接下來看能否守住。':
  '接下來看收盤能否站上前5日高點 '+fmt(priorHigh)+unit+'，盤中碰到不算。';
 const v=b.slice(-6).every(x=>positive(x.volume))&&volumeVerified&&!market?last.volume/(b.slice(-6,-1).reduce((s,x)=>s+x.volume,0)/5):null;
 const extra=strong&&last.close>a[60]&&last.close>priorHigh&&v!==null&&v>=1.2;
 const details=[next,market?'大盤只看指數價格與均線，不把個股成交量門檻套用在指數。':v===null?'成交量尚未核對，不判定量價確認。':
  '成交量是前5日平均的 '+v.toFixed(2)+' 倍。'+(extra?'另符合本研究的站上季線、收盤突破及量能確認；仍非進場訊號。':'仍須依原量價條件及風控。'),
  '均價：'+[5,10,20,60].map(n=>n+'日 '+fmt(a[n])+unit+'（'+(a[n]>p[n]?'向上':a[n]<p[n]?'向下':'持平')+'）').join('｜')];
 return {state,date:last.date,close:last.close,label,summary,details,priorHigh,compression,extra};
}
export const createStockRebound=verifiedLongHistoryRecord=>function stockRebound({raw,proof,release,longHistory,snapshotHash,view}={}){
 try{
  const date=raw?.closeDate,code=raw?.stock,record=verifiedLongHistoryRecord(longHistory,{raw,proof,snapshotHash});
  const item=release?.records?.[code],bars=raw?.canonicalBars?.slice(-61);
  if(view?.state!=='RESEARCH_ONLY'||!item||item.state!=='ALIGNED'||item.sha256!==proof?.sha256||
    release.date!==date||release.snapshotHash!==snapshotHash||release.historyManifestHash!==longHistory?.historyManifestHash||
    !record||record.verifiedSessions<61||record.reportOverlap<61||!Number.isInteger(record.reportOverlap)||
    raw.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC'||raw.priceAdjustment?.verified!==true||
    !['COMMON','COMMON_STOCK','ORDINARY'].includes(raw.securityType)||raw.dailySeriesMeta?.onlyCompletedBars!==true||
    raw.dailySeriesMeta?.lastDate!==date||raw.tradingCalendar?.verified!==true||
    !aligned(bars,raw.tradingCalendar.dates,date,raw.close)||!bars.slice(-26).every((b,i)=>b.date===release.dates?.[i])||
    raw.corporateActions?.some(x=>!dateOk(x?.date)||x.date>=bars[0].date&&x.date<=date)||
    Math.abs(means(bars,61)[60]-record.ma60)>.0001)return pending(date);
  return dailyRebound(bars,{volumeVerified:item.sameVolume===true&&raw.volumeUnit==='shares'});
 }catch{return pending(raw?.closeDate);}
};
export function indexRebound(index,date){
 try{
  const bars=index?.dailySeries?.slice(-61);
  if(index?.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.instrumentType!=='TAIEX'||
    index.completed!==true||index.closeDate!==date||index.dailySeriesMeta?.onlyCompletedBars!==true||
    index.dailySeriesMeta?.lastDate!==date||index.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||
    index.priceAdjustment?.verified!==true||!hex(index.sourceReceipt?.sha256)||index.sourceReceipt.expectedCompletedDate!==date||
    index.tradingCalendar?.verified!==true||!aligned(bars,index.tradingCalendar.dates.filter(d=>d<=date),date,index.close))
   return pending(date);
  return dailyRebound(bars,{market:true});
 }catch{return pending(date);}
}
export function reboundLine(r){return r?.label&&r?.summary?r.label+'：'+r.summary:'⚪ 資料待核對：暫不判斷。';}
