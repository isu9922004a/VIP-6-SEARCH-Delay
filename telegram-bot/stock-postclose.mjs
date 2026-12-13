// Display only: reuses the site's RSI and N-pattern; never writes scores or rankings.
import {verifiedStage} from '../stock-breakout-v951.mjs';
import analysis from '../unified-analysis-v1.js';
import {calculateRSISeries,analyzeFibonacciNPattern} from './stock-site-model.generated.mjs';
const iso=/^\d{4}-\d{2}-\d{2}$/;
const hash=/^[a-f0-9]{64}$/;
const num=(x,n=2)=>x.toLocaleString('zh-TW',{maximumFractionDigits:n});
const sign=(x,n=3)=>(x>0?'+':'')+num(x,n);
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

export async function institutionalLines(raw,date,sessions,read,sha256,snapshotHash){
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
   const amount=Number.isFinite(s[k+'1Yi'])?'｜估 '+sign(s[k+'1Yi'],4)+' 億元':'';
   const amount5=Number.isFinite(s[k+'5Yi'])?'｜5 日估 '+sign(s[k+'5Yi'],4)+' 億元':'';
   const duration=dir?'連 '+streak+(streak===20?' 日以上':' 日')+(dir>0?'買':'賣'):'買賣超持平';
   lines.push('▸ '+label+'（'+duration+'）',
    '  ├ '+sign(last)+' 張'+amount,
    '  └ 近 5 日 '+sign(five)+' 張'+amount5);
  }
  lines.push('');
  if(d===date){
   const today=rows.at(-1)[4],five=sum(rows.slice(-5).map(r=>r[4]));
   lines.push('※ 當日與近 5 日'+(today>0&&five>0?'合計都買超':today<0&&five<0?'合計都賣超':'未同步買超或賣超')+'，僅供觀察，不影響評分。');
  }
  return (d===date?'':unavailable+'\n')+lines.join('\n')+'\n※ 金額為各日收盤價估算，非實際成交金額。';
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
export function indicatorLine(bars){
 if(bars.length<6)return '';
 const parts=[],vols=bars.slice(-21,-1).map(b=>b.volume);
 if(vols.length===20&&vols.every(positive)&&positive(bars.at(-1).volume)){
  const ratio=bars.at(-1).volume/(sum(vols)/20);
  parts.push('20 日量比 '+(ratio<0.005?'不到 0.01':ratio.toFixed(2))+' 倍（對比前 20 個交易日）');
 }
 const rsi=calculateRSISeries(bars.map(b=>b.close),5).at(-1);
 if(Number.isFinite(rsi))parts.push('RSI5 '+rsi.toFixed(1)+'（短線動能）');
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
 const lines=['📊 盤後量價補充｜'+date],structure=[],next=[];
 lines.push(quoteLine(quote));
 if(last?.date===date&&last.close===raw.close&&bars.length>=63&&bars.every((b,i)=>iso.test(b.date)&&(!i||b.date>bars[i-1].date)&&positive(b.close))){
  const m=(n)=>sum(bars.slice(-n).map(b=>b.close))/n;
  const stage=stageLine(verified);
  if(stage)lines.push(stage);
  lines.push('▸ 60 天均價 MA60 '+num(m(60))+' 元');
  if(raw.volumeUnit==='shares')lines.push(indicatorLine(bars));
  const n=analyzeFibonacciNPattern(bars,last.close);
  if(['forming','confirmed'].includes(n?.status)&&[n.A,n.B,n.C].every(positive)){
   structure.push('🎯 N 字結構（沿用網站模型）',
    '▸ 突破觀察 B '+num(n.B)+'｜回檔參考 C '+num(n.C)+'｜結構防守 A '+num(n.A)+' 元',
    '▸ '+(last.close<n.A?'收盤跌破 A，原結構已失守。':last.close<n.C?'原回檔點 C 已失守，不當成有效支撐。':n.message));
  }else structure.push('🎯 N 字結構：尚無有效 A／B／C，不列預估價位。');
  const pressure=trident?.pressure,support=trident?.support;
  const gap=p=>sign((p/last.close-1)*100,2)+'%';
  next.push(
   '▸ 轉強：看收盤能否'+(last.close<m(20)?'站回':'守住')+' MA20 '+num(m(20))+' 元。',
   '▸ 回檔觀察：'+date.slice(5).replace('-','/')+' 低點 '+num(last.low)+' 元。留意拉回時成交量是否縮小、收盤能否守住。',
   ...(positive(pressure)&&pressure>last.close?['▸ 上檔：'+num(pressure)+' 元（'+gap(pressure)+'）是三叉戟壓力，接近時留意放量卻漲不動。']:[]),
   ...(positive(support)&&support<last.close?['▸ 下檔：若收盤跌破 '+num(support)+' 元（'+gap(support)+'），留意三叉戟支撐失守。']:[]),
  );
 }
 return {stage:verified?.stage,structure:structure.join('\n'),market:lines.join('\n'),next,institution};
}

export const researchNotice='※ 僅供盤後研究與風險參考，不是即時買賣指令。';

// One Telegram message. The footer follows the fifth divider.
export function stockCards(header,levels,daily,risk,institution,footer){
 const cards=[header,levels,daily,risk,institution||'🏦 三大法人：同日資料尚未核驗。',footer];
 return cards.join('\n\n━━━━━━━━━━━━━━\n\n').replaceAll('\u3000',' ');
}
