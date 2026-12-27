// Independent V9.64 daily historical context. Does not modify the 160-session
// strategy research archive, PRICE_WINDOW_V1, scores, candidates or risk gates.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import history from '../research-official-history-v1.js';
import {checkedQuotes} from './build-price-check.mjs';
import {sourceUrl} from './build-official-research-history.mjs';
import {extractTwseMiIndexRows,extractTpexDailyQuoteRows,normalizeQuote} from './update-market-snapshot.mjs';
import {exRightsSource,parseExRights,exRightsSchema,queryExRightsWindow} from './v935-chips-ex-rights.mjs';
import {parseMonth} from './update-research-calendar.mjs';
import {directionMacd} from '../stock-direction-v963.mjs';
const boards=['TWSE','TPEX'],sha=b=>createHash('sha256').update(b).digest('hex');
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const finite=Number.isFinite,positive=x=>finite(x)&&x>0,units=x=>Math.round(x*10000),round=(n,d=4)=>Number(n.toFixed(d));
const hex=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const BASE='https://www.twse.com.tw/exchangeReport/FMTQIK';

export function parseReferenceDay(bytes,market,date){
 assert.ok(day(date)&&boards.includes(market));
 const doc=JSON.parse(bytes),key=date.replaceAll('-','');
 assert.match(String(doc.stat??doc.status??''),/^ok$/i,'Official response status not OK');
 const rows=(market==='TWSE'?extractTwseMiIndexRows:extractTpexDailyQuoteRows)(doc,key);
 assert.ok(rows.length>=(market==='TWSE'?800:600),'Official dated rows insufficient');
 const map=new Map();
 for(const raw of rows){
  // Explicit exchange change and sign. A blank, dash-placeholder, or
  // special ex-rights marker is never silently converted into a zero move.
  const value=String(market==='TWSE'?raw['漲跌價差']??'':raw['漲跌']??'').replaceAll(',','').trim().replace(/[＋]/g,'+').replace(/[−－]/g,'-');
  if(!/^[+-]?\d+(?:\.\d+)?$/.test(value))continue;
  if(market==='TWSE'){
   const sign=String(raw['漲跌(+/-)']??raw['漲跌(+／-)']??'').replace(/<[^>]*>/g,'').trim().replace(/[＋]/g,'+').replace(/[−－]/g,'-');
   if(!['+','-',''].includes(sign)||sign===''&&Number(value)!==0)continue;
  }
  const q=normalizeQuote(raw,market,key,new Map());
  if(!q||!/^\d{4}$/.test(q.code)||!positive(q.volume)||!['open','high','low','close'].every(k=>positive(q[k]))||q.high<Math.max(q.open,q.close)||q.low>Math.min(q.open,q.close)||q.high<q.low||!finite(q.change)||!positive(q.close-q.change))continue;
  assert.ok(!map.has(q.code),'Duplicate official security');
  map.set(q.code,{date,open:q.open,high:q.high,low:q.low,close:q.close,reference:round(q.close-q.change),volume:q.volume});
 }
 // An apparent zero-change (blank/X) is not a prior-close receipt; finite
 // explicit exchange changes only. If a feed changed scope, reject the day.
 assert.ok(map.size>=(market==='TWSE'?800:600),'Valid reference-price rows insufficient');
 return {market,date,url:sourceUrl(market,date),sha256:sha(bytes),rows:map};
}

