
const __shitouManualRisk934=(()=>{
const version='TG934_MANUAL_RISK_V1';
const riskCore=(()=>{// Same-date, completed-session facts shared by the website and Telegram.
// This module does not issue orders, predict returns, or size a position.
const datePattern=/^20\d\d-\d\d-\d\d$/;
const hashPattern=/^[a-f0-9]{64}$/;
const msDay=86400000;
const mean=a=>a.reduce((sum,v)=>sum+v,0)/a.length;
const integer=x=>Number.isSafeInteger(x);
const pos=x=>Number.isFinite(x)&&x>0;
const localDay=now=>new Date(+now+8*3600000).toISOString().slice(0,10);
const compact=date=>date.replaceAll('-','');
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2,minimumFractionDigits:2});
const money=x=>fmt.format(x/1e8)+' 億元';
const signedMoney=x=>(x>0?'+':'')+money(x);
function latestRiskSession(calendar,now=new Date()){
 if(!Number.isFinite(+now)||!Array.isArray(calendar?.dates))return null;
 const days=calendar.dates,today=localDay(now);
 if(!days.length||days.at(-1)<today||days.some((d,i)=>!datePattern.test(d)||i&&days[i-1]>=d))return null;
 const allowToday=+now>=Date.parse(today+'T15:00:00+08:00');
 return days.findLast(d=>allowToday?d<=today:d<today)||null;
}
function checkIndex(index,date,now){
 const rows=index?.dailySeries,receipt=index?.sourceReceipt?.sha256;
 if(index?.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.completed!==true||index.closeDate!==date||
    index.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||index.priceAdjustment?.verified!==true||
    index.dailySeriesMeta?.onlyCompletedBars!==true||!hashPattern.test(receipt||'')||
    latestRiskSession(index.tradingCalendar,now)!==date||!Array.isArray(rows)||rows.length<60||rows.at(-1)?.date!==date||
    rows.at(-1)?.close!==index.close)return null;
 const sample=rows.slice(-60),calendar=index.tradingCalendar.dates;
 const official=calendar.slice(0,calendar.indexOf(date)+1).slice(-60);
 if(official.length!==60||!sample.every((r,i)=>r?.date===official[i]&&pos(r.close)&&r.completed!==false&&r.isComplete!==false))return null;
 return sample.map(r=>r.close);
}
function summarizeMarket(market,date,verifiedHash){
 const rows=market?.rows;
 if(market?.tradeDateIso!==date||market.marketCoverageReady!==true||market.contentSha256!==verifiedHash||
    !hashPattern.test(verifiedHash||'')||!Array.isArray(rows)||!rows.length||
    rows.length!==market.counts?.totalRows||new Set(rows.map(r=>r.code)).size!==rows.length||
    rows.filter(r=>r.market==='TWSE').length!==market.counts.twseRows||
    rows.filter(r=>r.market==='TPEX').length!==market.counts.tpexRows||!market.counts.twseRows||!market.counts.tpexRows||
    rows.some(r=>!['TWSE','TPEX'].includes(r.market)||String(r.quoteDate)!==compact(date)))return {};
 const comparable=rows.filter(r=>Number.isFinite(r.change)&&pos(r.volume)&&pos(r.close));
 const up=comparable.filter(r=>r.change>0).length,down=comparable.filter(r=>r.change<0).length;
 const near=comparable.filter(r=>Number.isFinite(r.pct));
 const scope='上市櫃封存股票';
 return {
   breadth:{scope,up,down,flat:comparable.length-up-down,denominator:rows.length,percent:up/rows.length*100,
     unmatched:rows.length-comparable.length,nearLimitUp:near.filter(r=>r.pct>=9.5).length,
     nearLimitDown:near.filter(r=>r.pct<=-9.5).length,limitUp:null,limitDown:null},
   turnover:rows.every(r=>integer(r.officialTradeValue)&&r.officialTradeValue>=0&&r.tradeValueSource==='OFFICIAL_REPORTED')?
     {scope,amount:rows.reduce((sum,r)=>sum+r.officialTradeValue,0)}:null
 };
}
// These are source receipts for exchange-wide net cash flows, not estimates
// derived by multiplying institutional share counts by the closing price.
const TWSE_INSTITUTIONAL_SOURCE='https://www.twse.com.tw/rwd/zh/fund/BFI82U';
function verifyInstitutionalFacts(data,date){
 if(data?.schema!=='OFFICIAL_RISK_INSTITUTIONAL_V934'||data.date!==date||!Array.isArray(data.markets))return null;
 const verified=new Map();
 for(const row of data.markets){
  if(!['TWSE','TPEX'].includes(row.market)||verified.has(row.market)||
     ![row.foreign,row.trust,row.dealer,row.total].every(integer)||row.foreign+row.trust+row.dealer!==row.total||
     !hashPattern.test(row.sourceSha256||'')||!Number.isFinite(Date.parse(row.retrievedAt)))return null;
  let url;try{url=new URL(row.source);}catch{return null;}
  const validUrl=row.market==='TWSE'?
   url.origin+url.pathname===TWSE_INSTITUTIONAL_SOURCE&&url.searchParams.get('dayDate')===compact(date):
   url.origin==='https://www.tpex.org.tw'&&url.pathname==='/openapi/v1/tpex_3insti_summary';
  const from=Date.parse(date+'T15:00:00+08:00');
  if(!validUrl||Date.parse(row.retrievedAt)<from||Date.parse(row.retrievedAt)>from+7*msDay)return null;
  verified.set(row.market,row);
 }
 if(!verified.size)return null;
 const rows=[...verified.values()],scope=rows.length===2?'上市櫃':rows[0].market==='TWSE'?'上市':'上櫃';
 return {scope,...Object.fromEntries(['foreign','trust','dealer','total'].map(k=>[k,rows.reduce((sum,r)=>sum+r[k],0)]))};
}
function buildRiskSnapshot({index,market,verifiedMarketHash,institutionalFacts,now=new Date()}={}){
 const date=index?.closeDate;
 if(!datePattern.test(date||''))return null;
 const closes=checkIndex(index,date,now);
 if(!closes)return null;
 const close=closes.at(-1),ma20=mean(closes.slice(-20)),ma60=mean(closes);
 const last=closes.slice(-21),logs=last.slice(1).map((c,i)=>Math.log(c/last[i])),center=mean(logs);
 const hv20Pct=Math.sqrt(logs.reduce((sum,x)=>sum+(x-center)**2,0)/(logs.length-1)*252)*100;
 const ma20DeviationPct=(close/ma20-1)*100;
 const highVol=hv20Pct>=30;
 const risk=highVol ? {signal:'YELLOW',label:'🟡 黃燈（高波動，仍需收盤確認）'} :
   {signal:'UNRATED',label:'未觸發 30% 高波動警戒；不單靠波動率判定方向'};
 const {breadth=null,turnover=null}=summarizeMarket(market,date,verifiedMarketHash);
 return {date,close,ma20,ma60,ma20DeviationPct,hv20Pct,breadth,turnover,risk,
   institutional:verifyInstitutionalFacts(institutionalFacts,date)};
}
function riskDisplayRows(snapshot){
 const b=snapshot.breadth,t=snapshot.turnover,i=snapshot.institutional;
 return [
  ['大盤燈號',snapshot.risk.label],
  ['加權收盤',fmt.format(snapshot.close)+' 點｜較 MA20 '+(snapshot.ma20DeviationPct>0?'+':'')+fmt.format(snapshot.ma20DeviationPct)+'%'],
  ['20 日年化歷史波動率（HV20）',snapshot.hv20Pct.toFixed(1)+'%'+(snapshot.hv20Pct>=30?'｜高波動警戒':'')],
  ['均線位置','MA20 '+fmt.format(snapshot.ma20)+'｜MA60 '+fmt.format(snapshot.ma60)],
  ['市場廣度',b?b.scope+' '+b.up+' 漲／'+b.down+' 跌／'+b.flat+' 平；上漲占封存 '+b.denominator+' 檔的 '+b.percent.toFixed(1)+'%':'同日資料尚未核驗'],
  ['接近漲跌停（非官方鎖停）',b?'漲幅 ≥9.5%：'+b.nearLimitUp+' 檔；跌幅 ≥9.5%：'+b.nearLimitDown+' 檔':'同日資料尚未核驗'],
  ['成交值',t?t.scope+'合計 '+money(t.amount):'同日資料尚未核驗'],
  ['三大法人現貨',i?i.scope+' '+signedMoney(i.total)+'（外資 '+signedMoney(i.foreign)+'｜投信 '+signedMoney(i.trust)+'｜自營 '+signedMoney(i.dealer)+'）':'同日資料尚未核驗']
 ];
}
;return {latestRiskSession,buildRiskSnapshot,riskDisplayRows};})();
const validateMarket=(()=>{const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const SNAP_KEYS=['schemaVersion','tradeDate','tradeDateIso','marketCoverageReady','marketCalendar','rows','counts','officialSources','sourceMeta'];
async function hash(value){
 const subtle=globalThis.crypto?.subtle;
 if(!subtle)throw Error('瀏覽器缺少安全資料指紋驗證');
 return Array.from(new Uint8Array(await subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function verifyArchive(s,date){
 const compact=date.replaceAll('-',''),n=s?.counts;
 if(!day(date)||s?.tradeDateIso!==date||s.tradeDate!==compact||s.marketCoverageReady!==true||!Array.isArray(s.rows)||!n||n.twseRows<800||n.tpexRows<600||n.totalRows!==s.rows.length||n.totalRows!==n.twseRows+n.tpexRows)throw Error('封存日期或市場範圍不符');
 const map=new Map(),counts={TWSE:0,TPEX:0};
 for(const q of s.rows){
  if(!q||!(/^\d{4}$/.test(String(q.code)))||map.has(String(q.code))||!Object.hasOwn(counts,q.market)||String(q.quoteDate).replaceAll('-','')!==compact)throw Error('封存代號、市場或行情日期不符');
  map.set(String(q.code),q);counts[q.market]++;
 }
 if(counts.TWSE!==n.twseRows||counts.TPEX!==n.tpexRows)throw Error('封存市場筆數不符');
 const generated=Date.parse(s.generatedAt),close=Date.parse(date+'T13:30:00+08:00'),end=Date.parse(date+'T00:00:00+08:00')+86400000;
 if(!(generated>=close&&generated<end))throw Error('不是指定日盤後封存');
 for(const k of ['twseQuotes','tpexQuotes'])if(s.sourceMeta?.[k]?.status!==200||s.sourceMeta[k].finalDate!==compact)throw Error('官方來源日期未核對');
 const core=Object.fromEntries(SNAP_KEYS.map(k=>[k,s[k]])),fingerprint=await hash(core);
 if(fingerprint!==s.contentSha256)throw Error('封存快照指紋不一致');
 return {date,fingerprint,map};
}
;return verifyArchive;})();
const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const absent='🌡️ 台股多空情緒與波動率風險監控｜最近完成交易日資料尚未核驗。';
return Object.assign(async (raw,fetcher,now=new Date())=>{
 const command=String(raw??'').trim().normalize('NFKC');
 if(!/^(?:\/risk(?:@[a-zA-Z0-9_]+)?|風險|情緒波動)$/i.test(command))return undefined;
 if(typeof fetcher!=='function')return absent;
 const get=async(path,max)=>{
  try{
    const res=await fetcher(site+path,{redirect:'error',signal:AbortSignal.timeout(4000),headers:{Accept:'application/json'}});
    if(!res.ok)return null;
    if(Number(res.headers?.get('content-length'))>max)return null;
    const raw=await res.text();
    if(raw.length>max)return null;
    return JSON.parse(raw);
  }catch{return null;}
 };
 try{
  const index=await get('data/index/TAIEX.json',256000);
  const date=riskCore.latestRiskSession(index?.tradingCalendar,now);
  if(!/^20\d\d-\d\d-\d\d$/.test(date||'')||index?.tradingCalendar?.verified!==true||index.closeDate!==date)return absent;
  const [market,institutionalFacts]=await Promise.all([get('data/market/latest.json',5000000),get('data/market-risk-institutional/'+date+'.json',8192)]);
  const verifiedMarketHash=(await validateMarket(market,date).catch(()=>null))?.fingerprint??null;
  const snapshot=riskCore.buildRiskSnapshot({index,market,verifiedMarketHash,institutionalFacts,now});
  if(!snapshot||snapshot.date!==date)return absent;
  const rows=riskCore.riskDisplayRows(snapshot);
  if(!Array.isArray(rows)||!rows.length||rows.some(row=>!Array.isArray(row)||row.length!==2||row.some(x=>typeof x!=='string'||!x.trim())))return absent;
  return ['🌡️ 台股多空情緒與波動率風險監控｜'+date+' 盤後',...rows.map(([label,value])=>label+'：'+value),'波動率是歷史風險指標，不是方向預測、勝率或個人下單指令。'].join('\n');
 }catch{return absent;}
},{version});
})();
