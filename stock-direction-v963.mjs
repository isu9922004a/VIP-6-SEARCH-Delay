// V9.63 說明專用。既有策略、買點、停損、評分、排名與燈號不變。
// Daily completed-session evidence only. Data unavailable is not zero or a signal.
import {verifiedLongHistoryRecord} from './stock-long-history-v964.mjs';
import {verifiedEducationBars} from './stock-education-v961.mjs';
import {verifiedPriceWindow,trendSmoothness} from './postclose-context-v955.mjs';

const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const positive=x=>Number.isFinite(x)&&x>0;
const dateOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const fmt=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
const lots=n=>(n>0?'+':'')+n.toLocaleString('zh-TW',{maximumFractionDigits:3})+' 張';
const digest=async str=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const matchIdentity=(raw,proof)=>dateOk(raw?.closeDate)&&['TWSE','TPEX'].includes(raw.market)&&/^\d{4}$/.test(raw.stock)&&
 raw.completed===true&&raw.isComplete===true&&!raw.suspended&&proof?.date===raw.closeDate&&proof.code===raw.stock&&proof.market===raw.market&&hex(proof.sha256);
const datesOk=(dates,calendar,date,len)=>Array.isArray(dates)&&dates.length===len&&dates.at(-1)===date&&dates.every((d,i)=>dateOk(d)&&(!i||d>dates[i-1]))&&
 calendar?.verified===true&&Array.isArray(calendar.dates)&&calendar.dates.at(-1)>=date&&
 calendar.dates.indexOf(date)>=len-1&&dates.every((d,i)=>d===calendar.dates[calendar.dates.indexOf(date)-len+1+i]);
const rowsOk=(rows,dates)=>Array.isArray(rows)&&rows.length===dates.length&&rows.every((r,i)=>Array.isArray(r)&&r.length>=5&&r[0]===dates[i]&&
 r.slice(1,5).every(Number.isFinite)&&Math.abs(r[1]+r[2]+r[3]-r[4])<=0.00001);

// The same official V930 stock receipt as the institutional detail card.
// Hash the downloaded bytes/text, compare release ID, date, snapshot, calendar,
// identity and complete per-session amounts. No UI text parsing or older data.
export async function loadDirectionFlow(readText,{raw,proof,snapshotHash}={}){
 try{
  if(!matchIdentity(raw,proof)||!hex(snapshotHash)||typeof readText!=='function')return null;
  const date=raw.closeDate,m=JSON.parse(await readText('data/chips/manifest.json'));
  const f=m.files?.stocks,id=m.releaseId,dates=m.historyDates;
  if(m.schema!=='V930_CHIPS_MANIFEST_V1'||m.verified!==true||m.productionReady!==true||m.releaseApproved!==true||
     m.tradeDate!==date||m.sourceSnapshotHash!==snapshotHash||!/^[a-f0-9]{20}$/.test(id)||
     !datesOk(dates,raw.tradingCalendar,date,20)||f?.path!=='releases/'+id+'/stocks-latest.json'||!hex(f.sha256))return null;
  const text=await readText('data/chips/'+f.path);
  if(await digest(text)!==f.sha256)return null;
  const c=JSON.parse(text);
  if(c.schema!=='V930_CHIPS_STOCKS_V1'||c.productionReady!==true||
    c.scope!=='FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT'||c.tradeDate!==date||c.releaseId!==id||
    c.sourceSnapshotHash!==snapshotHash||c.dates?.length!==20||!c.dates.every((d,i)=>d===dates[i]))return null;
  const s=c.stocks?.[raw.stock];
  if(s?.market!==raw.market||s.n!==raw.name||!rowsOk(s.s,dates))return null;
  return {date,code:raw.stock,market:raw.market,snapshotHash,sourceSha256:f.sha256,dates,rows:s.s};
 }catch{return null;}
}

