import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {verifyPublication as verifyTimesFM,verifyPairedSources} from '../timesfm/verify-publication.mjs';
import {validatePair} from '../kronos-aligned/verify.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),hex=x=>/^[a-f0-9]{64}$/.test(x??''),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const L=JSON.parse(readFileSync(new URL('./model-lock.json',import.meta.url),'utf8'));
const check=(x,m)=>{if(!x)throw Error(m)};
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const identity=['symbol','market','asOf','snapshotHash','historyManifestHash','archiveSha256'];
const rel=c=>c==='TAIEX'?'TAIEX.json':'stocks/'+c+'.json';
export function verifyChronos(dir,root='.',checkSources=true){
 const r=p=>readFileSync(resolve(dir,p)),official=p=>readFileSync(resolve(root,p));
 const source=JSON.parse(r('source.json')),m=JSON.parse(r('manifest.json')),ledger=JSON.parse(r('ledger/'+source.asOf+'.json'));
 if(checkSources)verifyPairedSources(source,root);
 const tf=verifyTimesFM(resolve(root,'data/timesfm'),root,false),tmRaw=official('data/timesfm/manifest.json'),tm=JSON.parse(tmRaw);
 check(eq(source,JSON.parse(official('data/timesfm/source.json')))&&source.asOf===tf.asOf,'Official TimesFM source mismatch');
 check(m.schema==='shitou-chronos-manifest-v1'&&m.asOf===source.asOf&&m.snapshotHash===source.snapshotHash&&m.historyManifestHash===source.historyManifestHash&&m.researchOnly===true&&m.performanceValidated===false&&m.tradeAllowed===false,'Manifest invalid');
 check(ledger.schema==='shitou-chronos-ledger-v1'&&eq(ledger.source,source)&&eq(ledger.coverage,m.coverage)&&ledger.researchOnly===true&&ledger.performanceValidated===false&&ledger.tradeAllowed===false,'Ledger invalid');
 check(['id','revision','weightsSHA256','packageVersion'].every(k=>ledger.model[k]===L[k]),'Ledger model lock invalid');
 const c=m.coverage;
 check(c.sourceCount===tf.ready+tf.unavailable&&c.timesfmReady===tf.ready&&c.attempted===tf.ready&&c.originalKronosPairs===tf.paired&&c.timesfmManifestSha256===sha(tmRaw)&&c.existingKronosPairs===c.originalKronosPairs+c.addedKronosPairs&&c.verifiedTripleCount<=c.existingKronosPairs&&c.verifiedTripleCount<=c.chronosReady&&c.existingKronosPairs<=tf.ready,'Coverage invalid');
 let kMatches=false,k=null;try{const kb=official('data/timesfm-kronos/manifest.json');k=JSON.parse(kb);kMatches=c.alignedManifestSha256===sha(kb)&&k.asOf===source.asOf&&eq(k.source,source);}catch{}
 if(c.alignedManifestSha256===null)check(c.addedKronosPairs===0,'Unverified supplemental pair count');
 else check(hex(c.alignedManifestSha256),'Invalid aligned manifest SHA');
 // A late Kronos publication may extend valid pairing; Chronos's immutable
 // coverage is specifically measured at generation, not rewritten afterwards.
 const receipts=readdirSync(resolve(dir,'receipts')).filter(x=>x.endsWith('.json'));
 check(receipts.length===c.sourceCount&&c.chronosReady+c.chronosUnavailable===c.sourceCount,'Receipt coverage invalid');
 const records=new Map(ledger.forecasts.map(x=>[x.symbol,x]));
 let ready=0,triple=0;const reasons={};
 for(const file of receipts){
  const symbol=file.slice(0,-5),rec=JSON.parse(r('receipts/'+file)),t=JSON.parse(official('data/timesfm/receipts/'+file));
  check(rec.schema==='shitou-chronos-receipt-v1'&&rec.symbol===symbol&&identity.every(key=>rec[key]===t[key])&&rec.asOf===source.asOf,'Receipt identity invalid '+symbol);
  if(rec.state==='UNAVAILABLE'){
   check(!m.instruments[symbol]&&!records.has(symbol)&&typeof rec.reason==='string','Unavailable mismatch '+symbol);
   if(t.state==='UNAVAILABLE')check(rec.reason==='TIMESFM_'+t.reason,'Unverified exclusion '+symbol);
   else check(t.state==='READY'&&rec.timesfmSha256===t.sha256&&rec.reason==='MODEL_OUTPUT_INVALID','Unexpected model failure '+symbol);
   reasons[rec.reason]=(reasons[rec.reason]||0)+1;continue;
  }
  check(rec.state==='READY'&&t.state==='READY'&&rec.timesfmSha256===t.sha256,'READY without verified underlying TimesFM '+symbol);
  const tb=official(t.path),f0=JSON.parse(tb);
  check(sha(tb)===rec.timesfmSha256,'TimesFM body SHA mismatch '+symbol);
  const body=r(rel(symbol)),f=JSON.parse(body),e=f.execution;
  check(rec.path==='data/chronos/'+rel(symbol)&&rec.sha256===sha(body)&&m.instruments[symbol]?.sha256===rec.sha256,'Artifact SHA mismatch '+symbol);
  check(f.schema==='shitou-chronos-research-v1'&&f.state==='READY'&&identity.every(key=>f[key]===rec[key])&&f.timesfmSha256===rec.timesfmSha256&&f.sameWindow===true&&['close','historySignature','inputStart','inputEnd','lookback','targetDates'].every(k=>eq(f[k],f0[k]))&&f.lookback>=60&&f.lookback<=160&&f.inputEnd===f.asOf&&eq(f.targetDates,source.targetDates),'Window mismatch '+symbol);
  check(['id','revision','weightsSHA256','packageVersion'].every(k=>f.model[k]===L[k])&&f.researchOnly===true&&f.performanceValidated===false&&f.tradeAllowed===false,'Model lock invalid '+symbol);
  check(e.backend==='PYTORCH_CHRONOS_3'&&e.simulation===false&&e.completed===true&&e.quantileMethod==='DIRECT_MODEL_HEAD'&&e.crossLearning===false&&e.covariates===false&&e.textConditioning===false&&e.modelWeightsSHA256===L.weightsSHA256&&hex(e.inputSHA256)&&hex(e.outputSHA256)&&e.inputSHA256===f0.execution.inputSHA256&&e.inputCutoff===source.asOf+'T13:30:00+08:00'&&Date.parse(e.generatedAt)>=Date.parse(e.inputCutoff)&&Date.parse(e.generatedAt)<Date.parse(f.targetDates[0]+'T08:30:00+08:00'),'Execution proof invalid '+symbol);
  check(eq(f.horizons.map(x=>x.horizon),[1,3,5,20])&&f.horizons.every(x=>x.date===source.targetDates[x.horizon-1]&&[x.p10,x.median,x.p90].every(Number.isFinite)&&x.p10>0&&x.p10<=x.median&&x.median<=x.p90),'Quantile mismatch '+symbol);
  check(eq(f,records.get(symbol)),'Immutable ledger mismatch '+symbol);
  if(f0.kronos)triple++;
  else if(kMatches)try{validatePair(resolve(root,'data/timesfm-kronos'),{...f,timesfmSha256:rec.timesfmSha256});triple++;}catch{}
  ready++;
 }
 check(ready===c.chronosReady&&records.size===ready&&Object.keys(m.instruments).length===ready,'Coverage mismatch');
 if(kMatches)check(triple===c.verifiedTripleCount&&c.addedKronosPairs===k.readyCount,'Triple proof mismatch');
 else if(c.alignedManifestSha256===null)check(triple===c.verifiedTripleCount,'Triple without aligned proof mismatch');
 return {asOf:source.asOf,...c,unavailableReasons:reasons};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const dir=process.argv[2]||'data/chronos',stats=verifyChronos(dir,'.',!process.argv.includes('--historic'));
 if(process.argv.includes('--audit')){
  const out={schema:'shitou-chronos-market-audit-v1',verifiedAt:new Date().toISOString(),...stats,manifestSha256:sha(readFileSync(resolve(dir,'manifest.json'))),sourceSha256:sha(readFileSync(resolve(dir,'source.json'))),model:L,coverageAtGeneration:true,researchOnly:true,performanceValidated:false,tradeAllowed:false,note:'模型直接輸出第10/50/90百分位；並非實際勝率或80%獲利機率。原策略、Kronos與TimesFM不變。'};
  mkdirSync(resolve(dir,'audit'),{recursive:true});writeFileSync(resolve(dir,'audit',stats.asOf+'.json'),JSON.stringify(out,null,2)+'\n');
 }
 console.log(JSON.stringify(stats));
}
