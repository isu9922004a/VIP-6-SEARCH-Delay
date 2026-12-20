import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import release from '../version-v50.js';
import {partialDisplayStrategies,validateWebStrategyRank,partialDisplayCoverage} from '../web-strategy-rank-archive-v932.mjs';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const [value,path]=process.argv.slice(2),strategy=Number(value);
assert.ok(partialDisplayStrategies.includes(strategy)&&path);
const [raw,historyBytes,marketBytes,indexBytes,calendarBytes]=await Promise.all(
 [path,'data/research/manifest.json','data/market/latest.json','data/index/TAIEX.json','data/market/research-calendar.json'].map(p=>readFile(p)));
const rank=JSON.parse(raw),history=JSON.parse(historyBytes),market=JSON.parse(marketBytes),index=JSON.parse(indexBytes),calendar=JSON.parse(calendarBytes);
const {date}=rank,snapshotHash=market.contentSha256,historyManifestHash=digest(historyBytes),version=release.webRankArchiveVersion??release.displayCode;
assert.equal(date,market.tradeDateIso);
assert.equal(date,index.closeDate);
assert.equal(market.marketCoverageReady,true);
assert.equal(date,calendar.sourceSnapshotDate);
assert.equal(calendar.verified,true);
assert.equal(calendar.dates.at(-1),date);
assert.equal(calendar.sourceSnapshotHash,snapshotHash);
assert.equal(history.schema,'OFFICIAL_RESEARCH_MANIFEST_V1');
assert.equal(history.verified,true);
assert.equal(history.date,date);
assert.equal(history.snapshotContentSha256,snapshotHash);
assert.equal(history.universe,market.rows.length);
const identity={strategy,date,version,universe:history.universe,snapshotHash,historyManifestHash};
const strict=validateWebStrategyRank(rank,identity)&&['failed','pending','deferred','unparsed'].every(k=>rank.coverage[k]===0);
const display=partialDisplayCoverage(rank,identity,market.rows);
if(!strict&&display){
 const {default:engine}=await import('../strategy-low-base-lifecycle-v929.js');
 if(strategy===4)await engine.verifyArchive(market,date);
 else{
  const {verifyCurrentArchive}=await import('../verified-current-daytrade-market.mjs');
  await verifyCurrentArchive(market,date,{readText:p=>readFile(p,'utf8')});
 }
}
assert.ok(strict||display,'Neither a finished strict archive nor a bounded, officially verified display rank');
const dir='data/web-strategy-ranks/'+date;
// Preserve six-strategy and existing Telegram receipt semantics. Timed-out
// rows can only reach the separate, display-only browser archive.
const stem=dir+(strict?'/manual-strategy-':'/display-strategy-')+strategy;
await mkdir(dir,{recursive:true});
const proof={schema:strict?'WEB_STRATEGY_SINGLE_RECEIPT_V1':'WEB_STRATEGY_DISPLAY_RECEIPT_V1',strategy,date,version,snapshotHash,historyManifestHash,sha256:digest(raw)};
const previous=await readFile(stem+'.json').catch(e=>{if(e.code==='ENOENT')return null;throw e;});
if(previous){
 const old=JSON.parse(previous);
 const oldVerified=strict?validateWebStrategyRank(old,identity)&&['failed','pending','deferred','unparsed'].every(k=>old.coverage[k]===0):partialDisplayCoverage(old,identity,market.rows);
 if(oldVerified&&old.unavailable<rank.unavailable){
   console.log('Retained existing same-source receipt with fewer gaps',stem,old.unavailable,rank.unavailable);
   process.exit(0);
 }
}
await writeFile(stem+'.json',raw);
await writeFile(stem+'.receipt.json',JSON.stringify(proof)+'\n');
console.log(stem,proof.sha256,rank.complete,rank.formal,rank.unavailable);