function priceBars(raw,proof,release,snapshotHash){
 if(!matchIdentity(raw,proof)||!hex(snapshotHash)||release?.schema!=='PRICE_WINDOW_V1'||release.date!==raw.closeDate||
    release.snapshotHash!==snapshotHash||!hex(release.historyManifestHash))return null;
 const bars=verifiedEducationBars(raw),item=release.records?.[raw.stock],sources=release.sources?.[raw.market];
 if(!bars||item?.state!=='ALIGNED'||item.sha256!==proof.sha256||item.market!==raw.market||
    !datesOk(release.dates,raw.tradingCalendar,raw.closeDate,26)||!bars.every((b,i)=>b.date===release.dates[i])||
    !Array.isArray(sources)||!sources.length||sources.some(s=>s.market!==raw.market||!hex(s.sha256)||!Array.isArray(s.rows)||s.rows.some(r=>r[1]===raw.stock))||
    raw.corporateActions?.some(e=>!dateOk(e?.date)||e.date>=bars[0].date&&e.date<=raw.closeDate))return null;
 return bars;
}

// Same Wilder RSI seed/smoothing as indicator-shadow-v1.js. Short source is
// expressly 26 verified sessions, not a continuation of older unadjusted data.
export function directionRsi(bars,period){
 if(!Array.isArray(bars)||bars.length<=period||!Number.isInteger(period)||period<1)return null;
 let gain=0,loss=0;
 for(let i=1;i<=period;i++){const d=bars[i].close-bars[i-1].close;gain+=Math.max(d,0)/period;loss+=Math.max(-d,0)/period;}
 for(let i=period+1;i<bars.length;i++){const d=bars[i].close-bars[i-1].close;gain=(gain*(period-1)+Math.max(d,0))/period;loss=(loss*(period-1)+Math.max(-d,0))/period;}
 return loss===0?(gain===0?50:100):100-100/(1+gain/loss);
}
// Same EMA(12,26,9) recurrence as indicator-multi-v1.js. The minimum 60
// comparable sessions and verified action basis are enforced by price scope.
export function directionMacd(bars){
 if(!Array.isArray(bars)||bars.length<60)return null;
 let fast=bars[0].close,slow=fast,signal=0,prevHist=0,hist=0,dif=0;
 for(let i=1;i<bars.length;i++){const x=bars[i].close;fast+=(x-fast)*2/13;slow+=(x-slow)*2/27;dif=fast-slow;signal+=(dif-signal)*2/10;prevHist=hist;hist=dif-signal;}
 return {dif,signal,hist,prevHist};
}
const polarity=(a,b)=>a>0&&b>0?'BULL':a<0&&b<0?'BEAR':'MIXED';
const labels={BULL:'偏多',BEAR:'偏弱',MIXED:'分歧／待確認',PENDING:'資料待核對',PRELIMINARY:'初步觀察'};
const card=(state,text,extra={})=>({state,label:labels[state],text,verified:['BULL','BEAR','MIXED'].includes(state),...extra});
const pending=()=>card('PENDING','同日可比資料尚未核對，不判斷方向。');
function momentumCard(bars,long,record){
 if(!bars)return pending();
 const rsi5=directionRsi(bars,5),rsi14=directionRsi(bars,14),r=polarity(rsi5-50,rsi14-50);
 const prefix='RSI5 '+rsi5.toFixed(1)+'／RSI14 '+rsi14.toFixed(1)+'（近26個已核對交易日）；';
 const m=record?.macd??directionMacd(long);
 if(!m)return card('PRELIMINARY',prefix+(r==='BULL'?'RSI偏多':r==='BEAR'?'RSI偏弱':'短線與較長動能不一致')+'；MACD需至少60個可比交易日，待核對。',{rsi5,rsi14,macd:null});
 // Require both DIF and histogram polarity; shrinking below zero is cooling,
 // not reversal to bullish. RSI and MACD disagreement stays mixed.
 const macdSide=polarity(m.dif,m.hist),cool=m.hist<0&&m.hist>m.prevHist;
 const state=r===macdSide&&r!=='MIXED'?r:'MIXED';
 return card(state,prefix+'MACD柱 '+fmt(m.hist)+'，'+(cool?'空方力道降溫，不等於轉多':macdSide==='BULL'?'動能偏多':macdSide==='BEAR'?'動能偏弱':'方向分歧')+'。',{rsi5,rsi14,macd:m});
}
function trendCard(bars,long,record){
 if(!bars)return pending();
 const close=bars.at(-1).close,ma5=mean(bars.slice(-5).map(x=>x.close)),ma20=mean(bars.slice(-20).map(x=>x.close)),prior20=mean(bars.slice(-21,-1).map(x=>x.close));
 const state=close>ma5&&close>ma20&&ma20>prior20?'BULL':close<ma5&&close<ma20&&ma20<prior20?'BEAR':'MIXED';
 const ma60=record?.ma60??(long?mean(long.slice(-60).map(x=>x.close)):null);
 const smooth=trendSmoothness(bars);
 const text='收盤 '+fmt(close)+' 元，5日均價 '+fmt(ma5)+'、20日均價 '+fmt(ma20)+'（'+(ma20>prior20?'向上':ma20<prior20?'向下':'持平')+'）；'+
  (state==='BULL'?'收盤站上兩條均線且月線向上。':state==='BEAR'?'收盤低於兩條均線且月線向下。':'均線或月線方向不一致，仍在整理。')+
  (ma60!==null?' 60日均價 '+fmt(ma60)+'。':' 60日均價待核對。')+
  (smooth?' SNR '+smooth.snr.toFixed(2)+'／TNR '+smooth.tnr.toFixed(2)+' 只看走勢是否順暢，不判斷多空。':'');
 return card(state,text,{ma5,ma20,prior20,ma60,snr:smooth?.snr??null,tnr:smooth?.tnr??null});
}
function chipsCard(raw,proof,flow,snapshotHash){
 if(!matchIdentity(raw,proof)||!hex(snapshotHash)||flow?.date!==raw.closeDate||flow.code!==raw.stock||flow.market!==raw.market||
    flow.snapshotHash!==snapshotHash||!hex(flow.sourceSha256)||!datesOk(flow.dates,raw.tradingCalendar,raw.closeDate,20)||!rowsOk(flow.rows,flow.dates))return pending();
 const sum=n=>flow.rows.slice(-n).reduce((s,r)=>s+r[4],0);
 const today=sum(1),five=sum(5),ten=sum(10),state=polarity(five,ten);
 const opposite=state==='BULL'&&today<0||state==='BEAR'&&today>0;
 return card(state,'三大法人合計：今日 '+lots(today)+'、近5日 '+lots(five)+'、近10日 '+lots(ten)+'。'+
   (opposite?'今日方向和累計相反，轉向仍需觀察。':state==='MIXED'?(five<0&&ten>0?'最近5天偏賣，拉長到10天仍偏買，方向還不一致。':five>0&&ten<0?'最近5天偏買，拉長到10天仍偏賣，方向還不一致。':'兩個期間方向不同或相抵。'):'兩個期間方向一致。')+' 這是買賣超，不代表持股變動。',{today,five,ten});
}

