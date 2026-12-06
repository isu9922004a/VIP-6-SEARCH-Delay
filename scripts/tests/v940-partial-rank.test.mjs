import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readDatedRank,digest} from '../../postclose-dashboard-v933.mjs';
import {partialDisplayCoverage,partialDisplayDigest,validateWebStrategyRank} from '../../web-strategy-rank-archive-v932.mjs';

const root=new URL('../../',import.meta.url),date='2026-12-04',version='V9.34',dir='data/web-strategy-ranks/'+date+'/';
const readText=p=>readFile(new URL(p,root),'utf8');
const market=JSON.parse(await readText('data/market/archive/'+date+'.json'));
const manifest=JSON.parse(await readText(dir+'manifest.json'));
const archive=async n=>JSON.parse(await readText(dir+'strategy-'+n+'.json'));
const identity=strategy=>({strategy,date,version,universe:market.rows.length,
 snapshotHash:market.contentSha256,historyManifestHash:manifest.historyManifestHash});
test('genuine December 4 completed scans publish #1/#3 without implying a complete ranking',async()=>{
 const main=await archive(1),strong=await archive(3),life=await archive(4);
 assert.deepEqual(partialDisplayCoverage(main,identity(1),market.rows),{universe:1949,initial:82,deep:76,skipped:6,qualified:0});
 assert.deepEqual(partialDisplayCoverage(strong,identity(3),market.rows),{universe:1949,initial:705,deep:693,skipped:12,qualified:7});
 assert.equal(partialDisplayCoverage(life,identity(4),market.rows),null,'130 unavailable rows must not be treated as isolated gaps');
 // The mutable latest history manifest rolls forward each trading day.
 // Only replay the published receipt while its genuine source is current.
 if(await digest(await readText('data/research/manifest.json'))===identity(1).historyManifestHash){
  for(const strategy of [1,3,4,5]){
    const r=await readDatedRank({strategy,market,date,version,readText,allowPartial:true});
    assert.equal(r.key,strategy<=3?'partial-verified':'partial');
    if(strategy<=3)assert.match(r.label,/略過 (?:6|12) 檔資料未齊/);
  }
  assert.equal((await readDatedRank({strategy:3,market,date,version,readText})).key,'partial');
 }
});
test('bounded strategy 4 timeouts do not weaken the legacy or Telegram validator',async()=>{
 const rank=await archive(4);
 // Exercise an isolated-timeout variant in memory only; no data gets written.
 const synthetic={...rank,unavailable:6,coverage:{...rank.coverage,data:4,failed:2}};
 assert.equal(validateWebStrategyRank(synthetic,identity(4)),false);
 assert.equal(partialDisplayCoverage(synthetic,identity(4),market.rows)?.skipped,6);
 for(const overlay of [
  {scanned:rank.scanned-1},
  {deferred:1,coverage:{...synthetic.coverage,deferred:1}},
  {coverage:{...synthetic.coverage,pending:1}},
  {coverage:{...synthetic.coverage,unparsed:1}},
  {snapshotHash:'0'.repeat(64)},
  {unavailable:21,coverage:{...synthetic.coverage,data:19}},
 ]){
  assert.equal(partialDisplayCoverage({...synthetic,...overlay},identity(4),market.rows),null);
 }
 const altered=market.rows.map(row=>row.code===rank.rows[0].code?{...row,close:row.close+1}:row);
 assert.equal(partialDisplayCoverage(synthetic,identity(4),altered),null);
});
test('display receipt requires same date and hash; a tampered market or rank cannot show candidates',async()=>{
 const rank=await archive(4),history=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',
   date,verified:true,snapshotContentSha256:market.contentSha256,universe:market.rows.length});
 const historyManifestHash=await digest(history), syntheticId={...identity(4),historyManifestHash};
 const synthetic={...rank,historyManifestHash,unavailable:6,coverage:{...rank.coverage,data:4,failed:2}};
 const raw=JSON.stringify(synthetic);
 const receipt={schema:'WEB_STRATEGY_DISPLAY_RECEIPT_V1',...syntheticId,sha256:await digest(raw)};
 const stem=dir+'display-strategy-4';
 const cleanSource=async file=>file===stem+'.json'?raw:file===stem+'.receipt.json'?JSON.stringify(receipt):
  file==='data/research/manifest.json'?history:Promise.reject(new Error('not in isolated fixture'));
 assert.equal(partialDisplayDigest({...receipt,date:'2026-12-03'},syntheticId),null);
 const request=(args={})=>readDatedRank({strategy:4,market,date,version,readText:cleanSource,allowPartial:true,...args});
 assert.equal((await request()).key,'partial-verified');
 assert.equal((await request({readText:p=>p===stem+'.json'?raw+' ':cleanSource(p)})).key,'pending');
 const altered={...market,rows:market.rows.map((row,i)=>i===0?{...row,close:row.close+1}:row)};
 assert.equal((await request({market:altered})).key,'pending');
});
