import {verifiedExtensionCovers} from './calendar-coverage.mjs';
import * as legacy from './strategy-low-base-lifecycle-v929.js';
const verifyArchive=(...args)=>(legacy.default||globalThis.ShitouLowBaseLifecycleV929).verifyArchive(...args);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const SNAP_KEYS=['schemaVersion','tradeDate','tradeDateIso','marketCoverageReady','marketCalendar','rows','counts','officialSources','sourceMeta'];
async function hash(value){
 const subtle=globalThis.crypto?.subtle;
 if(!subtle)throw Error('瀏覽器缺少安全資料指紋驗證');
 return Array.from(new Uint8Array(await subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(x=>x.toString(16).padStart(2,'0')).join('');
}
// Match the historical verifier's exact checks except its upper capture-time bound.
// Recovery provenance and both completed-session checks are additional requirements below.
async function verifyLateCanonicalArchive(s,date){
 const compact=date.replaceAll('-',''),n=s?.counts;
 if(!day(date)||s?.tradeDateIso!==date||s.tradeDate!==compact||s.marketCoverageReady!==true||!Array.isArray(s.rows)||!n||n.twseRows<800||n.tpexRows<600||n.totalRows!==s.rows.length||n.totalRows!==n.twseRows+n.tpexRows)throw Error('封存日期或市場範圍不符');
 const map=new Map(),counts={TWSE:0,TPEX:0};
 for(const q of s.rows){
  if(!q||!(/^\d{4}$/.test(String(q.code)))||map.has(String(q.code))||!Object.hasOwn(counts,q.market)||String(q.quoteDate).replaceAll('-','')!==compact)throw Error('封存代號、市場或行情日期不符');
  map.set(String(q.code),q);counts[q.market]++;
 }
 if(counts.TWSE!==n.twseRows||counts.TPEX!==n.tpexRows)throw Error('封存市場筆數不符');
 const generated=Date.parse(s.generatedAt),close=Date.parse(date+'T13:30:00+08:00');
 if(!(generated>=close))throw Error('不是指定日盤後封存');
 for(const k of ['twseQuotes','tpexQuotes'])if(s.sourceMeta?.[k]?.status!==200||s.sourceMeta[k].finalDate!==compact)throw Error('官方來源日期未核對');
 const core=Object.fromEntries(SNAP_KEYS.map(k=>[k,s[k]])),fingerprint=await hash(core);
 if(fingerprint!==s.contentSha256)throw Error('封存快照指紋不一致');
 return {date,fingerprint,map};
}
function officialReceipt(receipt,exchange,compact){
 if(receipt?.status!==200||receipt.finalDate!==compact)return false;
 let u;try{u=new URL(receipt.finalUrl);}catch{return false;}
 if(u.protocol!=='https:'||u.username||u.password||u.hash)return false;
 const route=u.host+u.pathname;
 if(exchange==='twseQuotes'){
  return route==='openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL'||
   (route==='www.twse.com.tw/exchangeReport/MI_INDEX'&&u.searchParams.get('date')===compact);
 }
 return route==='www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes'||
  (['www.tpex.org.tw/www/zh-tw/afterTrading/otc','www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes'].includes(route)&&
   u.searchParams.get('date')===compact.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1/$2/$3'));
}
const taipeiClock=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function completedAt(calendar,timestamp){
 const p=Object.fromEntries(taipeiClock.formatToParts(timestamp).map(x=>[x.type,x.value]));
 const today=p.year+'-'+p.month+'-'+p.day,minute=Number(p.hour)*60+Number(p.minute);
 const source=calendar?.source;
 const historical='https://www.twse.com.tw/exchangeReport/FMTQIK';
 const dated='https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?date=20260101&response=json + https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?date=20270101&response=json';
 const trusted=source==='https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule'||
  (source===dated&&/^[a-f0-9]{64}$/.test(calendar.sourceSha256||'')&&calendar.historicalSource===historical);
 if(calendar?.verified!==true||!trusted||(!String(calendar.coverageYear).split('-').includes(p.year)&&!verifiedExtensionCovers(calendar,today))||
    !Array.isArray(calendar.dates)||calendar.dates.some((d,i)=>!day(d)||i>0&&d<=calendar.dates[i-1]))return null;
 return calendar.dates.filter(d=>d<today||d===today&&minute>=15*60).sort().at(-1);
}
// Opt-in for the current shared daytrade snapshot only. Historical callers stay
// on verifyArchive. Never change the captured timestamp or substitute an old rank.
export async function verifyCurrentArchive(s,date,{readText,now=new Date()}={}){
 if(!day(date))return verifyArchive(s,date);
 const generated=Date.parse(s?.generatedAt),end=Date.parse(date+'T00:00:00+08:00')+86400000;
 if(!(generated>=end))return verifyArchive(s,date);
 const invalid=()=>Error('跨日補抓缺少同日官方行情與交易日證明');
 if(typeof readText!=='function'||!Number.isFinite(+now)||generated>+now||s?.marketCalendar?.ready!==true)throw invalid();
 const compact=date.replaceAll('-','');
 if(!['twseQuotes','tpexQuotes'].every(k=>officialReceipt(s.sourceMeta?.[k],k,compact)))throw invalid();
 const proof=await verifyLateCanonicalArchive(s,date);
 let i,c,h;
 try{[i,c,h]=await Promise.all(['data/index/TAIEX.json','data/market/research-calendar.json','data/research/manifest.json'].map(async path=>JSON.parse(await readText(path))));}catch{throw invalid();}
 if(i?.completed!==true||i.closeDate!==date||
    completedAt(i.tradingCalendar,generated)!==date||completedAt(i.tradingCalendar,+now)!==date||
    c?.verified!==true||c.schema!=='TW_RESEARCH_SESSIONS_V1'||c.source!=='https://www.twse.com.tw/exchangeReport/FMTQIK'||c.sourceSnapshotDate!==date||c.sourceSnapshotHash!==proof.fingerprint||c.dates?.at(-1)!==date||
    h?.verified!==true||h.date!==date||h.snapshotContentSha256!==proof.fingerprint||h.universe!==s.rows.length)throw invalid();
 return proof;
}