export function buildDirectionCheck({raw,proof,release,flow,longHistory,snapshotHash=release?.snapshotHash}={}){
 const bars=priceBars(raw,proof,release,snapshotHash);
 // A 26-day ALIGNED record is not evidence that the older 60+ sessions are
 // comparable. Long history is usable only with independently verified
 // corporate action basis, dates, source receipts and identical raw inputs.
 let long=null;
 if(bars){
  const x=verifiedPriceWindow(raw);
  if(x?.actionsVerified&&x.bars.length>=60&&x.bars.slice(-26).every((b,i)=>['date','open','high','low','close'].every(k=>b[k]===bars[i][k])))long=x.bars;
 }
 const record=bars?verifiedLongHistoryRecord(longHistory,{raw,proof,snapshotHash}):null;
 const momentum=momentumCard(bars,long,record),trend=trendCard(bars,long,record),chips=chipsCard(raw,proof,flow,snapshotHash);
 const cards=[momentum,trend,chips],verified=cards.filter(c=>c.verified).length;
 const all=verified===3&&['BULL','BEAR'].includes(momentum.state)&&cards.every(c=>c.state===momentum.state);
 const summary={state:all?momentum.state:verified===3?'MIXED':'PENDING',verifiedCount:verified,
  text:(all?'三項方向一致'+momentum.label:verified===3?'三項方向分歧／尚未同向':'僅 '+verified+'/3 項完成方向核對，尚未確認同向')+'；不是買賣訊號，不更改原策略或風險提醒。'};
 return {date:raw?.closeDate??null,momentum,trend,chips,summary,lines:[
  '動能｜'+momentum.label+'：'+momentum.text,
  '趨勢｜'+(trend.state==='MIXED'?'整理／待確認':trend.label)+'：'+trend.text,
  '籌碼｜'+(chips.state==='BULL'?'偏買':chips.state==='BEAR'?'偏賣':chips.label)+'：'+chips.text,
  '合併觀察｜'+summary.text
 ]};
}
