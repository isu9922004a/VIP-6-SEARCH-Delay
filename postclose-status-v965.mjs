// Display-only status. Never uses Actions run colour as proof, never changes a strategy.
import {CHANGE_NAMES} from "./daily-changes-v1.mjs";
import {marketWind} from "./market-context-v1.mjs";
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validTime=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const sha=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),x=>x.toString(16).padStart(2,'0')).join('');
const count=x=>Number.isInteger(x)&&x>=0?x:null;
const entries=x=>x&&typeof x==='object'&&!Array.isArray(x)?Object.keys(x).length:null;
const cut=(target)=>Date.parse(target+'T08:30:00+08:00');
const tp=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function expectedStatusDate(index,now=new Date()){
 const cal=index?.tradingCalendar;
 if(index?.symbol!=='TAIEX'||cal?.verified!==true||!Number.isFinite(+now)||!Array.isArray(cal.dates)||!cal.dates.length||cal.dates.some((d,i)=>!iso(d)||i&&d<=cal.dates[i-1]))return null;
 const p=Object.fromEntries(tp.formatToParts(now).map(x=>[x.type,x.value]));
 const today=p.year+'-'+p.month+'-'+p.day;
 const next=cal.nextYearEvidence;
 const crossYear=next?.year===p.year&&iso(next.start)&&iso(next.end)&&today>=next.start&&today<=next.end&&hex(next.twse?.sourceSha256)&&hex(next.tpex?.sourceSha256)&&next.twse?.source==='https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule'&&/^https:\/\/dsp\.tpex\.org\.tw\//.test(next.tpex?.source??'');
 if((!String(cal.coverageYear).split('-').includes(p.year)&&!crossYear)||cal.dates.at(-1)<today)return null;
 // Even if the index close itself is stale, the verified calendar determines what is due.
 return cal.dates.filter(d=>d<today||d===today&&Number(p.hour)*60+Number(p.minute)>=900).at(-1)??null;
}
const PATHS={
 index:'data/index/TAIEX.json',market:'data/market/latest.json',research:'data/research/manifest.json',
 liquidity:'data/strategy-liquidity/latest.json',price:'data/price-check/latest.json',long:'data/long-history/latest.json',
 institutional:'data/chips/manifest.json',daily:'data/daily-changes/latest.json',context:'data/market-context/manifest.json',
 contextBody:'data/market-context/market.json',breadth:'data/postmarket-breadth/latest.json',
 kronos:'data/kronos/manifest.json',kronosFuture:'data/kronos-future/manifest.json',kronosStatus:'data/kronos-future/update-status.json',
 timesfm:'data/timesfm/manifest.json',timesfmSource:'data/timesfm/source.json',aligned:'data/timesfm-kronos/manifest.json',
 chronos:'data/chronos/manifest.json',opening:'data/opening-forecast/manifest.json',course:'data/course-filters/latest.json',
 ai:'data/ai-screen/latest.json',aiSource:'data/ai-screen/rank-source.json',q10:'data/n-hook/latest.json',
 q11:'data/bollinger-squeeze/latest.json',q12:'data/high-flag/latest.json',daytrade:'data/nextday-daytrade/latest.json',
 audit:'data/postclose-status/latest.json',
};
export const dataStatusPaths=Object.freeze({...PATHS});
const labels={market:'官方個股行情',index:'大盤加權指數',research:'官方個股歷史',liquidity:'流動性與防假突破',price:'26日價格／ATR',long:'252日歷史／MACD／MA60',institutional:'法人籌碼',daily:'每日變動與提醒',context:'盤後四項觀察',breadth:'大盤順逆風／漲跌家數',kronos:'Kronos 隔日',kronosFuture:'Kronos 20日',timesfm:'TimesFM',aligned:'Kronos 同窗',chronos:'Chronos',opening:'明日開盤作戰卡',course:'教材多空濾網（13／14）',ai:'AI 選股',q10:'10｜10日 N 字勾',q11:'11｜橫盤蓄勢',q12:'12｜強勢休息',daytrade:'2｜隔日當沖'};
const dateFor=(id,d)=>id==='index'?d?.closeDate:id==='market'?d?.tradeDateIso:id==='institutional'?d?.tradeDate:d?.date??d?.asOf;
const auditReason=(x)=>typeof x==='string'?x.replace(/[\r\n\t]+/g,' ').slice(0,100):'';
const actualTimestamp=(v,now)=>validTime(v)&&Date.parse(v)<=+now?v:null;
export function classifyPublication({date,expected,sourceValid,partial=false,forecastTarget=null,publicReceipt,generatedAt,now=new Date(),reason}){
 const base={date:iso(date)?date:null,state:'PENDING',generatedAt:actualTimestamp(generatedAt,now),publishedAt:null,reason:reason||''};
 if(!expected)return {...base,reason:'官方交易日曆待核對'};
 if(date!==expected)return {...base,reason:date?'正式資料尚未更新至本交易日':'正式資料無法取得'};
 if(!sourceValid)return {...base,reason:'資料日期一致，但來源或完整度尚未核對'};
 if(forecastTarget){
   if(!iso(forecastTarget)||forecastTarget<=expected||!Number.isFinite(cut(forecastTarget)))return {...base,reason:'下一交易日尚未核對'};
   if(!actualTimestamp(publicReceipt,now)||Date.parse(publicReceipt)>=cut(forecastTarget)||(base.generatedAt&&Date.parse(publicReceipt)<Date.parse(base.generatedAt)))publicReceipt=null;
   if(base.generatedAt&&Date.parse(base.generatedAt)>=cut(forecastTarget))return {...base,state:'EXPIRED',reason:'產生時間已晚於開盤前截止；僅供歷史研究'};
   if(+now>=cut(forecastTarget))return {...base,state:'EXPIRED',publishedAt:publicReceipt??null,reason:publicReceipt?'已過開盤前截止；先前預測僅供歷史研究':'公開時間未核對或已過截止，今天沒有可用的新預測，暫不作進場參考'};
   if(!publicReceipt)return {...base,state:'PUBLISHED_UNPROVEN',reason:'同日研究資料已可讀，開盤前正式發布時間待核對；非進場參考'};
 }
 return {...base,state:partial?'PARTIAL':'CURRENT',publishedAt:publicReceipt??null,reason:reason|| (partial?'本日已有結果，仍有部分未核對':'正式資料已可查詢，日期及來源相符')};
}
const sealed=async d=>{
 if(!d||!hex(d.contentSha256))return false;
 const {contentSha256,...p}=d;return await sha(JSON.stringify(p))===contentSha256;
};
export async function loadDataStatus(readText,now=new Date()){
 if(typeof readText!=='function')throw TypeError('readText required');
 const docs={},raw={},all=Object.entries(PATHS);
 // Workerd limits concurrent open connections; do not fan out unbounded fetches.
 for(let i=0;i<all.length;i+=4)await Promise.all(all.slice(i,i+4).map(async ([key,path])=>{
  try{const t=await readText(path);if(typeof t!=='string')return;docs[key]=JSON.parse(t);raw[key]=t;}catch{}
 }));
 const {market:m,index,research:r,audit}=docs;
 const expected=expectedStatusDate(index,now),snapshotHash=m?.contentSha256;
 let marketOK=false;
 if(m?.marketCoverageReady===true&&hex(snapshotHash)&&Array.isArray(m.rows)){
   const {generatedAt,note,exclusionStatus,contentSha256,...core}=m;
   marketOK=m.rows.length>0&&m.rows.length===m.counts?.totalRows&&m.tradeDate===m.tradeDateIso?.replaceAll('-','')&&await sha(JSON.stringify(core))===snapshotHash;
 }
 const histHash=raw.research?await sha(raw.research):null;
 const alignedMarket=d=>marketOK&&d?.snapshotHash===snapshotHash&&m?.tradeDateIso===expected;
 const alignedHist=d=>alignedMarket(d)&&r?.verified===true&&r?.date===expected&&r?.snapshotContentSha256===snapshotHash&&d?.historyManifestHash===histHash;
 const marketRef=d=>marketOK&&m?.tradeDateIso===expected&&d?.marketSha256===snapshotHash;
 const auditOK=audit?.schema==='POSTCLOSE_STATUS_V1'&&audit.date===expected&&audit.snapshotHash===snapshotHash&&marketOK&&actualTimestamp(audit.checkedAt,now);
 const result=[];
 async function row(id,ok,{partial=false,forecast=false,target,reason,amount}={}){
   const d=docs[id],date=dateFor(id,d),a=auditOK?audit.features?.[id]:null;
   if(forecast&&!iso(target))target=index?.tradingCalendar?.dates?.find(d=>d>expected);
   // A timestamp alone is not evidence. Audit claims must bind exact currently readable manifest bytes.
   const receipt=a&&raw[id]&&hex(a.sha256)&&a.sha256===await sha(raw[id])&&actualTimestamp(a.publishedAt,now)&&(!forecast||(iso(target)&&Date.parse(a.publishedAt)<cut(target)))?a.publishedAt:null;
   const item=classifyPublication({date,expected,sourceValid:!!ok,partial,forecastTarget:forecast?target||'INVALID':null,publicReceipt:receipt,generatedAt:d?.generatedAt,now,reason});
   if(item.state==='PENDING'&&a&&['RUNNING','FAILED','PUBLISH_PENDING','WAITING'].includes(a.state)){
    item.state=a.state;item.reason=auditReason(a.reason)||item.reason;
   }
   const expectedTarget=index?.tradingCalendar?.dates?.find(d=>d>expected);
   if(forecast&&item.state!=='CURRENT'&&item.state!=='PUBLISHED_UNPROVEN'&&iso(expectedTarget)&&+now>=cut(expectedTarget)){
    item.state='EXPIRED';item.reason='已過開盤前截止；今天沒有可用的新預測，暫不作進場參考';
   }
   result.push({id,label:labels[id],...item,target:iso(target)?target:null,amount:count(amount),lastSuccessDate:iso(a?.lastSuccessDate)&&a.lastSuccessDate<=expected?a.lastSuccessDate:null});
 }
 await row('market',marketOK,{amount:m?.rows?.length});
 await row('index',index?.completed===true&&index?.dailySeries?.at(-1)?.date===expected&&index?.dailySeries?.at(-1)?.close===index?.close);
 await row('research',marketOK&&r?.verified===true&&r?.schema==='OFFICIAL_RESEARCH_MANIFEST_V1'&&r.snapshotContentSha256===snapshotHash&&r.universe===m.rows.length,{partial:r?.counts?.PENDING>0,amount:r?.counts?.READY??r?.universe});
 for(const [id,schema] of [['liquidity','STRATEGY_LIQUIDITY_V957'],['price','PRICE_WINDOW_V1'],['long','LONG_HISTORY_V1']]){
  const d=docs[id],cov=id==='liquidity'?d?.counts?.swing?.PASS:id==='price'?d?.counts?.ALIGNED:d?.counts?.macd;
  const partial=id==='liquidity'?(d?.counts?.swing?.DATA>0||d?.counts?.daytrade?.DATA>0):Number.isInteger(cov)&&cov<(m?.rows?.length??0);
  await row(id,d?.schema===schema&&alignedHist(d)&&await sealed(d),{partial,amount:cov,reason:id==='liquidity'?'通過波段流動性門檻的檔數；其餘依原風控判斷':id==='price'?'已核對可比較價格及 ATR 的檔數；除權息／資料不足仍略過':'可核對 MACD／60日線的檔數；不表示全檔皆有252日歷史'});
 }
 const ch=docs.institutional;
 await row('institutional',ch?.schema==='V930_CHIPS_MANIFEST_V1'&&marketOK&&ch.sourceSnapshotHash===snapshotHash&&ch.verified===true&&ch.productionReady===true&&ch.releaseApproved===true,{partial:ch?.missing>0,amount:ch?.matched});
 const daily=docs.daily;
 const dailyOK=daily?.schema==='DAILY_CHANGE_RESEARCH_V1'&&daily.date===expected&&alignedMarket(daily)&&await sealed(daily);
 await row('daily',dailyOK,{partial:!Array.isArray(daily?.strategies)||daily.strategies.some(x=>x.status!=='COMPARABLE'),reason:'逐套比較與法人／事件完整度請看原每日變動頁'});
 const context=docs.context,body=docs.contextBody;
 const contextOK=context?.schema==='MARKET_CONTEXT_RESEARCH_V1'&&alignedMarket(context)&&body?.date===context.date&&body?.snapshotHash===snapshotHash&&hex(context?.market?.sha256)&&raw.contextBody&&context.market.sha256===await sha(raw.contextBody);
 await row('context',contextOK,{partial:!(body?.wind?.TWSE&&body?.wind?.TPEX)||!Number.isInteger(body?.counts?.breakout)||!Number.isInteger(body?.counts?.holders)||!body?.counts?.oneWeek||!body?.counts?.fourWeek,amount:body?.counts?.universe,reason:'包含突破檢查、大額持股、產業熱度與大盤順逆風，依各項核對結果顯示'});
 const b=docs.breadth;
 const wind=marketWind(b,snapshotHash,expected);
 await row('breadth',b?.schema==='OFFICIAL_POSTMARKET_BREADTH_V1'&&alignedHist(b)&&!!wind.TWSE&&!!wind.TPEX&&await sealed(b));
 const k=docs.kronos,kf=docs.kronosFuture,ks=docs.kronosStatus;
 await row('kronos',k?.schema==='shitou-kronos-catalog-v1'&&marketOK&&!!k.targetDate&&entries(k.stocks)>0,{forecast:true,target:k?.targetDate,amount:entries(k?.stocks),reason:'原模型研究，非買賣指令'});
 await row('kronosFuture',kf?.schema==='shitou-kronos-future-catalog-v1'&&marketOK&&ks?.state==='READY'&&ks?.stage==='VERIFIED_LIVE'&&ks?.modelDate===expected&&ks?.identity===kf.identity,
  {forecast:true,target:kf?.targetDates?.[0],amount:entries(kf?.instruments)});
 const t=docs.timesfm,ts=docs.timesfmSource;
 const tfOK=t?.schema==='shitou-timesfm-manifest-v1'&&alignedHist(t)&&ts?.schema==='shitou-timesfm-source-v1'&&ts.asOf===expected&&alignedHist(ts)&&hex(ts.longHistorySha256)&&raw.long&&ts.longHistorySha256===await sha(raw.long)&&raw.index&&ts.indexArchiveSha256===await sha(raw.index)&&t.researchOnly===true&&t.tradeAllowed===false;
 await row('timesfm',tfOK,{forecast:true,target:ts?.targetDates?.[0],amount:t?.readyCount});
 const a=docs.aligned,c=docs.chronos;
 await row('aligned',a?.schema==='shitou-timesfm-kronos-aligned-manifest-v1'&&tfOK&&a.source?.asOf===expected&&alignedHist(a.source)&&a.researchOnly===true&&a.tradeAllowed===false&&await sealed(a),{forecast:true,target:a?.source?.targetDates?.[0]??ts?.targetDates?.[0],partial:a?.sealed!==true,amount:a?.readyCount});
 await row('chronos',c?.schema==='shitou-chronos-manifest-v1'&&tfOK&&alignedHist(c)&&raw.timesfm&&c.coverage?.timesfmManifestSha256===await sha(raw.timesfm)&&c.researchOnly===true&&c.tradeAllowed===false,{forecast:true,target:ts?.targetDates?.[0],amount:c?.coverage?.chronosReady});
 const op=docs.opening;
 await row('opening',op?.schema==='OPENING_FORECAST_MANIFEST_V1'&&alignedHist(op)&&op.researchOnly===true&&op.tradeAllowed===false,{forecast:true,target:op?.target,amount:op?.ready});
 const cf=docs.course;
 await row('course',cf?.schema==='COURSE_DAILY_FILTERS_V1'&&marketRef(cf)&&cf.historyManifestHash===histHash&&await sealed(cf),{partial:cf?.dataPending>0,amount:cf?.evaluated});
 const ai=docs.ai,ars=docs.aiSource;
 await row('ai',ai?.schema==='SHITOU_AI_SCREEN_V942'&&alignedMarket(ai)&&ars?.schema==='AI_SCREEN_RANK_SOURCE_V1'&&ars.date===expected&&alignedHist(ars)&&raw.ai&&ars.screenSha256===await sha(raw.ai),{amount:ai?.universe});
 for(const [id,schema] of [['q10','N_HOOK_MA10_V1'],['q11','BOLLINGER_SQUEEZE_V1'],['q12','HIGH_FLAG_RELAY_V1']]){
   const q=docs[id];await row(id,q?.schema===schema&&marketRef(q),{partial:q?.complete!==true,amount:q?.evaluated});
 }
 const dt=docs.daytrade;
 let daytradeOK=false;
 if(dt?.rules==='nextday-daytrade-v1'&&dt.date===expected&&marketRef(dt)&&hex(dt.contentSha256)&&dt.path==='data/nextday-daytrade/archive/'+expected+'-'+dt.contentSha256+'.json'){
  try{const body=await readText(dt.path),d=JSON.parse(body);daytradeOK=await sha(body)===dt.contentSha256&&d.marketSha256===snapshotHash&&d.scan?.complete===true;}catch{}
 }
 await row('daytrade',daytradeOK);
 const strategies=Object.entries(CHANGE_NAMES).map(([key,label])=>{const x=dailyOK?daily.strategies?.find(y=>y.id===Number(key)):null;return {id:Number(key),label,date:daily?.date??null,state:x?.status==='COMPARABLE'?'可比較':x?.status==='FIRST_SEEN'?'今日基準已建立':x?.status==='INCOMPARABLE'?'已封存，但兩日不可比較':'每日變動待核對'};});
 return {expected,checkedAt:now.toISOString(),features:result,strategies};
}
const states={CURRENT:'✅ 已更新',PARTIAL:'⚠️ 部分完成',PENDING:'⚠️ 尚未更新',RUNNING:'⏳ 正在更新',FAILED:'⚠️ 更新失敗',PUBLISH_PENDING:'⚠️ 發布未完成',WAITING:'⏳ 等待前置資料',PUBLISHED_UNPROVEN:'⚠️ 已有研究｜發布時間待核對',EXPIRED:'⚠️ 預測已過有效時間'};
export const stateText=state=>states[state]??states.PENDING;
export const timeText=stamp=>validTime(stamp)?tp.format(new Date(stamp)).replace(',','')+' 台北時間':null;
export function statusLine(f){
 const date=f.date?'｜資料 '+f.date:'｜資料日期待核對';
 const time=f.publishedAt?'｜公開核對 '+timeText(f.publishedAt):f.generatedAt?'｜生成 '+timeText(f.generatedAt):'';
 return stateText(f.state)+'｜'+f.label+date+(f.amount===null?'':'｜'+f.amount.toLocaleString('zh-TW')+' 檔')+time+(f.lastSuccessDate&&f.lastSuccessDate!==f.date?'｜上次成功 '+f.lastSuccessDate:'')+'\n  '+f.reason;
}
export function statusLines(s){
 return ['📅 資料狀態｜石頭少爺 V9.65','應更新至：'+(s.expected??'官方交易日曆待核對'),'本次查核：'+timeText(s.checkedAt),'以下日期為正式網站資料；生成時間≠正式發布時間。',...s.features.map(statusLine),'原14套策略｜每日變動封存（不是今日候選排名）',...s.strategies.map(x=>x.id+'｜'+x.label+'：'+x.state)];
}
