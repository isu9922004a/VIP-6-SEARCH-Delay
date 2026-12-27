import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {loadLongHistory,verifiedLongHistoryRecord} from '../stock-long-history-v964.mjs';
const require=createRequire(import.meta.url),F=require('../research-v83/forecast-engine.js');
const read=p=>readFileSync(existsSync(p)?p:resolve(process.env.TIMESFM_ARCHIVE_FALLBACK||'.',p));
const sha=(algorithm,b)=>createHash(algorithm).update(b).digest('hex');
const m=JSON.parse(execFileSync('git',['show','HEAD:data/kronos/manifest.json'])),official=JSON.parse(read('data/research/manifest.json'));
const ids=new Map(execFileSync('git',['ls-tree','-r','HEAD','data/kronos/stocks','data/kronos/TAIEX.json'],{encoding:'utf8'}).trim().split('\n').map(l=>{const [a,p]=l.split('\t');return[p,a.split(' ')[2]];}));
const longText=read('data/long-history/latest.json').toString('utf8'),long=JSON.parse(longText),tm=JSON.parse(read('data/timesfm/manifest.json'));
const count={},actionWindow={};const add=k=>count[k]=(count[k]||0)+1,addWindow=k=>actionWindow[k]=(actionWindow[k]||0)+1;
for(const c of [...Object.keys(m.stocks),'TAIEX']){
 try{
 const p=c==='TAIEX'?'data/kronos/TAIEX.json':'data/kronos/stocks/'+c+'.json',b=read(p);
 if(sha('sha1',Buffer.concat([Buffer.from('blob '+b.length+'\0'),b]))!==ids.get(p)){add('MAIN_BLOB_MISMATCH');continue;}
 const a=c==='TAIEX'?null:official.stocks[c],raw=read(c==='TAIEX'?'data/index/TAIEX.json':'data/research/'+a.path);
 if(a&&sha('sha256',raw)!==a.sha256){add('ARCHIVE_SHA_MISMATCH');continue;}
 const src=JSON.parse(raw),forecast=JSON.parse(b),bars=F.inputWindow(src.canonicalBars||src.dailySeries).bars;
 const f=F.evaluate({symbol:c,market:c==='TAIEX'?'TWSE_INDEX':src.market,asOf:src.closeDate,bars},forecast);
 if(f.state==='MODEL_SAMPLE'){
   add(f.executionVerified?'MODEL_SAMPLE_RECEIPT_CHECKED':'MODEL_SAMPLE_LEGACY_ONLY');
   if(c==='TAIEX'){addWindow('OFFICIAL_INDEX_WINDOW');continue;}
   if(long.records[c]?.verifiedSessions>=bars.length&&long.records[c]?.state==='ALIGNED'){
    const proof={date:m.asOf,market:a.market,code:c,sha256:a.sha256};
    const vctx=await loadLongHistory(async()=>longText,{raw:src,proof,snapshotHash:tm.snapshotHash,historyManifestHash:tm.historyManifestHash});
    const v=verifiedLongHistoryRecord(vctx,{raw:src,proof,snapshotHash:tm.snapshotHash});
    if(v&&v.verifiedSessions>=bars.length&&JSON.stringify(long.dates.slice(-bars.length))===JSON.stringify(bars.map(b=>b.date))){addWindow('ACTION_WINDOW_VERIFIED');continue;}
   }
   addWindow('ACTION_WINDOW_NOT_FULLY_COVERED');
 }else add('UNAVAILABLE:'+f.reason);
 }catch(e){add('READ_PENDING');}
}
console.log(JSON.stringify({asOf:m.asOf,targetDate:m.targetDate,stockCatalog:Object.keys(m.stocks).length,index:1,offCatalogStocks:Object.keys(official.stocks).length-Object.keys(m.stocks).length,report:count,actionWindow},null,2));