async function rawCache(url,file,parse,{cacheOnly=false,fetcher=fetch}={}){
 try{const bytes=await readFile(file);return parse(bytes);}catch{}
 if(cacheOnly)throw Error('no valid cached source '+url);
 for(let attempt=1;attempt<=2;attempt++)try{
  const response=await fetcher(url,{redirect:'error',headers:{Accept:'application/json','User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(25000)});
  assert.ok(response.ok&&(!response.url||response.url===url),'Official source HTTP/redirect '+response.status);
  const b=Buffer.from(await response.arrayBuffer());assert.ok(b.length>0&&b.length<20_000_000,'Invalid source length');
  const result=parse(b);await writeFile(file+'.tmp',b);await rename(file+'.tmp',file);return result;
 }catch(e){if(attempt===2)throw e;await new Promise(r=>setTimeout(r,1200));}
}
const monthBefore=m=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7))-2,1)).toISOString().slice(0,7);
const monthKey=d=>d.slice(0,7);
function verifiedMonth(x){
 return x?.status==='OK'&&/^\d{4}-\d{2}$/.test(x.month)&&hex(x.sha256)&&x.source===BASE+'?response=json&date='+x.month.replace('-','')+'01'&&
  Array.isArray(x.dates)&&x.dates.length&&x.dates.every((d,i)=>day(d)&&d.startsWith(x.month+'-')&&(!i||d>x.dates[i-1]));
}
export async function completeCalendar(cal,market,{cacheDir,cacheOnly,fetcher,maxSessions=252}){
 assert.equal(cal.schema,'TW_RESEARCH_SESSIONS_V1');assert.equal(cal.verified,true);assert.equal(cal.sourceSnapshotHash,market.contentSha256);
 assert.equal(cal.sourceSnapshotDate,market.tradeDateIso);assert.equal(cal.dates.at(-1),market.tradeDateIso);
 assert.ok(cal.months?.length&&cal.months.every(verifiedMonth));
 assert.deepEqual(cal.months.flatMap(x=>x.dates.filter(d=>d<=market.tradeDateIso)),cal.dates);
 let months=cal.months.slice(),dates=cal.dates.slice();
 while(dates.length<maxSessions&&months.length<18){
  const prior=monthBefore(months[0].month),url=BASE+'?response=json&date='+prior.replace('-','')+'01';
  try{
   const m=await rawCache(url,resolve(cacheDir,'FMTQIK-'+prior+'.json'),b=>parseMonth(JSON.parse(b),prior,b),{cacheOnly,fetcher});
   assert.ok(verifiedMonth(m));months.unshift(m);dates=[...m.dates,...dates];
  }catch(e){console.warn('LONG_CALENDAR_PENDING',prior,e.message);break;}
 }
 dates=dates.slice(-maxSessions);
 return {dates,calendarReceipts:months.filter(x=>x.dates.some(d=>dates.includes(d)))};
}
function groupsByMonth(dates){
 const out=[];for(const d of dates){const g=out.at(-1);if(g?.[0].slice(0,7)===d.slice(0,7))g.push(d);else out.push([d]);}
 return out;
}
function actionReceipt(bytes,market,start,end){
 const rows=parseExRights(JSON.parse(bytes),market,start,end);
 const r={schema:exRightsSchema,market,start,end,url:exRightsSource(market,start,end),sha256:sha(bytes),count:rows.length,rows};
 assert.ok(queryExRightsWindow(r,{market,code:'2330',dates:[start,end].filter((x,i,a)=>a.indexOf(x)===i)}));
 return r;
}
async function pool(tasks,fn,n=3){
 let at=0,done=0;
 const output=new Map();
 async function worker(){while(at<tasks.length){const t=tasks[at++];try{output.set(t.key,await fn(t));}
 catch(e){console.warn('LONG_SOURCE_PENDING',t.key,e.message);}done++;if(done%25===0)console.log('LONG_SOURCE',done+'/'+tasks.length,'ok',output.size);}}
 await Promise.all(Array.from({length:n},worker));return output;
}
const compare=(a,b)=>a&&b&&['open','high','low','close'].every(k=>units(a[k])===units(b[k]));
// Walk backward and keep only a fully comparable suffix. Reject the first
// bar of a reference reset; it is never counted as an ordinary trading day.
export function comparableSuffix({dates,market,code,days,ledgers,report,current}){
 if(!report||report.market!==market||report.stock!==code||!current||report.close!==current.close||
   !['COMMON','COMMON_STOCK','ORDINARY'].includes(report.securityType)||report.suspended||report.completed!==true||report.isComplete!==true||
   report.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC')return {bars:[],stopReason:'REPORT'};
 const raw=report.canonicalBars;
 if(!Array.isArray(raw)||!raw.length||raw.at(-1).date!==dates.at(-1)||!compare(raw.at(-1),current))return {bars:[],stopReason:'REPORT'};
 const byRaw=new Map(raw.map(b=>[b.date,b]));
 const sourceEvidence=report.officialArchiveEvidence?.sourceDays??[];
 const sourcesByDate=new Map(sourceEvidence.map(e=>[e.date,e]));
 if(byRaw.size!==raw.length||sourcesByDate.size!==sourceEvidence.length||
    raw.some(b=>{const e=sourcesByDate.get(b.date);return !hex(e?.sourceSha256)||e.source!==sourceUrl(market,b.date)}))return {bars:[],stopReason:'REPORT'};
 const receiptByDate=new Map(),actions=new Set();
 for(const ld of ledgers){
  assert.ok(ld.market===market&&hex(ld.sha256));
  for(const d of dates.filter(d=>d>=ld.start&&d<=ld.end))receiptByDate.set(d,receiptByDate.has(d)?false:true);
  for(const [d,c]of ld.rows)if(c===code)actions.add(d);
 }
 const observed=report.corporateActions??[];
 if(!Array.isArray(observed)||observed.some(e=>!day(e?.date)))return {bars:[],stopReason:'ACTION'};
 const result=[];let stopReason='FULL';
 for(let i=dates.length-1;i>=0;i--){
  const d=dates[i],r=days.get(market+'-'+d)?.rows.get(code);
  if(!receiptByDate.get(d)){stopReason='ACTION_PENDING';break;}
  if(actions.has(d)||observed.some(e=>e.date===d)){stopReason='EX_RIGHTS';break;}
  if(!r||!positive(r.volume)){stopReason='QUOTE';break;}
  if(i===dates.length-1&&!compare(r,current)){stopReason='LATEST';break;}
  if(d>=raw[0].date&&!compare(r,byRaw.get(d))){stopReason='REPORT_MISMATCH';break;}
  const newer=result.at(-1);
  if(newer&&units(newer.reference)!==units(r.close)){
   result.pop();stopReason='REFERENCE_RESET';break;
  }
  result.push(r);
 }
 const bars=result.reverse();
 // Independent official re-queries can change non-price response fields.
 // Require exact OHLC agreement on every overlapping sealed report date;
 // record how many byte receipts also match (do not claim identical bytes).
 const overlap=bars.filter(b=>byRaw.has(b.date)),sameSourceBytes=overlap.filter(b=>
   sourcesByDate.get(b.date)?.sourceSha256===days.get(market+'-'+b.date)?.sha256).length;
 return {bars,stopReason,reportOverlap:overlap.length,sameSourceBytes};
}
const mean=a=>a.reduce((s,n)=>s+n,0)/a.length;
const median=a=>{const z=[...a].sort((x,y)=>x-y),i=Math.floor(z.length/2);return z.length%2?z[i]:(z[i-1]+z[i])/2;};
export function computeMetrics(bars){
 const n=bars.length,close=bars.at(-1)?.close,high252=n===252?Math.max(...bars.map(b=>b.high)):null;
 const returns={};for(const k of [20,60,120])if(n>=k+1)returns[k]=(close/bars[n-k-1].close-1)*100;
 return {macd:n>=60?directionMacd(bars.slice(-120)):null,ma60:n>=60?round(mean(bars.slice(-60).map(b=>b.close))):null,
  high252,distanceHighPct:high252===null?null:round((1-close/high252)*100),returns};
}
export function attachComparisons(records,rows,returns){
 // Relative strength is price-return percentile in the SAME exchange's
 // comparable cohort; never IBD proprietary scoring or "market" when missing.
 for(const market of boards){
  const members=rows.filter(q=>q.market===market&&!/^91/.test(q.code));
  for(const period of [20,60,120]){
   const list=members.map(q=>[q.code,returns[q.code]?.[period]]).filter(x=>finite(x[1])).sort((a,b)=>a[1]-b[1]);
   if(list.length<2)continue;
   for(let i=0;i<list.length;){let j=i+1;while(j<list.length&&Math.abs(list[j][1]-list[i][1])<1e-9)j++;
    const p=round(100*((i+j-1)/2)/(list.length-1),2);
    for(let k=i;k<j;k++)records[list[k][0]]['rs'+period]={percentile:p,cohort:list.length,universe:members.length,returnPct:round(list[k][1])};
    i=j;
   }
  }
  const groups=new Map();
  for(const q of members){
   if(!/^\d{2}$/.test(q.industryCode)||typeof q.industryName!=='string'||!q.industryName||!finite(q.pct)||!positive(q.volume))continue;
   if(!groups.has(q.industryCode))groups.set(q.industryCode,[]);
   groups.get(q.industryCode).push(q);
  }
  const sectorRows=[];
  for(const [industryCode,g] of groups){
   if(!g.every(q=>q.industryName===g[0].industryName))continue;
   const advance=g.filter(q=>q.pct>0).length,valid=g.map(q=>returns[q.code]).filter(r=>finite(r?.[20])&&finite(r?.[60]));
   const sector={industryCode,name:g[0].industryName,cohort:g.length,advancing:advance,breadthPct:round(100*advance/g.length),
    rs20Pct:valid.length>=8?round(median(valid.map(r=>r[20]))):null,rs60Pct:valid.length>=8?round(median(valid.map(r=>r[60]))):null,
    rs60Cohort:valid.length,rank20:null,rank60:null,rankCohort:0};
   sectorRows.push(sector);
   for(const q of g)records[q.code].sector=sector;
  }
  const eligible=sectorRows.filter(s=>s.rs60Pct!==null&&s.rs20Pct!==null);
  for(const s of eligible){
   s.rank20=1+eligible.filter(x=>x.rs20Pct>s.rs20Pct).length;
   s.rank60=1+eligible.filter(x=>x.rs60Pct>s.rs60Pct).length;
   s.rankCohort=eligible.length;
  }
 }
}
export async function build(root='data',{cacheDir=process.env.V964_REFERENCE_CACHE||'/tmp/v964-reference',cacheOnly=process.env.V964_CACHE_ONLY==='1',fetcher=fetch,maxSessions=252}={}){
 assert.ok(Number.isInteger(maxSessions)&&maxSessions>=60&&maxSessions<=252);
 await mkdir(cacheDir,{recursive:true});
 const read=p=>readFile(resolve(root,p));
 const market=JSON.parse(await read('market/latest.json')),date=market.tradeDateIso,current=checkedQuotes(market,date);
 const manifestBytes=await read('research/manifest.json'),manifest=history.inspectManifest(JSON.parse(manifestBytes),date);
 assert.equal(manifest.snapshotContentSha256,market.contentSha256);assert.equal(manifest.universe,market.rows.length);
 const cal=JSON.parse(await read('market/research-calendar.json'));
 const {dates,calendarReceipts}=await completeCalendar(cal,market,{cacheDir,cacheOnly,fetcher,maxSessions});
 const ledgerTasks=groupsByMonth(dates).reverse().flatMap(g=>boards.map(market=>({market,start:g[0],end:g.at(-1),key:market+'-EX-'+g[0]+'-'+g.at(-1)})));
 const ledgerMap=await pool(ledgerTasks,t=>rawCache(exRightsSource(t.market,t.start,t.end),resolve(cacheDir,t.key+'.json'),b=>actionReceipt(b,t.market,t.start,t.end),{cacheOnly,fetcher}),2);
 const sources=Object.fromEntries(boards.map(m=>[m,[...ledgerMap.values()].filter(x=>x.market===m).sort((a,b)=>a.start.localeCompare(b.start))]));
 const dayTasks=dates.slice().reverse().flatMap(date=>boards.map(market=>({market,date,key:market+'-'+date})));
 const days=await pool(dayTasks,t=>rawCache(sourceUrl(t.market,t.date),resolve(cacheDir,t.key+'.json'),b=>parseReferenceDay(b,t.market,t.date),{cacheOnly,fetcher}),3);
 const dailyHashes=[...days.values()].map(({rows,...d})=>d).sort((a,b)=>a.date.localeCompare(b.date)||a.market.localeCompare(b.market));
 const records={},returns={},counts={macd:0,ma60:0,high252:0,rs20:0,rs60:0,rs120:0,sector:0,window120:0};
 for(const {code,market:board}of market.rows){
  const e=manifest.stocks[code],q=current.get(code);
  assert.ok(/^\d{4}$/.test(code)&&e.code===code&&e.path===date+'/'+code+'.json'&&e.market===board&&hex(e.sha256));
  const bytes=await read('research/'+e.path);assert.equal(sha(bytes),e.sha256);
  let report=null;if(e.ready)report=history.inspectReport(JSON.parse(bytes),manifest,code);
  const {bars,stopReason,reportOverlap=0,sameSourceBytes=0}=comparableSuffix({dates,market:board,code,days,ledgers:sources[board],report,current:q});
  const n=bars.length,{returns:ret,...metrics}=computeMetrics(bars);
  records[code]={market:board,sha256:e.sha256,close:q.close,state:n>=60?'ALIGNED':'PENDING',verifiedSessions:n,firstDate:bars[0]?.date??null,stopReason,reportOverlap,sameSourceBytes,...metrics,
   rs20:null,rs60:null,rs120:null,sector:null};
  returns[code]=ret;if(n>=120)counts.window120++;
 }
 attachComparisons(records,market.rows,returns);
 for(const r of Object.values(records))for(const key of ['macd','ma60','high252','rs20','rs60','rs120','sector'])if(r[key]!==null)counts[key]++;
 const payload={schema:'LONG_HISTORY_V1',date,snapshotHash:market.contentSha256,historyManifestHash:sha(manifestBytes),
  dates,calendarReceipts,dailyHashes,sources,counts,records};
 return {...payload,contentSha256:sha(JSON.stringify(payload))};
}
// Browser may keep the canonical audit file. A cold Worker fetches exactly
// one self-contained market/prefix shard, with no fallback to the monolith.
export function makeLongHistoryShards(full){
 const {contentSha256,...body}=full;
 assert.equal(body.schema,'LONG_HISTORY_V1');assert.equal(sha(JSON.stringify(body)),contentSha256);
 const output=new Map(),seen=new Set();
 for(const market of boards)for(const prefix of '123456789'){
  const records=Object.fromEntries(Object.entries(full.records).filter(([code,r])=>code[0]===prefix&&r.market===market));
  const p={schema:'LONG_HISTORY_SHARD_V1',date:full.date,snapshotHash:full.snapshotHash,historyManifestHash:full.historyManifestHash,
   dates:full.dates,calendarReceipts:full.calendarReceipts,
   dailyHashes:full.dailyHashes.filter(r=>r.market===market),sources:{[market]:full.sources[market]},
   counts:full.counts,records,rootContentSha256:contentSha256,shard:{market,prefix}};
  for(const [code,r] of Object.entries(records)){assert.ok(!seen.has(code));assert.deepEqual(r,full.records[code]);seen.add(code);}
  output.set(market+'-'+prefix+'.json',{...p,contentSha256:sha(JSON.stringify(p))});
 }
 assert.equal(seen.size,Object.keys(full.records).length,'Every record must belong to exactly one ordinary-stock market/prefix shard');
 return output;
}
export async function writeLongHistoryShards(root,p){
 const dir=resolve(root,'long-history/shards'),shards=makeLongHistoryShards(p);
 await mkdir(dir,{recursive:true});
 let max=0;
 for(const [name,doc] of shards){
  const bytes=JSON.stringify(doc)+'\n',out=resolve(dir,name);
  max=Math.max(max,Buffer.byteLength(bytes));
  await writeFile(out+'.tmp',bytes);await rename(out+'.tmp',out);
  const {contentSha256,...body}=JSON.parse(await readFile(out));
  assert.equal(sha(JSON.stringify(body)),contentSha256);assert.equal(body.rootContentSha256,p.contentSha256);
  assert.deepEqual(body.records,doc.records);
 }
 console.log('LONG_SHARDS verified',shards.size,'max bytes',max);
 return {files:shards.size,max};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const root=process.argv[2]||'data',out=resolve(root,'long-history/latest.json'),p=await build(root);
 await writeLongHistoryShards(root,p);
 await mkdir(dirname(out),{recursive:true});await writeFile(out+'.tmp',JSON.stringify(p)+'\n');await rename(out+'.tmp',out);
 console.log('LONG_HISTORY',p.date,p.dates.length,p.dailyHashes.length,p.counts,'3042',p.records['3042'],'5388',p.records['5388']);
}
