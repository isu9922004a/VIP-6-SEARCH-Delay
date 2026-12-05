import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {marketSameDaySeal,readHistoricalSentiment,readSentimentWindow,compareSentimentWindow} from '../../chips-sentiment-history-v935.mjs';
import {computeSentiment,modelVersion} from '../../chips-sentiment-v935.mjs';
import {writeVerifiedChipsRelease} from '../v935-chips-archive.mjs';

const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const date=dates.at(-1),seal=date+'T10:00:00.000Z',generatedAt=date+'T09:00:00.000Z';
const raw={cohort:4,universe:5,buy:1,sell:2,flat:1,up:1,down:2,unchanged:1,diversification:.1,
  sessions:dates.slice(-5).map(date=>({date,netTwd:100,turnoverTwd:100000}))};
const mood={schema:modelVersion,tradeDate:date,experimental:true,historyValidated:false,raw,...computeSentiment(raw)};
const digest=x=>createHash('sha256').update(x).digest('hex');
function input(releaseId='a'.repeat(20)){
 const manifest={schema:'V930_CHIPS_MANIFEST_V1',releaseId,tradeDate:date,sourceSnapshotHash:'b'.repeat(64),
   generatedAt,historyDates:dates,universe:5,complete20DayCohort:4,verified:true,productionReady:true,releaseApproved:true};
 const d={tradeDate:date,releaseId,sourceSnapshotHash:manifest.sourceSnapshotHash,productionReady:true};
 const assets=Object.fromEntries(Object.entries({
   sector:{...d,schema:'V930_CHIPS_SECTOR_V1'},stocks:{...d,schema:'V930_CHIPS_STOCKS_V1'},
   institution:{...d,schema:'V935_CHIPS_INSTITUTION_RELEASE_V1',dates,cohort:4,sentiment:mood}
 }).map(([k,v])=>[k,Buffer.from(JSON.stringify(v))]));
 return {manifest,assets};
}
async function makeDir(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sentiment-history-'));t.after(()=>fs.rm(dir,{force:true,recursive:true}));return dir;
}
const fixture=dir=>async url=>{
 try{return new Response(await fs.readFile(path.join(dir,url.replace(/^\.\/data\/chips\//,''))));}
 catch{return new Response(null,{status:404});}
};
test('Taipei close and local midnight gate deny intraday and retroactive records',()=>{
 assert.equal(marketSameDaySeal(date,date+'T05:29:59.999Z'),false);
 assert.equal(marketSameDaySeal(date,date+'T05:30:00.000Z'),true);
 assert.equal(marketSameDaySeal(date,date+'T15:59:59.999Z'),true);
 assert.equal(marketSameDaySeal(date,date+'T16:00:00.000Z'),false);
 assert.equal(marketSameDaySeal(date,'2026-11-21T06:00:00.000Z'),false);
 assert.equal(marketSameDaySeal('2026-02-30','2026-02-30T06:00:00.000Z'),false);
});
test('the same-day writer seals first immutable proof and sha-authenticates prior score',async t=>{
 const dir=await makeDir(t);
 t.mock.timers.enable({apis:['Date'],now:new Date(seal)});
 const a=input();
 const first=await writeVerifiedChipsRelease(dir,a.manifest,a.assets);
 const pointer=JSON.parse(await fs.readFile(path.join(dir,'sentiment-history',date+'.json')));
 assert.equal(pointer.manifestSha256,digest(await fs.readFile(path.join(dir,'archive',date,first.releaseId+'.json'))));
 const b=input('c'.repeat(20));
 await writeVerifiedChipsRelease(dir,b.manifest,b.assets);
 const d=await readHistoricalSentiment(date,fixture(dir));
 assert.equal(d.score,mood.score);
 assert.equal(d.seal,seal);
 assert.equal(d.cohort,4);
 assert.equal(JSON.parse(await fs.readFile(path.join(dir,'sentiment-history',date+'.json'))).releaseId,first.releaseId);
 const read=fixture(dir);
 assert.equal(await readHistoricalSentiment(date,url=>url.endsWith('/institution-flow.json')?new Response('{}'):read(url)),null);
 assert.equal(await readHistoricalSentiment(date,url=>url.includes('/archive/')?new Response('{}'):read(url)),null);
 assert.equal(await readHistoricalSentiment(dates[0],read),null);
});
test('a valid late rerun can update the latest view but cannot create history in the past',async t=>{
 const dir=await makeDir(t);
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-11-21T10:00:00.000Z')});
 const a=input();await writeVerifiedChipsRelease(dir,a.manifest,a.assets);
 assert.equal(await readHistoricalSentiment(date,fixture(dir)),null);
 assert.equal(JSON.parse(await fs.readFile(path.join(dir,'manifest.json'))).tradeDate,date);
});
test('history never skips a missing prior session or turns a gap into a zero',async()=>{
 const seen=[];
 const rows=await readSentimentWindow(dates,date,async url=>{seen.push(url);return new Response(null,{status:404});});
 assert.equal(seen.length,20);
 assert.ok(rows.every(x=>x.entry===null));
 assert.deepEqual(compareSentimentWindow(mood,rows),{previous:null,delta:null,factors:null,five:null});
 rows.at(-2).entry={score:mood.score-1,components:mood.components};
 assert.equal(compareSentimentWindow(mood,rows).delta,1);
 assert.equal(compareSentimentWindow(mood,rows).five,null);
 assert.equal(await readSentimentWindow([...dates].reverse(),date,async()=>{throw Error('invalid dates should not fetch');}),null);
});
