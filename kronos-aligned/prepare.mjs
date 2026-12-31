import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {prepare} from '../timesfm/prepare.mjs';
import {verifyPublication,verifyPairedSources} from '../timesfm/verify-publication.mjs';
const require=createRequire(import.meta.url),F=require('../research-v83/forecast-engine.js');
const sha=x=>createHash('sha256').update(x).digest('hex'),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const read=p=>readFileSync(p,'utf8');
const path=(root,p)=>resolve(root,p);
export async function prepareAligned(root='.',fallback=undefined){
 const tf=path(root,'data/timesfm'),release=verifyPublication(tf,root,false);
 const src=JSON.parse(read(path(tf,'source.json')));
 const pairedHistory=verifyPairedSources(src,root);
 const prep=await prepare(root,fallback,0,pairedHistory);
 if(!eq(prep.source,src)||release.asOf!==src.asOf)throw Error('SOURCE_CHANGED');
 const manifest=JSON.parse(read(path(root,'data/research/manifest.json')));
 const cal=JSON.parse(read(path(root,'data/kronos/calendar.json')));
 const candidates=[],unavailable={};
 for(const c of prep.candidates){
   const symbol=c.symbol,r=JSON.parse(read(path(tf,'receipts/'+symbol+'.json')));
   if(r.state!=='READY')continue;
   const actual=read(path(root,r.path)),f=JSON.parse(actual);
   if(sha(actual)!==r.sha256||f.kronos)continue;
   if(f.lookback<63){unavailable[symbol]='KRONOS_REQUIRES_63_SESSIONS';continue;}
   if(!['symbol','market','asOf','snapshotHash','historyManifestHash','archiveSha256','historySignature','lookback','inputStart','inputEnd','close'].every(k=>c[k]===f[k])||!eq(f.targetDates,src.targetDates))throw Error('TIMESFM_IDENTITY_CHANGED '+symbol);
   const rel=symbol==='TAIEX'?'data/index/TAIEX.json':'data/research/'+manifest.stocks[symbol].path;
   const actualPath=path(root,rel);
   const txt=read(existsSync(actualPath)?actualPath:path(fallback||root,rel));
   if(sha(txt)!==f.archiveSha256)throw Error('ARCHIVE_CHANGED '+symbol);
   const raw=JSON.parse(txt),bars=(raw.canonicalBars||raw.dailySeries).slice(-f.lookback);
   if(F.signature(bars)!==f.historySignature||!eq(bars.map(b=>[b.date,b.close]),c.input)||!eq(F.inputWindow(bars).bars,bars)){unavailable[symbol]='PRICE_BASIS_RESET';continue;}
   if(raw.priceAdjustment?.verified!==true||raw.volumeUnit!=='shares'||raw.completed!==true||raw.dailySeriesMeta?.onlyCompletedBars===false||raw.volumeSourceConflict||raw.sourceVolumeWarning||raw.dailyBasisV2?.sourceVolumeWarning||raw.volumeScopeAudit?.formalVolumeEligible===false){unavailable[symbol]='SOURCE_UNVERIFIED';continue;}
   const source={...raw,dailySeries:bars,canonicalBars:bars};
   const {market,asOf,snapshotHash,historyManifestHash,archiveSha256,historySignature,lookback,inputStart,inputEnd,targetDates}=f;
   candidates.push({symbol,market,asOf,snapshotHash,historyManifestHash,archiveSha256,historySignature,lookback,inputStart,inputEnd,targetDates,timesfmSha256:r.sha256,source});
 }
 candidates.sort((a,b)=>(['2385','3042','1101'].includes(a.symbol)?['2385','3042','1101'].indexOf(a.symbol):-1+10)-(['2385','3042','1101'].includes(b.symbol)?['2385','3042','1101'].indexOf(b.symbol):-1+10)||a.symbol.localeCompare(b.symbol));
 return {source:src,calendar:cal,candidates,unavailable};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const obj=await prepareAligned('.',process.env.TIMESFM_ARCHIVE_FALLBACK);
 writeFileSync(process.argv[2]||'/tmp/kronos-aligned-input.json',JSON.stringify(obj));
 console.log(JSON.stringify({asOf:obj.source.asOf,candidates:obj.candidates.length,unavailable:obj.unavailable}));
}
