import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {loadLongHistory,verifiedLongHistoryRecord} from '../stock-long-history-v964.mjs';
const require=createRequire(import.meta.url),K=require('../kronos-future-core-v1.js'),F=require('../research-v83/forecast-engine.js');
const sha=x=>createHash('sha256').update(x).digest('hex');
const fallback=process.env.TIMESFM_ARCHIVE_FALLBACK||'.';
const read=p=>readFileSync(existsSync(p)?p:resolve(fallback,p),'utf8'),j=p=>JSON.parse(read(p)),add=(r,k)=>r[k]=(r[k]||0)+1;
const catalog=j('data/kronos-future/manifest.json'),official=j('data/research/manifest.json'),long=j('data/long-history/latest.json');
const tm=j('data/timesfm/manifest.json'),longText=read('data/long-history/latest.json'),snapshotHash=tm.snapshotHash,historyManifestHash=sha(read('data/research/manifest.json'));
const report={asOf:catalog.asOf,sourceCount:catalog.sourceCount,kronosCatalogReady:Object.keys(catalog.instruments).length,kronosCatalogUnavailable:Object.keys(catalog.unavailable).length,originalKronos:{},originalUnavailable:{},timesfmUnavailable:{},timesfmReady:tm.readyCount,existingPair:tm.pairedCount};
for(const entry of Object.values(catalog.unavailable)){
 const reason=typeof entry==='string'?entry:entry.reason;
 add(report.originalUnavailable,/最近連續有效日線只有|歷史|資料不足/.test(reason)?'HISTORY_PENDING':/價格基準|除權息/.test(reason)?'PRICE_BASIS_PENDING':/缺值|非正|回傳/.test(reason)?'MODEL_OUTPUT_PENDING':'OTHER_PENDING');
}
for(const [code,r] of Object.entries(catalog.instruments)){
 try{
 const p=code==='TAIEX'?null:official.stocks[code],srcPath=p?'data/research/'+p.path:'data/index/TAIEX.json';
 const a=read(srcPath),b=read('data/kronos-future/'+r.path),f=JSON.parse(b);
 if(sha(b)!==r.sha256){add(report.originalKronos,'MODEL_SHA_MISMATCH');continue;}
 if(p&&sha(a)!==p.sha256){add(report.originalKronos,'OFFICIAL_ARCHIVE_SHA_MISMATCH');continue;}
 const source=JSON.parse(a),checked=K.evaluate(source,f);
 if(checked.state!=='READY'){add(report.originalKronos,'LEGACY_VALIDATION_PENDING');continue;}
 if(code==='TAIEX'){add(report.originalKronos,'LEGACY_READY_OFFICIAL_INDEX_WINDOW');continue;}
 if(long.records[code]?.verifiedSessions>=checked.modelBars&&long.records[code]?.state==='ALIGNED'){
  const proof={date:catalog.asOf,market:p.market,code,sha256:p.sha256};
  const vctx=await loadLongHistory(async()=>longText,{raw:source,proof,snapshotHash,historyManifestHash});
  const verified=verifiedLongHistoryRecord(vctx,{raw:source,proof,snapshotHash});
  const bars=F.inputWindow(source.canonicalBars||source.dailySeries).bars;
  if(verified&&verified.verifiedSessions>=bars.length&&JSON.stringify(long.dates.slice(-bars.length))===JSON.stringify(bars.map(b=>b.date))){
   add(report.originalKronos,'LEGACY_READY_ACTION_WINDOW_VERIFIED');continue;
  }
 }
 add(report.originalKronos,'LEGACY_READY_BUT_ACTION_WINDOW_NOT_FULLY_COVERED');
 }catch(e){add(report.originalKronos,'READ_PENDING');}
}
for(const c of ['TAIEX',...Object.keys(official.stocks)]){
 const r=j('data/timesfm/receipts/'+c+'.json');
 if(r.state==='UNAVAILABLE')add(report.timesfmUnavailable,r.reason);
}
console.log(JSON.stringify(report,null,2));
