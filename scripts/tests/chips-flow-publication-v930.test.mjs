import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import Math930 from '../../chips-flow-math-v930.js';
import {publish} from '../publish-v930-chips.mjs';
const root=new URL('../../',import.meta.url),read=async f=>JSON.parse(await fs.readFile(new URL(f,root)));
test('four quadrants and axis neutrality are explicit and retain the signed values',()=>{for(const [x,y,want]of [[1,1,'accelerate'],[1,-1,'weaken'],[-1,1,'bottoming'],[-1,-1,'receding'],[0,1,'neutral'],[-1,0,'neutral'],[1e-12,-1,'neutral']])assert.equal(Math930.quadrant(x,y),want);assert.throws(()=>Math930.quadrant(NaN,0));});
test('published manifest fingerprints immutable same-session JSON and coverage accounting',async()=>{
 const m=await read('data/chips/manifest.json'),cal=await read('data/market/research-calendar.json');assert.equal(m.verified,true);assert.equal(m.releaseApproved,true);assert.ok(m.tradeDate<=cal.sourceSnapshotDate&&cal.dates.includes(m.tradeDate));if(m.tradeDate===cal.sourceSnapshotDate)assert.equal(m.sourceSnapshotHash,cal.sourceSnapshotHash);assert.equal(m.officialEvidence.length,40);assert.equal(m.matched+m.missing,m.universe);
 for(const [kind,file]of Object.entries(m.files)){assert.match(file.path,/^releases\/[a-f0-9]{20}\//);const b=await fs.readFile(new URL('data/chips/'+file.path,root));assert.equal(crypto.createHash('sha256').update(b).digest('hex'),file.sha256);const d=JSON.parse(b);assert.equal(d.productionReady,true);assert.equal(d.tradeDate,m.tradeDate);assert.equal(d.releaseId,m.releaseId);assert.equal(d.completeCohortCount,m.complete20DayCohort);assert.equal(d.dates.length,20);if(kind==='sector')assert.equal(Object.values(d.quadrantCounts).reduce((a,b)=>a+b,0),m.sectorCount);}
});
test('invalid browser evidence cannot overwrite an existing verified publication',async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'chips-release-')),candidate=path.join(temp,'candidate/data/chips'),destination=path.join(temp,'published');await fs.mkdir(candidate,{recursive:true});await fs.mkdir(destination);
 const m=await read('data/chips/manifest.json'),sector=await read('data/chips/sector-flow.json'),stocks=await read('data/chips/stocks-latest.json');for(const [name,d]of [['sector-flow.json',sector],['stocks-latest.json',stocks]])await fs.writeFile(path.join(candidate,name),JSON.stringify(d));
 await fs.writeFile(path.join(temp,'chips-ui-results.json'),JSON.stringify({results:[{viewport:{width:428}},{viewport:{width:1280}}],candidateHashes:{}}));await fs.writeFile(path.join(temp,'manifest.json'),JSON.stringify({complete:true,calendarDate:m.tradeDate}));await fs.writeFile(path.join(temp,'price-coverage-report.json'),'{}');await fs.writeFile(path.join(destination,'manifest.json'),'previous-valid-publication');
 await assert.rejects(()=>publish(temp,{destination}));assert.equal(await fs.readFile(path.join(destination,'manifest.json'),'utf8'),'previous-valid-publication');
});
