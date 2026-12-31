import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {historyOnlyExpanded} from '../forecast-history-proof.mjs';
import {validateCalendar} from './prepare.mjs';
import {assertForecastDeadline,forecastGeneratedInTime} from '../forecast-deadline.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),hex=x=>/^[a-f0-9]{64}$/.test(x??'');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const check=(x,m)=>{if(!x)throw Error(m)};
const read=p=>readFileSync(p,'utf8');
const lock=JSON.parse(read(new URL('./model-lock.json',import.meta.url)));
export function verifySources(source,root='.',now=new Date()){
 return verifyOfficialSources(source,root,now,false);
}
// Only a paired model can replay the exact published TimesFM input. A new
// TimesFM publication must still match the latest official files byte for byte.
export function verifyPairedSources(source,root='.',now=new Date()){
 return verifyOfficialSources(source,root,now,true);
}
function verifyOfficialSources(source,root,now,paired){
 const r=p=>read(resolve(root,p));
 const m=JSON.parse(r('data/market/latest.json')),manifest=r('data/research/manifest.json'),calendar=r('data/kronos/calendar.json');
 const latest=r('data/long-history/latest.json');
 let input=latest;
 if(paired&&sha(latest)!==source.longHistorySha256){
  check(/^\d{4}-\d{2}-\d{2}$/.test(source.asOf),'Invalid session');
  const ledger=JSON.parse(r('data/timesfm/ledger/'+source.asOf+'.json'));
  check(ledger.schema==='shitou-timesfm-ledger-v1'&&eq(ledger.source,source)&&
    forecastGeneratedInTime(source.asOf,source.targetDates[0],ledger.generatedAt),'Missing dated input proof');
  input=r('data/timesfm/long-history.json');
  const old=JSON.parse(input),current=JSON.parse(latest);
  for(const {contentSha256,...p} of [old,current]){
   check(p.schema==='LONG_HISTORY_V1'&&p.date===source.asOf&&p.snapshotHash===source.snapshotHash&&
     p.historyManifestHash===source.historyManifestHash&&sha(JSON.stringify(p))===contentSha256,'Long history receipt mismatch');
  }
  check(historyOnlyExpanded(old,current),'Historical evidence changed; refusing paired publication');
 }
 check(m.tradeDateIso===source.asOf&&m.contentSha256===source.snapshotHash&&sha(manifest)===source.historyManifestHash&&sha(calendar)===source.calendarSha256&&sha(input)===source.longHistorySha256&&sha(r('data/index/TAIEX.json'))===source.indexArchiveSha256,'Official source changed; refusing stale publication');
 check(eq(validateCalendar(JSON.parse(calendar),source.snapshotHash,source.asOf),source.targetDates),'Calendar changed');
 // The first target session must not have begun; never back-date a new forecast.
 assertForecastDeadline(source.targetDates[0],now);
 return input;
}
export function verifyPublication(dir,root='.',checkSources=true){
 const r=p=>read(resolve(dir,p)),source=JSON.parse(r('source.json')),m=JSON.parse(r('manifest.json'));
 const ledger=JSON.parse(r('ledger/'+source.asOf+'.json'));
 if(checkSources)verifySources(source,root);
 check(source.schema==='shitou-timesfm-source-v1'&&m.schema==='shitou-timesfm-manifest-v1'&&m.asOf===source.asOf&&m.snapshotHash===source.snapshotHash&&m.historyManifestHash===source.historyManifestHash&&m.performanceValidated===false&&m.tradeAllowed===false,'Manifest mismatch');
 check(forecastGeneratedInTime(source.asOf,source.targetDates[0],ledger.generatedAt),'Ledger was not generated before pre-open');
 check(ledger.schema==='shitou-timesfm-ledger-v1'&&eq(ledger.source,source)&&ledger.performanceValidated===false&&ledger.tradeAllowed===false,'Ledger mismatch');
 const receipts=readdirSync(resolve(dir,'receipts')).filter(f=>f.endsWith('.json'));
 check(receipts.length===m.sourceCount&&m.readyCount+m.unavailableCount===m.sourceCount,'Receipt coverage mismatch');
 let ready=0,paired=0;
 for(const file of receipts){
  const rec=JSON.parse(r('receipts/'+file)),id=file.slice(0,-5);
  check(rec.schema==='shitou-timesfm-receipt-v1'&&rec.symbol===id&&rec.asOf===source.asOf&&rec.snapshotHash===source.snapshotHash&&rec.historyManifestHash===source.historyManifestHash,'Receipt identity mismatch '+id);
  if(rec.state==='UNAVAILABLE'){check(typeof rec.reason==='string'&&rec.reason.length>0&&!m.instruments[id],'Unavailable receipt mismatch '+id);continue;}
  check(rec.state==='READY','Unknown receipt state');
  const rel=id==='TAIEX'?'TAIEX.json':'stocks/'+id+'.json',raw=r(rel),f=JSON.parse(raw);
  check(rec.path==='data/timesfm/'+rel&&sha(raw)===rec.sha256&&m.instruments[id]?.sha256===rec.sha256,'Forecast SHA mismatch '+id);
  for(const k of ['symbol','market','asOf','snapshotHash','historyManifestHash','archiveSha256'])check(f[k]===rec[k],'Forecast identity mismatch '+id);
  check(f.schema==='shitou-timesfm-research-v1'&&f.state==='READY'&&hex(f.archiveSha256)&&f.inputEnd===f.asOf&&f.lookback>=60&&f.lookback<=160&&f.researchOnly===true&&f.tradeAllowed===false&&f.performanceValidated===false&&eq(f.targetDates,source.targetDates),'Contract mismatch '+id);
  check(forecastGeneratedInTime(source.asOf,source.targetDates[0],f.execution?.generatedAt),'Forecast was not generated before pre-open '+id);
  check(['id','revision','weightsSHA256','packageVersion'].every(k=>f.model[k]===lock[k])&&f.execution.completed===true&&f.execution.simulation===false&&f.execution.backend==='PYTORCH_TIMESFM_2_5'&&f.execution.modelWeightsSHA256===lock.weightsSHA256&&hex(f.execution.inputSHA256)&&hex(f.execution.outputSHA256),'Model proof mismatch '+id);
  check(eq(f.horizons.map(x=>x.horizon),[1,3,5,20])&&f.horizons.every(x=>x.date===source.targetDates[x.horizon-1]&&[x.p10,x.median,x.p90].every(Number.isFinite)&&x.p10>0&&x.p10<=x.median&&x.median<=x.p90),'Forecast quantile mismatch '+id);
  if(f.kronos){check(f.kronos.sameWindow===true&&f.kronos.historySignature===f.historySignature&&f.kronos.lookback===f.lookback&&f.kronos.inputStart===f.inputStart&&f.kronos.inputEnd===f.inputEnd&&hex(f.kronos.sha256),'Kronos comparison mismatch '+id);paired++;}
  check(eq(f,ledger.forecasts.find(x=>x.symbol===id)),'Ledger forecast mismatch '+id);
  ready++;
 }
 check(ready===m.readyCount&&ready===ledger.forecasts.length&&ready===Object.keys(m.instruments).length&&paired===m.pairedCount,'Forecast coverage discrepancy');
 return {asOf:source.asOf,ready,paired,unavailable:m.unavailableCount};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const dir=process.argv[2]||'data/timesfm';
 if(process.argv.includes('--sources-only'))verifySources(JSON.parse(read(resolve(dir,'source.json'))));
 else console.log(JSON.stringify(verifyPublication(dir)));
}
