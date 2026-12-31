import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {loadLongHistory,verifiedLongHistoryRecord} from '../stock-long-history-v964.mjs';
const require=createRequire(import.meta.url),F=require('../research-v83/forecast-engine.js'),K=require('../kronos-future-core-v1.js');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const dateOk=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
const validBars=(b,dates,close)=>b.length>=60&&eq(b.map(x=>x.date),dates)&&b.every(F.validBar)&&b.at(-1)?.close===close;
export function comparableBars(source,dates,max=160){
 const actual=source.canonicalBars||source.dailySeries||[];
 const wanted=dates.slice(-max);
 const b=actual.slice(-wanted.length);
 return validBars(b,wanted,source.close)?b:null;
}
function internalDigest(o){const {contentSha256,...body}=o;return hex(contentSha256)&&sha(JSON.stringify(body))===contentSha256;}
export function validateCalendar(c,snapshotHash,asOf){
 check(c?.verified===true&&c.source==='https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule'&&c.historicalSource==='https://www.twse.com.tw/exchangeReport/FMTQIK'&&c.historicalSnapshotHash===snapshotHash&&hex(c.sourceSha256)&&Array.isArray(c.dates)&&c.dates.every((d,i)=>dateOk(d)&&(!i||d>c.dates[i-1]))&&c.dates.includes(asOf),'OFFICIAL_CALENDAR_PENDING');
 const targetDates=c.dates.filter(d=>d>asOf).slice(0,20);
 check(targetDates.length===20,'20_SESSION_CALENDAR_PENDING');
 for(const d of targetDates){if(d.slice(0,4)!==c.coverageYear){
 const e=c.nextYearEvidence;
 check(e?.year===d.slice(0,4)&&d>=e.start&&d<=e.end&&hex(e.twse?.sourceSha256)&&hex(e.tpex?.sourceSha256)&&e.twse.source==='https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule'&&/^https:\/\/dsp\.tpex\.org\.tw\//.test(e.tpex.source),'CROSS_YEAR_CALENDAR_PENDING');
 }}
 return targetDates;
}
export async function prepare(root='.',fallback,limit=0,pairedHistory=null){
 const read=(p)=>readFileSync(resolve(root,p),'utf8');
 const readArchive=(p)=>{
 const path=resolve(root,p);
 return readFileSync(existsSync(path)?path:resolve(fallback||root,p),'utf8');
 };
 const market=JSON.parse(read('data/market/latest.json')),asOf=market.tradeDateIso,snapshotHash=market.contentSha256;
 const manifestText=read('data/research/manifest.json'),manifest=JSON.parse(manifestText),historyManifestHash=sha(manifestText);
 check(dateOk(asOf)&&hex(snapshotHash)&&market.marketCoverageReady===true&&manifest.verified===true&&manifest.date===asOf&&manifest.snapshotContentSha256===snapshotHash&&Array.isArray(market.rows),'OFFICIAL_MARKET_PENDING');
 const longText=pairedHistory??read('data/long-history/latest.json'),long=JSON.parse(longText);
 check(long.schema==='LONG_HISTORY_V1'&&long.date===asOf&&long.snapshotHash===snapshotHash&&long.historyManifestHash===historyManifestHash&&internalDigest(long),'LONG_HISTORY_PENDING');
 const gate=JSON.parse(read('data/strategy-liquidity/latest.json'));
 check(gate.schema==='STRATEGY_LIQUIDITY_V957'&&gate.date===asOf&&gate.snapshotHash===snapshotHash&&gate.historyManifestHash===historyManifestHash&&internalDigest(gate),'LIQUIDITY_PROOF_PENDING');
 const calText=read('data/kronos/calendar.json'),targetDates=validateCalendar(JSON.parse(calText),snapshotHash,asOf);
 const source={schema:'shitou-timesfm-source-v1',asOf,snapshotHash,historyManifestHash,calendarSha256:sha(calText),longHistorySha256:sha(longText),indexArchiveSha256:null,targetDates};
 let kronosCatalog=null;try{kronosCatalog=JSON.parse(read('data/kronos-future/manifest.json'));}catch{}
 function kronos(raw,code,bars,market){
 try{
 const e=kronosCatalog?.instruments?.[code];
 if(kronosCatalog.asOf!==asOf||!eq(kronosCatalog.targetDates,targetDates)||!e||!eq(e.targetDates,targetDates)||e.asOf!==asOf||e.path!==(code==='TAIEX'?'TAIEX.json':'stocks/'+code+'.json'))return null;
 const txt=readArchive('data/kronos-future/'+e.path);if(sha(txt)!==e.sha256)return null;
 const k=JSON.parse(txt),window=F.inputWindow(raw.canonicalBars||raw.dailySeries).bars;
 const r=K.horizonDistributions(raw,k);
 if(r.state!=='READY'||k.symbol!==code||k.market!==market||!eq(k.targetDates,targetDates)||k.parameters.lookback!==window.length)return null;
 // Original Kronos calculation can exist on a different or unverified basis. Only
 // publish a side-by-side paired result when the entire exact input window is aligned.
 if(!eq(window,bars))return null;
 return {model:k.model.id,revision:k.model.revision,historySignature:k.historySignature,sha256:e.sha256,lookback:window.length,inputStart:window[0].date,inputEnd:asOf,sameWindow:true,horizons:r.rows.map(({horizon,date,p10,median,p90})=>({horizon,date,p10,median,p90}))};
 }catch{return null;}
 }
 const candidates=[],unavailable={};
 const base=(symbol,market,archiveSha256)=>({symbol,market,asOf,snapshotHash,historyManifestHash,archiveSha256});
 const add=(b,raw,bars)=>candidates.push({...b,close:raw.close,lookback:bars.length,inputStart:bars[0].date,inputEnd:asOf,historySignature:F.signature(bars),input:bars.map(x=>[x.date,x.close]),kronos:kronos(raw,b.symbol,bars,b.market)});
 try{
 const rawText=readArchive('data/index/TAIEX.json'),raw=JSON.parse(rawText);
 source.indexArchiveSha256=sha(rawText);
 const b=base('TAIEX','TWSE_INDEX',source.indexArchiveSha256);
 check(raw.completed===true&&raw.symbol==='TAIEX'&&raw.market==='TWSE_INDEX'&&raw.closeDate===asOf&&raw.priceAdjustment?.verified===true&&raw.priceAdjustment.basis==='OFFICIAL_INDEX_LEVEL'&&raw.dailySeriesMeta?.priceSource==='TWSE Official MI_5MINS_HIST'&&raw.tradingCalendar?.verified===true,'INDEX_DATA_PENDING');
 const dates=long.dates.slice(-Math.min(160,raw.dailySeries.length));
 const bars=comparableBars(raw,dates);
 check(bars&&eq(raw.tradingCalendar.dates.filter(d=>d>=bars[0].date&&d<=asOf),dates),'INDEX_CALENDAR_PENDING');
 add(b,raw,bars);
 }catch(e){unavailable.TAIEX={...base('TAIEX','TWSE_INDEX',source.indexArchiveSha256),reason:String(e.message)};}
 const rows=new Map(market.rows.map(r=>[r.code,r]));
 for(const [code,p] of Object.entries(manifest.stocks)){
 const b=base(code,p.market,p.sha256||null);
 const bad=reason=>{unavailable[code]={...b,reason};};
 if(!/^\d{4}$/.test(code)||!['TWSE','TPEX'].includes(p.market))continue;
 const q=gate.records?.[code],record=long.records?.[code],row=rows.get(code);
 if(q?.swing?.status!=='PASS'||q.swing.pass!==true||q.historySha256!==p.sha256||q.market!==p.market){bad('LIQUIDITY_NOT_VERIFIED_PASS');continue;}
 if(!record||record.state!=='ALIGNED'||record.verifiedSessions<60){bad(record?.stopReason||'COMPARABLE_HISTORY_BELOW_60');continue;}
 if(limit&&candidates.length>=limit){bad('NOT_IN_BOUNDED_PILOT');continue;}
 try{
 check(p.code===code&&p.path===asOf+'/'+code+'.json'&&hex(p.sha256)&&p.ready===true&&row?.market===p.market&&row.quoteDate===market.tradeDate,'ARCHIVE_NOT_READY');
 const rawText=readArchive('data/research/'+p.path);check(sha(rawText)===p.sha256,'ARCHIVE_HASH_MISMATCH');
 const raw=JSON.parse(rawText),proof={date:asOf,market:p.market,code,sha256:p.sha256};
 check(raw.close===row.close&&raw.stock===code&&raw.market===p.market&&raw.closeDate===asOf,'ARCHIVE_IDENTITY_MISMATCH');
 const verified=await loadLongHistory(async()=>longText,{raw,proof,snapshotHash,historyManifestHash});
 const v=verifiedLongHistoryRecord(verified,{raw,proof,snapshotHash});
 check(v&&v.verifiedSessions>=60,'LONG_HISTORY_RECORD_PENDING');
 const bars=comparableBars(raw,long.dates.slice(-Math.min(v.verifiedSessions,160)));
 check(bars,'COMPARABLE_BARS_PENDING');
 add(b,raw,bars);
 }catch(e){bad(String(e.message));}
 }
 check(candidates.length>0,'NO_VERIFIED_INPUTS');
 return {source,candidates,unavailable};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const output=process.argv[2]||'/tmp/timesfm-input.json';
 const result=await prepare('.',process.env.TIMESFM_ARCHIVE_FALLBACK,Number(process.env.TIMESFM_LIMIT||0));
 writeFileSync(output,JSON.stringify(result));
 console.log(JSON.stringify({asOf:result.source.asOf,ready:result.candidates.length,unavailable:Object.keys(result.unavailable).length,paired:result.candidates.filter(x=>x.kronos).length,source:result.source}));
}
