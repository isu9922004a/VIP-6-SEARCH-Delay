// Display only: reuses the site's RSI and N-pattern; never writes scores or rankings.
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
    String(q.quoteDate)!==core.tradeDate||!['open','high','low','close'].every(k=>positive(q[k])&&q[k]===last[k]))return null;
 return q;
}

export async function institutionalLines(raw,date,sessions,read,sha256){
 const unavailable='🏦 三大法人：同日資料尚未核驗。';
 try{
  const {data:m}=await read('data/chips/manifest.json');
  const id=m.releaseId, d=m.tradeDate, dates=m.historyDates, f=m.files?.stocks;
  const end=sessions.indexOf(d);
  if(m.schema!=='V930_CHIPS_MANIFEST_V1'||m.verified!==true||m.productionReady!==true||m.releaseApproved!==true||
     !/^[a-f0-9]{20}$/.test(id)||!iso.test(d)||d>date||end<19||!Array.isArray(dates)||dates.length!==20||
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
   lines.push('▸ '+label+'：'+sign(last)+' 張'+amount+'｜近 5 日 '+sign(five)+' 張'+amount5+
    (dir?'｜連 '+streak+(streak===20?' 日以上':' 日')+(dir>0?'買':'賣'):''));
  }
  return (d===date?'':unavailable+'\n')+lines.join('\n')+'\n金額為各日收盤價估算，非實際成交金額。';
 }catch{return unavailable;}
}

export function stockPostclose(raw,date,quote,institution,trident){
 const bars=raw.dailySeries??[],last=bars.at(-1);
 const lines=['📊 盤後量價補充｜'+date];
 if(quote){
  const market={TWSE:'上市',TPEX:'上櫃'}[quote.market];
  const industry=typeof quote.industryName==='string'?quote.industryName.trim():null;
  const amount=quote.tradeValueSource==='OFFICIAL_REPORTED'&&Number.isSafeInteger(quote.officialTradeValue)&&quote.officialTradeValue>=0?
    num(quote.officialTradeValue/1e8)+' 億元':'待核驗';
  lines.push('▸ '+(market??'市場待核驗')+'｜'+(industry||'產業待核驗')+'｜成交金額 '+amount);
 }else lines.push('▸ 產業與成交金額待核驗。');
 if(last?.date===date&&last.close===raw.close&&bars.length>=63&&bars.every((b,i)=>iso.test(b.date)&&(!i||b.date>bars[i-1].date)&&positive(b.close))){
  const m=(n)=>sum(bars.slice(-n).map(b=>b.close))/n;
  const vols=bars.slice(-21,-1).map(b=>b.volume),rsi=calculateRSISeries(bars.map(b=>b.close),5).at(-1);
  const ratio=raw.volumeUnit==='shares'&&positive(last.volume)&&vols.every(positive)?last.volume/(sum(vols)/20):null;
  lines.push('▸ MA5 '+num(m(5))+'｜MA20 '+num(m(20))+'｜MA60 '+num(m(60)),
   '▸ 20 日量比 '+(ratio===null?'待核驗':ratio.toFixed(2)+' 倍（對比前 20 個交易日）')+
   '｜RSI5 '+(Number.isFinite(rsi)?rsi.toFixed(1):'待核驗'));
  const n=analyzeFibonacciNPattern(bars,last.close);
  if(['forming','confirmed'].includes(n?.status)&&[n.A,n.B,n.C].every(positive)){
   lines.push('','🎯 N 字結構（沿用網站模型）',
    '▸ 突破觀察 B '+num(n.B)+'｜回檔參考 C '+num(n.C)+'｜結構防守 A '+num(n.A),
    '▸ '+(last.close<n.C?'原回檔點 C 已失守，不當成有效支撐。':n.message));
  }else lines.push('','🎯 N 字結構：尚無有效 A／B／C，不列預估價位。');
  const pressure=trident?.pressure,support=trident?.support;
  lines.push('','📋 下一個交易日觀察',
   '▸ 轉強：看收盤能否'+(last.close<m(20)?'站回':'守住')+' MA20 '+num(m(20))+' 元。',
   ...(positive(pressure)&&pressure>last.close?['▸ 上檔：'+num(pressure)+' 元是壓力觀察，不是預設停利價。']:[]),
   ...(positive(support)&&support<last.close?['▸ 下檔：若收盤跌破 '+num(support)+' 元，留意支撐失守。']:[]),
   '▸ 僅供盤後研究與風險參考，不是即時買賣指令。');
 }
 return ['\n'+lines.join('\n'),institution].filter(Boolean).join('\n\n');
}
