import {calendarCovers} from './calendar-coverage.mjs';
// Post-close research watchlists derived from verified official daily snapshots.
// No change to any formal rankings, no inferred intraday or short-sale eligibility.
export const COURSE_SCHEMA='COURSE_DAILY_FILTERS_V1';
export const COURSE_WINDOW=25;
export const COURSE_DEFS=Object.freeze([
 {id:'PULLBACK_LONG',name:'回檔再轉強（多）',direction:'LONG',description:'10日均價高於20日均價、月線向上，回檔守住月線；今天收紅、收盤站上5日線及昨日最高價，成交量達昨量1.3倍或高於前5日均量。現有風險未通過、上影過長或過熱者先等。'},
 {id:'STALL_SHORT',name:'爆量三日未創高（空）',direction:'SHORT_RISK',description:'三個交易日前放量衝過前20日高點（量達前5日均量2倍），且收盤距月線達8%；之後三個完成交易日未再創高，今天收盤弱於爆量日並跌破5日均價。偏空風險，非放空指令。'}
]);
export const COURSE_NOTICE='日線教材延伸研究，非老師原始公式、正式推薦排名或即時買賣訊號；尚未驗證歷史勝率。空方濾網僅提醒避免追多，不代表可放空或可當沖。';
export const STRATEGY_NAMES=Object.freeze({1:'主升段（多）',2:'隔日現股當沖（多）',3:'強勢飆股（多）',4:'主力生命線成本（多）',5:'帶量突破月線（多）',6:'強化 MACD+（多）',7:'突破月季線（多）',8:'均線糾結突破（多）',9:'沙拉型態（多）',10:'10 日均線 N 字勾（多）',11:'橫盤蓄勢（多）',12:'強勢休息（多）',short:'隔日現股當沖（空）'});
const positive=x=>Number.isFinite(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const round=x=>Math.round(x*100)/100;
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const valid=q=>q&&q.volumeUnit==='shares'&&count(q.volume)&&q.volume>0&&['open','high','low','close'].every(k=>positive(q[k]))&&q.high>=Math.max(q.open,q.close)&&q.low<=Math.min(q.open,q.close)&&Number.isFinite(q.change);
const ma=(b,i,n)=>avg(b.slice(i-n+1,i+1).map(x=>x.close));
// Display-only: keep canonical names stable for archived receipts.
export const labelNumber=(n,fallback='')=>[5,8,11].includes(Number(n))?(STRATEGY_NAMES[n]||fallback).replace('（多）','（多-起漲）'):(STRATEGY_NAMES[n]||fallback);
export function evaluateCourseDaily(b,gate,{excluded=false,exReady=false}={}){
 if(!Array.isArray(b)||b.length!==COURSE_WINDOW||!b.every(valid)||b.slice(1).some((q,i)=>q.market!==b[i].market||q.code!==b[i].code||Math.abs(q.close-q.change-b[i].close)>.011))return null;
 const i=b.length-1,z=b[i],p=b[i-1],m20=ma(b,i,20),m5=ma(b,i,5),m10=ma(b,i,10),gap=(z.close/m20-1)*100,v5=avg(b.slice(i-5,i).map(q=>q.volume));
 if(z.volume<1e6||v5<1e6||gate?.swing?.pass!==true)return null;
 const range=z.high-z.low,closePosition=range>0?(z.close-z.low)/range:0;
 const priorPullback=b.slice(i-3,i).some((q,j)=>q.close<b[i-4+j].close);
 const stayed=b.slice(i-3,i).every((q,j)=>q.close>=ma(b,i-3+j,20));
 const bullish=z.close>=5&&m10>m20&&m20>ma(b,i-1,20)&&priorPullback&&stayed&&z.close>z.open&&z.close>m5&&z.close>p.high&&(z.volume>=p.volume*1.3||z.volume>v5);
 const out=[];
 if(bullish){
   const reasons=[];
   if(!exReady)reasons.push('官方特殊交易名單待核對');else if(excluded)reasons.push('官方注意或交易限制');
   if(gate.breakoutReviewV958?.status!=='CLEAR')reasons.push('原防假突破檢查尚未通過');
   if(gap>=10)reasons.push('收盤比20日均價高10%以上，先不追價');
   if(closePosition<.7)reasons.push('收盤未靠近當日高點');
   out.push({id:'PULLBACK_LONG',state:reasons.length?'WAIT':'OBSERVE',level:p.high,detail:'今天收盤站上昨日高點 '+p.high+' 元與5日均價 '+round(m5)+' 元；20日均價向上。',reasons});
 }
 const e=i-3,event=b[e],priorHigh=Math.max(...b.slice(e-20,e).map(q=>q.high)),vol=avg(b.slice(e-5,e).map(q=>q.volume)),eventGap=(event.close/ma(b,e,20)-1)*100;
 if(event.high>priorHigh&&event.volume>=2*vol&&eventGap>=8&&b.slice(e+1).every(q=>q.high<=event.high)&&z.close<event.close&&z.close<m5){
   out.push({id:'STALL_SHORT',state:'RISK',level:event.high,detail:'三日前高點 '+event.high+' 元後三日未創高；今天收盤跌破5日均價 '+round(m5)+' 元。爆量日量比 '+round(event.volume/vol)+' 倍。',reasons:['高檔量價轉弱，避免追多；並非現股放空資格確認']});
 }
 return out;
}
async function sha(x){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x))))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function verifyCourseFilters({board,market,calendar,index,liquidity,now=new Date()}={}){
 try{
 const {contentSha256,...p}=board??{};
 if(!hex(contentSha256)||await sha(p)!==contentSha256||p.schema!==COURSE_SCHEMA||
 !iso(p.asOf)||p.asOf!==market?.tradeDateIso||p.asOf!==calendar?.sourceSnapshotDate||p.asOf!==index?.closeDate||p.asOf!==liquidity?.date||
 index?.symbol!=='TAIEX'||index.completed!==true||index.tradingCalendar?.verified!==true||calendar.verified!==true||market.marketCoverageReady!==true||
 p.marketSha256!==market.contentSha256||p.marketSha256!==calendar.sourceSnapshotHash||p.marketSha256!==liquidity.snapshotHash||
 p.historyManifestHash!==liquidity.historyManifestHash||!hex(p.historyManifestHash)||p.universe!==market.rows?.length||
 !count(p.evaluated)||!count(p.dataPending)||!count(p.liquidityExcluded)||p.evaluated+p.dataPending+p.liquidityExcluded!==p.universe||
 JSON.stringify(p.definitions)!==JSON.stringify(COURSE_DEFS)||!Array.isArray(p.rows)||!Array.isArray(p.sourceDates)||p.sourceDates.length!==COURSE_WINDOW||
 !Array.isArray(calendar.dates)||JSON.stringify(p.sourceDates)!==JSON.stringify(calendar.dates.slice(-COURSE_WINDOW))||
 !p.sourceHashes||p.sourceDates.some((d,i)=>!iso(d)||(i&&d<=p.sourceDates[i-1]))||Object.keys(p.sourceHashes).length!==COURSE_WINDOW||p.sourceDates.some(d=>!hex(p.sourceHashes[d]))||p.sourceHashes[p.asOf]!==p.marketSha256)return null;
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 const today=parts.year+'-'+parts.month+'-'+parts.day, minute=+parts.hour*60+ +parts.minute,ds=index.tradingCalendar.dates;
 if(!calendarCovers(index.tradingCalendar,today)||!Array.isArray(ds)||ds.at(-1)<today||ds.some((d,i)=>!iso(d)||(i&&d<=ds[i-1]))||ds.filter(d=>d<today||d===today&&minute>=900).at(-1)!==p.asOf)return null;
 const {generatedAt,note,exclusionStatus,contentSha256:mh,...core}=market;if(await sha(core)!==mh)return null;
 const quotes=new Map(market.rows.map(q=>[q.code,q])),seen=new Set();if(quotes.size!==p.universe||market.counts?.totalRows!==p.universe)return null;
 const ex=market.exclusionStatus,exReady=ex?.ready===true&&ex.date===p.asOf&&[ex.twseCodes,ex.tpexCodes,ex.specialCodes].every(Array.isArray);
 const excluded=new Set(exReady?[...ex.twseCodes,...ex.tpexCodes,...ex.specialCodes]:[]);
 for(const r of p.rows){
 const q=quotes.get(r?.code),key=r?.code+'|'+r?.id,g=liquidity.records?.[r?.code];
 if(!q||!/^\d{4}$/.test(q.code)||q.quoteDate!==p.asOf.replaceAll('-','')||seen.has(key)||g?.swing?.pass!==true||g.market!==q.market||r.market!==q.market||r.name!==q.name||r.close!==q.close||!positive(r.level)||
 !COURSE_DEFS.some(d=>d.id===r.id)||!['WAIT','OBSERVE','RISK'].includes(r.state)||r.id==='STALL_SHORT'&&r.state!=='RISK'||r.id==='PULLBACK_LONG'&&r.state==='RISK'||
 typeof r.detail!=='string'||r.detail.length>220||!Array.isArray(r.reasons)||r.reasons.some(s=>typeof s!=='string'||s.length>100)||
 (r.state==='OBSERVE'&&(r.reasons.length||!exReady||excluded.has(q.code)||g.breakoutReviewV958?.status!=='CLEAR'))||(r.state!=='OBSERVE'&&!r.reasons.length))return null;
 seen.add(key);
 }
 return p;
 }catch{return null;}
}
export function courseText(board,limit=8){
 if(!board)return '教材多空濾網：最近完成交易日資料尚未核驗，不使用舊榜。';
 const lines=['教材多空濾網｜'+board.asOf+' 盤後研究','已核對 '+board.evaluated+'／'+board.universe+' 檔｜流動性排除 '+board.liquidityExcluded+'｜資料待核 '+board.dataPending];
 for(const def of COURSE_DEFS){const rs=board.rows.filter(r=>r.id===def.id);lines.push('',def.name+'｜'+rs.length+' 檔（依代號，非排名）',def.description);
 for(const r of rs.slice(0,limit))lines.push(r.code+' '+r.name+' '+r.close+' 元｜'+({OBSERVE:'偏多觀察',WAIT:'等待確認',RISK:'偏空風險'})[r.state]+'｜'+r.detail+(r.reasons.length?' '+r.reasons.join('；'):''));
 if(rs.length>limit)lines.push('其餘 '+(rs.length-limit)+' 檔請看網頁。');}
 lines.push('',COURSE_NOTICE);
 return lines.join('\n');
}
