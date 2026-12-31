import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {prepare} from '../timesfm/prepare.mjs';
import {verifyPublication,verifyPairedSources} from '../timesfm/verify-publication.mjs';
import {validatePair} from '../kronos-aligned/verify.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),json=p=>JSON.parse(readFileSync(p,'utf8'));
const check=(ok,m)=>{if(!ok)throw Error(m)};
export async function prepareChronos(root='.',fallback){
 const tf=resolve(root,'data/timesfm'),r=verifyPublication(tf,root,false),source=json(resolve(tf,'source.json'));
 const pairedHistory=verifyPairedSources(source,root);
 const p=await prepare(root,fallback,0,pairedHistory);
 check(eq(p.source,source)&&r.asOf===source.asOf,'SOURCE_CHANGED');
 const m=json(resolve(tf,'manifest.json'));let k=null,kHash=null;
 try{
  const text=readFileSync(resolve(root,'data/timesfm-kronos/manifest.json'));
  const v=JSON.parse(text);
  if(v.asOf===source.asOf&&eq(v.source,source)&&v.researchOnly===true&&v.tradeAllowed===false){k=v;kHash=sha(text);}
 }catch{}
 const candidates=[],unavailable={},pairs=[];
 for(const [symbol,e] of Object.entries(m.instruments)){
   const c=p.candidates.find(x=>x.symbol===symbol),rec=json(resolve(tf,'receipts/'+symbol+'.json')),raw=readFileSync(resolve(root,rec.path)),f=JSON.parse(raw);
   check(c&&rec.sha256===e.sha256&&sha(raw)===e.sha256&&f.state==='READY','TIMESFM_ARTIFACT_MISMATCH '+symbol);
   check(['symbol','market','asOf','snapshotHash','historyManifestHash','archiveSha256','historySignature','lookback','inputStart','inputEnd','close'].every(k=>c[k]===f[k])&&eq(f.targetDates,source.targetDates),'TIMESFM_WINDOW_MISMATCH '+symbol);
   const bytes=Buffer.alloc(c.input.length*4);c.input.forEach((b,i)=>bytes.writeFloatLE(b[1],i*4));
   check(sha(bytes)===f.execution.inputSHA256,'TIMESFM_INPUT_TENSOR_MISMATCH '+symbol);
   const {market,asOf,snapshotHash,historyManifestHash,archiveSha256,historySignature,lookback,inputStart,inputEnd,targetDates,close}=f;
   const ident={symbol,market,asOf,snapshotHash,historyManifestHash,archiveSha256,timesfmSha256:rec.sha256,historySignature,lookback,inputStart,inputEnd,targetDates,close,inputSHA256:f.execution.inputSHA256};
   let hasKronos=false;
   if(f.kronos)hasKronos=true;
   else if(k)try{validatePair(resolve(root,'data/timesfm-kronos'),ident);hasKronos=true;}catch{}
   if(hasKronos)pairs.push(symbol);
   candidates.push({...ident,input:c.input,hasKronos});
 }
 check(candidates.length===r.ready&&pairs.length===m.pairedCount+(k?.readyCount||0),'COVERAGE_MISMATCH');
 const manifest=json(resolve(root,'data/research/manifest.json'));
 for(const code of ['TAIEX',...Object.keys(manifest.stocks)]){
  const rec=json(resolve(tf,'receipts',code+'.json'));
  if(rec.state==='UNAVAILABLE')unavailable[code]={symbol:code,market:rec.market,asOf:rec.asOf,snapshotHash:rec.snapshotHash,historyManifestHash:rec.historyManifestHash,archiveSha256:rec.archiveSha256,reason:'TIMESFM_'+rec.reason};
 }
 check(candidates.length+Object.keys(unavailable).length===Object.keys(manifest.stocks).length+1,'UNIVERSE_MISMATCH');
 candidates.sort((a,b)=>(['TAIEX','2385','5388','3042','1101'].indexOf(a.symbol)+6)%6-(['TAIEX','2385','5388','3042','1101'].indexOf(b.symbol)+6)%6||a.symbol.localeCompare(b.symbol));
 return {source,candidates,unavailable,coverage:{sourceCount:candidates.length+Object.keys(unavailable).length,timesfmReady:r.ready,existingKronosPairs:pairs.length,originalKronosPairs:m.pairedCount,addedKronosPairs:k?.readyCount||0,alignedManifestSha256:kHash,timesfmManifestSha256:sha(readFileSync(resolve(tf,'manifest.json')))}};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const data=await prepareChronos('.',process.env.TIMESFM_ARCHIVE_FALLBACK);
 writeFileSync(process.argv[2]||'/tmp/chronos-input.json',JSON.stringify(data));console.log(JSON.stringify({asOf:data.source.asOf,...data.coverage}));
}
