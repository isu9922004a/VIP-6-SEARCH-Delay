import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {assertForecastDeadline} from '../forecast-deadline.mjs';
import {validOpeningRecord,loadOpeningForecast} from '../opening-forecast-v1.mjs';
const [,,inputPath,outPath]=process.argv;
const x=JSON.parse(readFileSync(inputPath,'utf8')),root=resolve(outPath);
const manifest=JSON.parse(readFileSync('data/research/manifest.json','utf8')),mt=JSON.parse(readFileSync('data/market/latest.json','utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex'), mh=sha(readFileSync('data/research/manifest.json'));
assert.equal(x.asOf,mt.tradeDateIso);assert.equal(x.snapshotHash,mt.contentSha256);assert.equal(x.historyManifestHash,mh);
const cal=JSON.parse(readFileSync('data/kronos/calendar.json','utf8'));assert.equal(x.target,cal.dates.find(d=>d>x.asOf));assert.equal(x.calendarSha256,sha(readFileSync('data/kronos/calendar.json')));
assertForecastDeadline(x.target);
const data=Object.entries(x.records),unavail=Object.keys(x.unavailable);assert.equal(new Set([...data.map(([k])=>k),...unavail]).size,Object.keys(manifest.stocks).length);
const shared={asOf:x.asOf,target:x.target,snapshotHash:x.snapshotHash,historyManifestHash:x.historyManifestHash};
const shards={},all={};
for(const [k,r] of data){const e=manifest.stocks[k];assert.ok(e?.ready&&validOpeningRecord(r,{symbol:k,market:e.market,close:mt.rows.find(q=>q.code===k)?.close,archiveSha256:e.sha256}));(all[k.slice(0,2)]??={})[k]=r;}
function put(path,v){const p=resolve(root,path),t=JSON.stringify(v)+'\n';mkdirSync(dirname(p),{recursive:true});writeFileSync(p,t);return sha(t);}
for(const [k,records] of Object.entries(all)){const path='shards/'+k+'.json';shards[k]={path:'data/opening-forecast/'+path,sha256:put(path,{schema:'OPENING_FORECAST_SHARD_V1',...shared,records})};}
const m={schema:'OPENING_FORECAST_MANIFEST_V1',...shared,generatedAt:x.generatedAt,model:x.model,validation:x.validation,ready:data.length,unavailable:unavail.length,researchOnly:true,tradeAllowed:false,shards};
put('manifest.json',m);put('ledger/'+x.asOf+'.json',x);
for(const [k,r] of data){const v=await loadOpeningForecast(p=>readFileSync(resolve(root,p.replace('data/opening-forecast/','')),'utf8'),{...shared,symbol:k,market:r.market,close:r.close,archiveSha256:r.archiveSha256,targetDates:[x.target]},new Date());assert.equal(v.state,'READY',k);}
console.log('Verified opening forecasts:',data.length,'unavailable:',unavail.length,'shards:',Object.keys(shards).length);
