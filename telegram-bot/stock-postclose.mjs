import {institutionalTenDay} from '../stock-signals-v939.mjs';
// Display only: reuses the site's RSI and N-pattern; never writes scores or rankings.
import {stockEntryLevels,stockEntryNotice} from '../stock-entry-levels.mjs';
import {verifiedStage} from '../stock-breakout-v951.mjs';
import analysis from '../unified-analysis-v1.js';
import {calculateRSISeries,analyzeFibonacciNPattern} from './stock-site-model.generated.mjs';
const iso=/^\d{4}-\d{2}-\d{2}$/;
const hash=/^[a-f0-9]{64}$/;
const num=(x,n=2)=>x.toLocaleString('zh-TW',{maximumFractionDigits:n});
const sign=(x,n=3)=>(x>0?'+':'')+num(x,n);
const fixedStockNumber=(value,digits)=>Math.abs(value).toLocaleString('zh-TW',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const stockPriceNumber=value=>(value<0?'-':'')+fixedStockNumber(value,Number.isInteger(value)?0:2);
export const stockPrice=value=>stockPriceNumber(value)+' 元';
export const stockMean=n=>n+' 天均價（MA'+n+'）';
const stockSign=value=>value>0?'+':value<0?'-':'';
function stockLot(value){
 const magnitude=Math.abs(value);
 if(magnitude>0&&magnitude<0.05)return stockSign(value)+'不到 0.1';
 return stockSign(value)+fixedStockNumber(value,magnitude>0&&magnitude<1?1:0);
}
function stockYi(value){
 const magnitude=Math.abs(value),prefix=stockSign(value);
 if(magnitude===0)return '0 元';
 if(magnitude>=0.01)return prefix+fixedStockNumber(magnitude,2)+' 億元';
 if(magnitude<0.0001)return prefix+'< 1 萬元';
 // Shift decimal digits before rounding: 0.00015 × 10000 in binary falls just below 1.5.
 return prefix+Math.round(Number(magnitude+'e4'))+' 萬元';
}
export const missingStockWave='📐 波段目標測算（N 字結構）：目前還沒形成完整波段（A／B／C），暫不預估目標價。';
const sum=a=>a.reduce((s,x)=>s+x,0);
const positive=x=>Number.isFinite(x)&&x>0;

export async function officialQuote(raw,date,source,expectedHash,sha256){
 const {generatedAt,contentSha256,note,exclusionStatus,...core}=source??{};
 if(core.tradeDateIso!==date||core.tradeDate!==date.replaceAll('-','')||
    core.marketCoverageReady!==true||!hash.test(contentSha256)||contentSha256!==expectedHash||
    !Array.isArray(core.rows)||await sha256(new TextEncoder().encode(JSON.stringify(core)))!==contentSha256)return null;
 const hits=core.rows.filter(q=>q?.code===raw.stock);
 const q=hits[0],last=raw.dailySeries?.at(-1);
 if(hits.length!==1||!last||last.date!==date||q.market!==raw.market||q.name!==raw.name||
    String(q.quoteDate)!==core.tradeDate||q.volumeUnit!=='shares'||raw.volumeUnit!=='shares'||
    !Number.isSafeInteger(q.volume)||q.volume!==last.volume||!['open','high','low','close'].every(k=>positive(q[k])&&q[k]===last[k]))return null;
 return q;
}

export async function institutionalLines(raw,date,sessions,read,sha256,snapshotHash,detail=false){
 const unavailable='🏦 三大法人：同日資料尚未核驗。';
 try{
  const {data:m}=await read('data/chips/manifest.json');
  const id=m.releaseId, d=m.tradeDate, dates=m.historyDates, f=m.files?.stocks;
  const end=sessions.indexOf(d);
  if(m.schema!=='V930_CHIPS_MANIFEST_V1'||m.verified!==true||m.productionReady!==true||m.releaseApproved!==true||
     !/^[a-f0-9]{20}$/.test(id)||!iso.test(d)||d>date||(d===date&&m.sourceSnapshotHash!==snapshotHash)||end<19||!Array.isArray(dates)||dates.length!==20||
     dates.some((v,i)=>v!==sessions[end-19+i])||f?.path!=='releases/'+id+'/stocks-latest.json'||!hash.test(f.sha256))return unavailable;
  const {data:c,bytes}=await read('data/chips/'+f.path);
  if(await sha256(bytes)!==f.sha256||c.schema!=='V930_CHIPS_STOCKS_V1'||c.productionReady!==true||
     c.scope!=='FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT'||c.tradeDate!==d||c.releaseId!==id||
     !hash.test(m.sourceSnapshotHash)||c.sourceSnapshotHash!==m.sourceSnapshotHash||
     !Array.isArray(c.dates)||c.dates.length!==20||c.dates.some((v,i)=>v!==dates[i]))return unavailable;
  const s=c.stocks?.[raw.stock],rows=s?.s;
  if(s?.market!==raw.market||s.n!==raw.name||!Array.isArray(rows)||rows.length!==20||
     rows.some((r,i)=>!Array.isArray(r)||r[0]!==dates[i]||r.slice(1,5).length!==4||!r.slice(1,5).every(Number.isFinite)||
        Math.abs(r[1]+r[2]+r[3]-r[4])>0.00001))return unavailable;
  const lines=['🏦 三大法人｜'+d+(d===date?'':'（歷史參考，不代表基準日）')];
  for(const [i,label,k] of [[1,'外資','f'],[2,'投信','t'],[3,'自營商','d'],[4,'合計','tot']]){
   const last=rows.at(-1)[i],five=sum(rows.slice(-5).map(r=>r[i]));
   const dir=Math.sign(last);let streak=0;
   for(let j=rows.length-1;dir&&j>=0&&Math.sign(rows[j][i])===dir;j--)streak++;
   const amount=Number.isFinite(s[k+'1Yi'])?'｜估 '+stockYi(s[k+'1Yi']):'';
   const amount5=Number.isFinite(s[k+'5Yi'])?'｜5 日估 '+stockYi(s[k+'5Yi']):'';
   const amount10=detail&&Number.isFinite(s[k+'10Yi'])?'｜10 日估 '+stockYi(s[k+'10Yi']):'';
   const duration=dir?'連 '+streak+(streak===20?' 日以上':' 日')+(dir>0?'買':'賣'):'買賣超持平';
   lines.push('▸ '+label+'（'+duration+'）',
    '  ├ '+stockLot(last)+' 張'+amount,
    '  └ 近 5 日 '+stockLot(five)+' 張'+amount5+amount10);
  }
  lines.push('');
  if(d===date){
   const today=rows.at(-1)[4],five=sum(rows.slice(-5).map(r=>r[4]));
   lines.push('※ 當日與近 5 日'+(today>0&&five>0?'合計都買超':today<0&&five<0?'合計都賣超':'未同步買超或賣超')+'，僅供觀察，不影響評分。');
  }
  const flow=d===date?institutionalTenDay(rows,dates,date):null;
  return (d===date?'':unavailable+'\n')+lines.join('\n')+'\n※ 金額為各日收盤價估算，非實際成交金額。'+(flow?'\n'+flow.summary+'\n'+flow.change+'（僅供觀察，不影響評分）':'');
 }catch{return unavailable;}
}

// The short-history branch has independently verified the same quote and bars.
export function quoteLine(quote){
 if(!quote)return '▸ 產業與成交金額待核驗。';
 const market={TWSE:'上市',TPEX:'上櫃'}[quote.market];
 const industry=typeof quote.industryName==='string'?quote.industryName.trim():null;
 const value=quote.officialTradeValue;
 const amount=quote.tradeValueSource==='OFFICIAL_REPORTED'&&Number.isSafeInteger(value)&&value>=0?
  value>=1e8?num(value/1e8)+' 億元':value>=1e4?num(value/1e4)+' 萬元':num(value)+' 元':'待核驗';
 return '▸ '+(market??'市場待核驗')+'｜'+(industry||'產業待核驗')+'｜成交金額 '+amount;
}
export function indicatorLine(bars,display={}){
 if(bars.length<6)return '';
 const parts=[],vols=bars.slice(-21,-1).map(b=>b.volume);
 if(vols.length===20&&vols.every(positive)&&positive(bars.at(-1).volume)){
  const ratio=bars.at(-1).volume/(sum(vols)/20);
  const volumeState=ratio<0.7?'量能明顯縮減，對比前 20 個交易日':
   ratio>1.3?'量能明顯放大，對比前 20 個交易日':'量能接近近 20 天平均';
  parts.push('20 日量比 '+(ratio<0.005?'不到 0.01':ratio.toFixed(2))+' 倍（'+volumeState+'）');
 }
 const rsi=calculateRSISeries(bars.map(b=>b.close),5).at(-1);
 if(Number.isFinite(rsi)){
  const strength=rsi<30?'偏弱／接近超賣':rsi>70?'偏熱／注意過熱':'中性';
  Object.assign(display,{rsi5:rsi,rsiTone:strength});
  parts.push('短線動能 RSI5 '+rsi.toFixed(1)+'（'+strength+'）');
 }
 return parts.length?'▸ '+parts.join('｜'):'';
}
// Display the existing site decision, not a second grade or a trading signal.
export const stockStage=(raw,date)=>verifiedStage(raw,date,analysis);
function stageLine(a){
  if(!a)return null;
  const decision={WAIT:'等收盤確認',DO_NOT_ENTER:'風險條件未通過',CONDITIONAL_ENTRY:'技術條件符合，仍需確認',CANNOT_EVALUATE:'條件不足'}[a.entryDecision];
  return '▸ 走勢階段：'+a.stageLabel+(decision?'｜'+decision:'');
}

export function stockPostclose(raw,date,quote,institution,trident){
 const bars=raw.dailySeries??[],last=bars.at(-1),verified=stockStage(raw,date);
 const lines=['📊 盤後量價補充｜'+date],structure=[],next=[],display={};
 lines.push(quoteLine(quote));
 if(last?.date===date&&last.close===raw.close&&bars.length>=63&&bars.every((b,i)=>iso.test(b.date)&&(!i||b.date>bars[i-1].date)&&positive(b.close))){
  const m=(n)=>sum(bars.slice(-n).map(b=>b.close))/n;
  const stage=stageLine(verified);
  if(stage)lines.push(stage);
  display.ma60=m(60);
  lines.push('▸ '+stockMean(60)+' '+stockPrice(display.ma60));
  if(raw.volumeUnit==='shares')lines.push(indicatorLine(bars,display));
  const n=analyzeFibonacciNPattern(bars,last.close);
  if(['forming','confirmed'].includes(n?.status)&&[n.A,n.B,n.C].every(positive)){
   const progress=last.close<n.A?'收盤已跌破底線 A，原本的波段走勢已經失效。':
    last.close<n.C?'原回檔點 C 已失守，不能再當成支撐。':
    n.status==='confirmed'?'已完成 N 字突破，第一段主要目標（1.618 倍延伸）還沒達標。':
    'N 字波段還在形成，尚未確認突破，目標價只是預估。';
   structure.push('📐 波段目標測算（N 字結構）',
    '▸ 關鍵三點：突破起點 B '+stockPrice(n.B)+'｜回檔低點 C '+stockPrice(n.C)+'｜底線防守 A '+stockPrice(n.A),
    '▸ 進度狀態：'+progress);
   if(last.close>=n.C&&positive(n.target1618))structure.push('▸ 延伸參考價：'+stockPrice(n.target1618)+'（依既有模型估算）。');
  }else structure.push(missingStockWave);
  const pressure=trident?.pressure,ma20=m(20);
  const gap=p=>sign((p/last.close-1)*100,2)+'%';
  next.push(
   (last.close>=ma20?'▸ 中期防守：看收盤能不能守住 ':'▸ 轉強：看收盤能不能站回 ')+stockMean(20)+stockPrice(ma20)+'。',
   '▸ 回檔觀察：'+date.slice(5).replace('-','/')+' 低點 '+stockPrice(last.low)+'。留意拉回時成交量是否縮小、收盤能否守住。',
   ...(positive(pressure)&&pressure>last.close?['▸ 上檔：'+stockPrice(pressure)+'（'+gap(pressure)+'）是三叉戟壓力，接近時留意放量卻漲不動。']:[]),
  );
 }
 return {display,industry:quote?.industryName??quote?.industryCode,stage:verified?.stage,entryLevels:stockEntryLevels(verified),structure:structure.join('\n'),market:lines.join('\n'),next,institution};
}

export const researchNotice='※ 僅供盤後研究與風險參考，不是即時買賣指令。';

export function stockEntryLines(rows){
 const lines=['🎯 買進與停損參考'];
 for(const {id,label,triggerPrice,stopPrice,statusText,confirmationText,actionText} of rows??stockEntryLevels(null)){
  const isRetest=id==='RETEST'||label==='回測';
  if(!positive(triggerPrice)||!positive(stopPrice)){
   const reason=statusText==='盤中一度超過關卡，但收盤沒站穩，先不列買點。'?
    '盤中雖衝過關卡，但收盤沒站穩，先不列入':
    statusText?.replace(/[。！？]$/,'')||'條件還沒確認';
   lines.push('▸ '+(isRetest?'回測':'突破買點')+'｜目前暫無（'+reason+'）'+(actionText?'；'+actionText:''));
   continue;
  }
  // Display only. Fail closed for any status not explicitly marked acceptable by the shared model.
  const buySetup=['這次收盤已符合技術條件，不代表下一次也適合追價。',
   '先等拉回原突破關卡後守穩，再看收盤轉強。','還在等收盤確認，不看盤中碰到就買。'].includes(statusText);
  const trigger=stockPrice(triggerPrice),stop=stockPrice(stopPrice);
  const condition=confirmationText?.match(/平均的 (\d+(?:\.\d+)?) 倍/)?.[1];
  const qualifier=condition?'，且成交量達近 5 天均量的 '+condition+' 倍以上':'，且成交量符合原本條件';
  const waiting=isRetest?'拉回守住前高關卡、收盤比前一日高且高於 '+trigger:'收盤高於 '+trigger;
  const invalidation=confirmationText?.includes('用原計畫的失效線')?
   '（此為原計畫失效線，非成交保證）。':'（此為停損參考，非成交保證）。';
  const status=buySetup?statusText:
   statusText?.startsWith('只是觀察價：')?
    (statusText.includes('不宜當成買點')?statusText:statusText.replace(/。$/,'，不宜當成買點。')):
    '只是觀察價：風險條件沒過關，不宜當成買點。';
  const observation=!buySetup;
  lines.push('▸ '+label+'｜'+(observation?'觀察價':'買進觸發價')+'：'+trigger+'｜'+(observation?'失效參考':'賣出停損參考價')+'：'+stop,
   '  ・狀態：'+status,
   ...(actionText?['  ・執行判斷：'+actionText]:[]),
   '  ・'+(observation?'觀察條件（不等於進場）':'成立門檻')+'：'+waiting+'、收盤靠近當日高點（上影線不能太長）'+qualifier+'。',
   '  ・失效定義：若收盤跌破 '+stop+'，原本看好的理由就不成立'+invalidation);
 }
 lines.push('※ '+stockEntryNotice);
 return lines;
}

// One Telegram message. The footer follows the fifth divider.
export function stockCards(header,levels,daily,risk,institution,footer){
 const cards=[header,levels,daily,risk,institution||'🏦 三大法人：同日資料尚未核驗。',footer];
 return cards.join('\n\n━━━━━━━━━━━━━━\n\n').replaceAll('\u3000',' ').replace(/）[ \t]+/g,'）');
}
