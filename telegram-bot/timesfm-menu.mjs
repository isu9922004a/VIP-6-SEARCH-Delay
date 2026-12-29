import {loadOpeningForecast,openingForecastLines} from '../opening-forecast-v1.mjs';
import {loadTimesfmResearch} from '../timesfm-research-v1.mjs';
import {loadChronosResearch,compareForecastModels} from '../chronos-research-v1.mjs';

// Independent optional route: never touches ranking, original forecast, or a stock report.
export const forecastButton={text:'📈 三 AI 走勢預測',callback_data:'/forecast'};
export const forecastHelp='三 AI 走勢預測：/forecast 查加權指數；/forecast 中磊、/forecast 2385 或「三AI預測 中磊」查個股。';
export function parseForecast(text){
 const s=String(text??'').trim().normalize('NFKC');
 const m=s.match(/^\/forecast(?:@[a-z0-9_]+)?(?:\s+(.+))?$/i)||s.match(/^[三雙双]\s*AI\s*(?:走勢)?預測(?:\s+(.+))?$/i);
 if(!m)return /^\/forecast(?:@[a-z0-9_]+)?(?:\s|$)/i.test(s)?{type:'forecast_help'}:null;
 const q=m[1]??'TAIEX';
 if(/^(?:\d{4}|TAIEX)$/i.test(q))return {type:'forecast',code:q.toUpperCase()};
 if(q==='加權指數'||q==='大盤')return {type:'forecast',code:'TAIEX'};
 if(/^(?=.{2,24}$)[\p{Script=Han}A-Za-z0-9-]+$/u.test(q)&&/\p{Script=Han}/u.test(q))return {type:'forecast',name:q};
 return {type:'forecast_help'};
}
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const positive=n=>Number.isFinite(n)&&n>0;
const fmt=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});
const unit=c=>c==='TAIEX'?' 點':' 元';
const SITE='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const link=code=>code==='TAIEX'?SITE+'market-outlook.html':/^\d{4}$/.test(code)?SITE+'?stock='+code:SITE;
const warning='※ AI 預估不是買賣訊號；區間不是保證行情、停損價或獲利目標。原選股條件與風控不變。';
const reasonLabel=r=>{
 const key=String(r??'').toUpperCase();
 if(/EX_RIGHTS|CORPORATE|REFERENCE_RESET|除權息/.test(key))return '近期曾除權息或價格基準改變，可比較歷史資料不足，先不硬算。';
 if(/INSUFFICIENT|HISTORY|LOOKBACK|SHORT|BRIEF|歷史資料不足/.test(key))return '已核對且可比較的歷史資料不足，暫不預測。';
 if(/LIQUIDITY|流動性/.test(key))return '目前未通過流動性條件，暫不提供研究預測。';
 return '同日資料或模型執行收據尚未完成核對，暫不列價。';
};
const pending=(code,date,reason)=>[
 '📈 '+(code==='TAIEX'?'加權指數':code)+'｜三 AI 走勢預測',date?'盤後日期：'+date:'盤後日期待核對',
 '',
 '💡 白話總結：目前還不能提供已核對的預估收盤價。',
 '原因：'+reasonLabel(reason),
 '🤖 模型核對：0/3 套。沒有預測不代表股票一定會漲或跌；不使用舊資料冒充最新預測。',
 warning,forecastHelp,link(code)
].join('\n');
const pctFromClose=(median,close)=>(median/close-1)*100;
const pctText=p=>{const n=Math.round(p*100)/100;return (n>0?'+':'')+n.toFixed(2)+'%';};
const modelDirection=(median,close)=>median>close*1.003?(median<close*1.01?'小幅偏漲':'偏漲'):median<close*.997?(median>close*.99?'小幅偏跌':'偏跌'):'接近持平';
const countText=n=>['零','一','兩','三'][n]??String(n);
export function formatForecast(result,{code,date,close,name},chronos=null){
 if(result?.state!=='READY'||!positive(close))return pending(code,date,result?.reason);
 const u=unit(code),models=[{name:'TimesFM',data:result}];
 const comparison=compareForecastModels(result,chronos);
 if(result.kronos?.sameWindow===true)models.push({name:'Kronos',data:result.kronos});
 if(comparison.thirdReady===true)models.push({name:'Chronos-3 Mini',data:chronos});
 const count=models.length;
 const hrow=(model,n)=>model.data.horizons.find(r=>r.horizon===n);
 const kind=(median)=>median>close*1.003?'UP':median<close*.997?'DOWN':'FLAT';
 const sharedSummary=n=>{
  const a=models.map(m=>m.name+' '+modelDirection(hrow(m,n).median,close));
  if(count===1)return 'TimesFM 預估'+modelDirection(hrow(models[0],n).median,close);
  const directions=models.map(m=>kind(hrow(m,n).median));
  if(comparison.state==='COMPARABLE'&&comparison.comparableCount===count&&new Set(directions).size===1)
   return countText(count)+'套AI都預估'+({UP:'偏漲',DOWN:'偏跌',FLAT:'接近持平'})[directions[0]];
  if(comparison.state==='COMPARABLE'&&comparison.comparableCount===count)return a.join('，')+'；'+countText(count)+'套AI方向不一致';
  return a.join('，')+'；未核對相同期間，不判斷方向一致';
 };
 const lines=['📈 '+(code==='TAIEX'?'加權指數':code+' '+(name||''))+'｜三 AI 走勢預測',
 '📅 '+date+' 盤後｜實際收盤 '+fmt(close)+u,
 '',
 '💡 AI 白話總結',
 '・下一個交易日：'+sharedSummary(1)+'。',
 '・20 個交易日後：'+sharedSummary(20)+'。',
 count===1?'目前只有 TimesFM 通過核對，不能說三套AI都看好或看壞。':comparison.state==='COMPARABLE'&&comparison.comparableCount===count?countText(count)+'套已核對模型使用同一段歷史資料；同方向也不是勝率。':'未能確認所有模型採相同歷史資料，不判斷方向一致。',
 '',
 '👇 未來可能的收盤價（不是盤中最高、最低價）'];
 const desc=r=>fmt(r.median)+u+'（'+pctText(pctFromClose(r.median,close))+'，'+modelDirection(r.median,close)+'）';
 const range=r=>fmt(r.p10)+'～'+fmt(r.p90)+u;
 for(const h of result.horizons){
  lines.push('',h.horizon+' 個交易日後（'+h.date+'）');
  for(const m of models){const row=hrow(m,h.horizon);lines.push('・'+m.name+'：'+desc(row),'  模型區間：'+range(row));}
 }
 lines.push('','⚠️ 新手該怎麼看？',
  'AI 預估偏漲，不代表現在就可以買；仍須等原策略確認突破、成交量及停損風險。區間越寬，預估的不確定性越大，實際收盤仍可能超出區間。',
  '🤖 模型核對：'+count+'/3 套（'+models.map(m=>m.name).join('、')+'，採 '+result.lookback+' 個已核對交易日）。');
 if(!models.some(m=>m.name==='Kronos'))lines.push(result.lookback<63?'Kronos：同一段資料只有 '+result.lookback+' 個交易日，Kronos 至少需要63個，先不硬算。':'Kronos：相同歷史期間資料或推論尚未通過核對。');
 if(!models.some(m=>m.name==='Chronos-3 Mini'))lines.push('Chronos-3 Mini：同日、相同歷史期間或模型執行證據尚未通過核對，先不列價。');
 lines.push(warning,'🔗 完整圖表：'+link(code));
 return lines.join('\n');
}
export async function forecastReply(cmd,{read,sha256,expectedSession,now}){
 if(cmd.type==='forecast_help')return forecastHelp;
 if(cmd.type!=='forecast')return null;
 let code=cmd.code??cmd.name;const nameQuery=cmd.name;
 if(!nameQuery&&code!=='TAIEX'&&!/^\d{4}$/.test(code??''))return forecastHelp;
 let date;
 try{
  const ix=await read('data/index/TAIEX.json'),index=ix.data;
  date=expectedSession(index,now);
  if(index.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.completed!==true||index.closeDate!==date||
     index.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||index.priceAdjustment?.verified!==true||
     !positive(index.close)||index.dailySeries?.at(-1)?.date!==date||index.dailySeries?.at(-1)?.close!==index.close)return pending(code,date);
  const targetDates=index.tradingCalendar.dates.filter(d=>d>date).slice(0,20);
  const official=(await read('data/kronos/calendar.json')).data;
  if(official?.verified!==true||!hex(official.sourceSha256)||official.sourceSha256!==index.tradingCalendar.sourceSha256||
     targetDates.length!==20||JSON.stringify(targetDates)!==JSON.stringify(official.dates?.filter(d=>d>date).slice(0,20)))return pending(code,date);
  const cal=(await read('data/market/research-calendar.json')).data;
  if(cal?.verified!==true||cal.sourceSnapshotDate!==date||!hex(cal.sourceSnapshotHash)||cal.dates?.at(-1)!==date)return pending(code,date);
  const {data:m,bytes}=await read('data/research/manifest.json');
  if(m.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||m.verified!==true||m.date!==date||m.snapshotContentSha256!==cal.sourceSnapshotHash)return pending(code,date);
  if(nameQuery){
   const matches=Object.entries(m.stocks||{}).filter(([id,e])=>/^\d{4}$/.test(id)&&e?.code===id&&['TWSE','TPEX'].includes(e.market)&&typeof e.name==='string'&&e.name.normalize('NFKC')===nameQuery);
   if(matches.length!==1)return '找不到唯一符合的股票名稱「'+nameQuery+'」。請輸入完整股名或股票代號，例如 /forecast 中磊。';
   code=matches[0][0];
  }
  const historyManifestHash=await sha256(bytes);
  let raw=index,archiveSha256;
  if(code==='TAIEX')archiveSha256=await sha256(ix.bytes);
  else{
   const e=m.stocks?.[code];
   if(e?.code!==code||e.ready!==true||e.path!==date+'/'+code+'.json'||!hex(e.sha256)||!['TWSE','TPEX'].includes(e.market))return pending(code,date,'HISTORY');
   const a=await read('data/research/'+e.path);raw=a.data;
   archiveSha256=await sha256(a.bytes);
   if(archiveSha256!==e.sha256||raw.stock!==code||raw.name!==e.name||raw.market!==e.market||raw.completed!==true||
      raw.isComplete!==true||raw.suspended||raw.closeDate!==date||!positive(raw.close)||
      raw.dailySeries?.at(-1)?.date!==date||raw.dailySeries?.at(-1)?.close!==raw.close||
      raw.officialArchiveEvidence?.schema!=='OFFICIAL_RESEARCH_ARCHIVE_V1'||raw.officialArchiveEvidence?.date!==date||
      raw.officialArchiveEvidence?.stock!==code||raw.officialArchiveEvidence?.market!==e.market)return pending(code,date);
  }
  const readText=async path=>new TextDecoder().decode((await read(path)).bytes);
  const context={symbol:code,market:raw.market,asOf:date,close:raw.close,snapshotHash:cal.sourceSnapshotHash,historyManifestHash,archiveSha256,targetDates};
  const result=await loadTimesfmResearch(readText,context);
  if(result?.state==='READY'){
   const bars=raw.dailySeries.slice(-result.lookback),dates=official.dates.filter(d=>d<=date).slice(-result.lookback);
   if(bars.length!==result.lookback||bars[0]?.date!==result.inputStart||bars.at(-1)?.date!==result.inputEnd||
      dates.length!==bars.length||bars.some((b,i)=>b.date!==dates[i]||!positive(b.close))||
      code!=='TAIEX'&&raw.corporateActions?.some(a=>a.date>=result.inputStart&&a.date<=date))return pending(code,date,'HISTORY');
  }
  const chronos=result?.state==='READY'?await loadChronosResearch(readText,context,result):null;
  const formatted=formatForecast(result,{code,date,close:raw.close,name:raw.name},chronos);
  const ended=Number(now)>=Date.parse(targetDates[0]+'T08:30:00+08:00');
  const display=ended?'⚠️ 已過開盤前截止，以下僅供先前研究，不作今天進場參考。\n\n'+formatted:formatted;
  if(code==='TAIEX')return display;
  const opening=await loadOpeningForecast(readText,context,now);
  return display+'\n\n🔮 明日開盤作戰卡\n'+openingForecastLines(opening).join('\n')+'\n👉 進場條件及停損試算：/entry '+code;
 }catch{return pending(code,date);}
}
