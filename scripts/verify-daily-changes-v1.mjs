// Verify the artifact against the current repository after any CI rebase.
// Source races cannot publish a partially updated strategy comparison.
import fs from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {digestText,verifySeal,validSnapshot,validateDailyChanges,CHANGE_PATH} from '../daily-changes-v1.mjs';
const root=resolve(process.argv[2]||'.'),read=p=>fs.readFile(resolve(root,p),'utf8'),json=async p=>JSON.parse(await read(p));
const market=await json('data/market/latest.json'),calendar=await json('data/market/research-calendar.json'),doc=await json(CHANGE_PATH),date=market.tradeDateIso;
assert.equal(calendar.sourceSnapshotDate,date);assert.equal(calendar.sourceSnapshotHash,market.contentSha256);
assert.ok(await validateDailyChanges(doc,{date,previousDate:calendar.dates.at(-2),snapshotHash:market.contentSha256}));
const baseline=await json('data/daily-changes/snapshots/'+date+'.json');
assert.ok(validSnapshot(baseline)&&await verifySeal(baseline));
assert.equal(baseline.contentSha256,doc.currentBaselineSha256);
assert.equal(baseline.snapshotHash,market.contentSha256);assert.equal(baseline.historyManifestHash,await digestText(await read('data/research/manifest.json')));
for(const [key,file] of [['liquiditySha256','data/strategy-liquidity/latest.json'],['priceSha256','data/price-check/latest.json']]){
 if(baseline[key]!==null){const {contentSha256,...p}=await json(file);assert.equal(contentSha256,baseline[key]);assert.equal(await digestText(JSON.stringify(p)),contentSha256);}
}
if(doc.previousBaselineSha256){const before=await json('data/daily-changes/snapshots/'+doc.previousDate+'.json');assert.ok(await verifySeal(before));assert.equal(before.contentSha256,doc.previousBaselineSha256);}
for(const s of baseline.strategies){
 if(!s.sourceSha256)continue;
 if(s.id===2){assert.equal((await json('data/nextday-daytrade/latest.json')).contentSha256,s.sourceSha256);continue;}
 const paths={10:'data/n-hook/latest.json',11:'data/bollinger-squeeze/latest.json',12:'data/high-flag/latest.json',13:'data/course-filters/latest.json',14:'data/course-filters/latest.json'};
 const p=s.id<=6?'data/web-strategy-ranks/'+date+'/strategy-'+s.id+'.json':paths[s.id];
 assert.ok(p);assert.equal(await digestText(await read(p)),s.sourceSha256);
}
if(doc.institutional.status==='VERIFIED'){const m=await json('data/chips/manifest.json');assert.equal(m.files.stocks.sha256,doc.institutional.sourceSha256);}
console.log('DAILY_CHANGES_VERIFIED',date,doc.contentSha256);
