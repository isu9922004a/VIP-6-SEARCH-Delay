import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {verifyPairedSources} from '../timesfm/verify-publication.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),hex=x=>/^[a-f0-9]{64}$/.test(x??''),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const LOCK={model:'NeoQuasar/Kronos-small',revision:'901c26c1332695a2a8f243eb2f37243a37bea320',tokenizerRevision:'0e0117387f39004a9016484a186a908917e22426',codeCommit:'67b630e67f6a18c9e9be918d9b4337c960db1e9a'};
const WEIGHT='b082dfcbd8e8c142a725c8bbb99781802f38fec81210e13479effb32b3c3e020',TOKEN='59d85f6af76a2c3b8240ea06cb21db4213b4eeca053f246b23e29cf832fc6bee';
const keys=['symbol','market','asOf','snapshotHash','historyManifestHash','archiveSha256','timesfmSha256'];
const check=(v,m)=>{if(!v)throw Error(m)};
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const rel=symbol=>symbol==='TAIEX'?'TAIEX.json':'stocks/'+symbol+'.json';
const write=(p,body)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,body);};
export function validatePair(dir,c){
 const receiptPath=resolve(dir,'receipts',c.symbol+'.json'),payloadPath=resolve(dir,rel(c.symbol));
 const receiptRaw=readFileSync(receiptPath),payloadRaw=readFileSync(payloadPath);
 const r=JSON.parse(receiptRaw),p=JSON.parse(payloadRaw),e=p.execution;
 check(r.schema==='shitou-timesfm-kronos-receipt-v1'&&r.state==='READY'&&r.path==='data/timesfm-kronos/'+rel(c.symbol)&&r.sha256===sha(payloadRaw),'Receipt invalid '+c.symbol);
 check(p.schema==='shitou-timesfm-kronos-aligned-v1'&&p.state==='READY'&&keys.every(k=>p[k]===c[k]&&r[k]===c[k]),'Identity mismatch '+c.symbol);
 check(['historySignature','lookback','inputStart','inputEnd','targetDates'].every(k=>eq(p[k],c[k]))&&p.sameWindow===true&&p.lookback>=63&&p.lookback<=160,'History window mismatch '+c.symbol);
 check(Object.entries(LOCK).every(([k,v])=>p[k]===v)&&p.researchOnly===true&&p.performanceValidated===false&&p.tradeAllowed===false,'Model identity invalid '+c.symbol);
 const when=Date.parse(e.generatedAt),cutoff=Date.parse(p.asOf+'T13:30:00+08:00'),start=Date.parse(p.targetDates[0]+'T08:30:00+08:00');
 check(e.backend==='PYTORCH_KRONOS'&&e.simulation===false&&e.completed===true&&e.sampleCount===150&&e.validSampleCount===150&&Number.isInteger(e.validCandlePaths)&&e.validCandlePaths>=0&&e.validCandlePaths<=150&&Number.isInteger(e.invalidOhlcCount)&&e.invalidOhlcCount>=0&&e.invalidOhlcCount<=3000&&e.validCandlePaths>=150-e.invalidOhlcCount&&e.invalidOhlcCount<=(150-e.validCandlePaths)*20&&e.distributionPolicy==='ALL_ORIGINAL_POSITIVE_CLOSE_SAMPLES'&&e.modelWeightsSHA256===WEIGHT&&e.tokenizerWeightsSHA256===TOKEN&&hex(e.inputTensorSHA256)&&hex(e.rawSamplesSHA256)&&e.inputCutoff===p.asOf+'T13:30:00+08:00'&&Number.isFinite(when)&&when>=cutoff&&when<start,'Execution proof invalid '+c.symbol);
 check(eq(p.horizons.map(x=>x.horizon),[1,3,5,20])&&p.horizons.every(x=>x.date===p.targetDates[x.horizon-1]&&[x.p10,x.median,x.p90].every(Number.isFinite)&&x.p10>0&&x.p10<=x.median&&x.median<=x.p90),'Quantiles invalid '+c.symbol);
 return {payload:p,payloadRaw,receiptRaw,sha256:r.sha256};
}
export function currentCandidates(input,root='.'){
 // Read the exact still-current TimesFM receipt/body bytes; verifyPairedSources rejects
 // a different official market/history/calendar snapshot or elapsed target cutoff.
 verifyPairedSources(input.source,root);
 const candidates=input.candidates;
 for(const c of candidates){
   const r=json(resolve(root,'data/timesfm/receipts',c.symbol+'.json')),raw=readFileSync(resolve(root,r.path)),f=JSON.parse(raw);
   check(r.sha256===c.timesfmSha256&&sha(raw)===c.timesfmSha256&&!f.kronos&&keys.filter(k=>k!=='timesfmSha256').every(k=>f[k]===c[k])&&['historySignature','lookback','inputStart','inputEnd','targetDates'].every(k=>eq(f[k],c[k])),'Frozen TimesFM artifact changed '+c.symbol);
 }
 return candidates;
}
const terminalReasons=new Set(['模型收盤路徑含非正值，不列模擬占比；不刪除路徑或補造價格','模型輸出含缺值、非有限值或不完整路徑，不補造價格','Invalid original model sample']);
const modelReceipt={...LOCK,modelWeightsSHA256:WEIGHT,tokenizerWeightsSHA256:TOKEN,sampleCount:150,seed:87220};
export function sealedTerminal(input,existing){
 try{
  const {contentSha256,...m}=json(resolve(existing,'manifest.json'));
  if(contentSha256!==sha(JSON.stringify(m))||m.schema!=='shitou-timesfm-kronos-aligned-manifest-v1'||m.sealed!==true||m.pending.length!==0||!eq(m.source,input.source)||!eq(m.model,modelReceipt)||m.candidateCount!==input.candidates.length)return {};
  const terminal=m.terminalUnavailable||{},result={};
  for(const c of input.candidates){
   const x=terminal[c.symbol];
   if(x?.state==='MODEL_OUTPUT_INVALID'&&x.timesfmSha256===c.timesfmSha256&&terminalReasons.has(x.reason)&&m.unavailable[c.symbol]===x.reason)result[c.symbol]=x;
  }
  return result;
 }catch{return {};}
}
export function missingCandidates(input,existing,root='.'){
 const candidates=currentCandidates(input,root),done=new Set(Object.keys(sealedTerminal(input,existing)));
 for(const c of candidates){
   if(!existsSync(resolve(existing,'receipts',c.symbol+'.json')))continue;
   try{validatePair(existing,c);done.add(c.symbol);}catch{}
 }
 return candidates.filter(c=>!done.has(c.symbol));
}
export function stage(input,newDir,existing,dest,root='.'){
 const candidates=currentCandidates(input,root),ready=[],pending=[],unavailable={...input.unavailable},records=new Map(),terminalUnavailable=sealedTerminal(input,existing);
 for(const status of existsSync(newDir)?readdirSync(newDir).filter(x=>/^status-\d+\.json$/.test(x)):[]){
   const batch=json(resolve(newDir,status));check(batch.asOf===input.source.asOf,'Shard date mismatch');
   for(const r of batch.results){check(!records.has(r.symbol),'Duplicate shard result '+r.symbol);records.set(r.symbol,r);}
 }
 check(records.size<=candidates.length,'Too many results');
 for(const c of candidates){
   let found=null;
   for(const d of [existing,newDir]){
     if(!existsSync(resolve(d,'receipts',c.symbol+'.json')))continue;
     try{const v=validatePair(d,c);if(found&&v.sha256!==found.sha256)throw Error('Would rewrite immutable evidence');found=v;}
     catch(e){if(d===newDir||found)throw e;/* old-date receipt is ignored */}
   }
   if(found){
     delete terminalUnavailable[c.symbol];
     write(resolve(dest,rel(c.symbol)),found.payloadRaw);write(resolve(dest,'receipts',c.symbol+'.json'),found.receiptRaw);
     ready.push(found.payload);continue;
   }
   const s=records.get(c.symbol);
   if(s?.state==='UNAVAILABLE'){unavailable[c.symbol]=s.reason;if(terminalReasons.has(s.reason))terminalUnavailable[c.symbol]={state:'MODEL_OUTPUT_INVALID',timesfmSha256:c.timesfmSha256,reason:s.reason};continue;}
   if(terminalUnavailable[c.symbol]){unavailable[c.symbol]=terminalUnavailable[c.symbol].reason;continue;}
   if(s?.state==='READY')throw Error('Shard READY without proof '+c.symbol);
   pending.push(c.symbol);
 }
 const asOf=input.source.asOf,stats={schema:'shitou-timesfm-kronos-aligned-manifest-v1',asOf,source:input.source,
    readyCount:ready.length,candidateCount:candidates.length,pending,unavailable,model:modelReceipt,terminalUnavailable,sealed:pending.length===0&&candidates.every(c=>ready.some(r=>r.symbol===c.symbol)||!!terminalUnavailable[c.symbol]),
    existingPairCount:json(resolve(root,'data/timesfm/manifest.json')).pairedCount,researchOnly:true,performanceValidated:false,tradeAllowed:false};
 write(resolve(dest,'manifest.json'),JSON.stringify({...stats,contentSha256:sha(JSON.stringify(stats))})+'\n');
 const ledger={schema:'shitou-timesfm-kronos-aligned-ledger-v1',asOf,source:input.source,forecasts:ready,coverage:{candidateCount:stats.candidateCount,readyCount:stats.readyCount,pending:stats.pending,unavailable:stats.unavailable,terminalUnavailable:stats.terminalUnavailable,sealed:stats.sealed},researchOnly:true,performanceValidated:false,tradeAllowed:false};
 const raw=JSON.stringify(ledger)+'\n';
 write(resolve(dest,'ledger',asOf,sha(raw)+'.json'),raw);
 return stats;
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const [mode,inputPath,a,b,c]=process.argv.slice(2),input=json(inputPath);
 if(mode==='missing'){input.candidates=missingCandidates(input,a);write(b,JSON.stringify(input));console.log(input.candidates.length);}
 else if(mode==='stage'){const x=stage(input,a,b,c);console.log(JSON.stringify({asOf:x.asOf,ready:x.readyCount,candidate:x.candidateCount,pending:x.pending.length,unavailable:Object.keys(x.unavailable).length,existingPair:x.existingPairCount}));}
 else throw Error('Usage: missing INPUT EXISTING OUTPUT or stage INPUT NEW EXISTING OUTPUT');
}
