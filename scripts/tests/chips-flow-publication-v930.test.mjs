import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import Math930 from '../../chips-flow-math-v930.js';
import {publish} from '../publish-v930-chips.mjs';
import {verifyInstitution,verifyStockInstitution} from '../../chips-institutions-v935.mjs';
const root=new URL('../../',import.meta.url),read=async f=>JSON.parse(await fs.readFile(new URL(f,root)));
test('four quadrants and axis neutrality are explicit and retain the signed values',()=>{for(const [x,y,want]of [[1,1,'accelerate'],[1,-1,'weaken'],[-1,1,'bottoming'],[-1,-1,'receding'],[0,1,'neutral'],[-1,0,'neutral'],[1e-12,-1,'neutral']])assert.equal(Math930.quadrant(x,y),want);assert.throws(()=>Math930.quadrant(NaN,0));});
test('published manifest fingerprints immutable same-session JSON and coverage accounting',async()=>{
 const m=await read('data/chips/manifest.json'),cal=await read('data/market/research-calendar.json');
 assert.equal(m.verified,true);assert.equal(m.productionReady,true);assert.equal(m.releaseApproved,true);
 assert.match(m.releaseId,/^[a-f0-9]{20}$/);assert.match(m.sourceSnapshotHash,/^[a-f0-9]{64}$/);
 assert.ok(m.tradeDate<=cal.sourceSnapshotDate&&cal.dates.includes(m.tradeDate));
 if(m.tradeDate===cal.sourceSnapshotDate)assert.equal(m.sourceSnapshotHash,cal.sourceSnapshotHash);
 assert.equal(m.officialEvidence.length,40);assert.equal(m.matched+m.missing,m.universe);
 assert.deepEqual(m.historyDates,cal.dates.slice(cal.dates.indexOf(m.tradeDate)-19,cal.dates.indexOf(m.tradeDate)+1));
 assert.equal(m.historyDates.length,20);assert.deepEqual(m.sourceDates,m.historyDates);
 const definitions={
   sector:['sector-flow.json','V930_CHIPS_SECTOR_V1'],
   stocks:['stocks-latest.json','V930_CHIPS_STOCKS_V1'],
   relative:['relative-flow.json','V935_CHIPS_RELATIVE_RELEASE_V1'],
   institution:['institution-flow.json','V935_CHIPS_INSTITUTION_RELEASE_V1']
 };
 async function asset(receipt,filename,schema){
   assert.equal(receipt?.path,'releases/'+m.releaseId+'/'+filename);
   assert.match(receipt.sha256,/^[a-f0-9]{64}$/);
   const b=await fs.readFile(new URL('data/chips/'+receipt.path,root));
   assert.equal(b.length,receipt.bytes);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),receipt.sha256);
   const d=JSON.parse(b);
   assert.equal(d.schema,schema);assert.equal(d.productionReady,true);assert.equal(d.tradeDate,m.tradeDate);
   assert.equal(d.sourceSnapshotHash,m.sourceSnapshotHash);assert.equal(d.releaseId,m.releaseId);
   assert.deepEqual(d.dates,m.historyDates);
   return d;
 }
 assert.ok(Object.keys(m.files).every(key=>Object.hasOwn(definitions,key)||key==='institutionStocks'),'unknown publication asset');
 const docs={};
 for(const [kind,[filename,schema]] of Object.entries(definitions)){
   if(kind!=='sector'&&kind!=='stocks'&&!Object.hasOwn(m.files,kind))continue;
   const d=docs[kind]=await asset(m.files[kind],filename,schema);
   assert.equal(kind==='sector'||kind==='stocks'?d.completeCohortCount:d.cohort,m.complete20DayCohort);
 }
 assert.equal(Object.values(docs.sector.quadrantCounts).reduce((a,b)=>a+b,0),m.sectorCount);
 assert.equal(docs.sector.sectors.length,m.sectorCount);
 assert.equal(Object.keys(docs.stocks.stocks).length,m.complete20DayCohort);
 if(docs.relative){
   assert.equal(docs.relative.sectors.length,m.sectorCount);
   assert.deepEqual(docs.relative.dailyCoverage.map(x=>x.date),m.historyDates);
   assert.ok(docs.relative.dailyCoverage.every(x=>x.sectors===m.sectorCount));
   assert.deepEqual(docs.relative.coverage,Object.fromEntries([1,3,5,10,20].map(n=>[n,m.sectorCount])));
 }
 if(docs.institution)verifyInstitution(docs.institution,m,docs.sector);
 if(Object.hasOwn(m.files,'institutionStocks')){
   assert.ok(docs.institution,'stock packets require the institutional sector release');
   const ids=docs.institution.sectors.map((_,i)=>String(i).padStart(2,'0'));
   assert.deepEqual(Object.keys(m.files.institutionStocks).sort(),ids);
   const observed=new Set();
   for(const [i,id] of ids.entries()){
     const sector=docs.institution.sectors[i].name;
     const d=await asset(m.files.institutionStocks[id],'institution-stocks/'+id+'.json','V935_CHIPS_INSTITUTION_STOCKS_V1');
     verifyStockInstitution(d,docs.institution,sector);
     for(const stock of d.stocks){
       assert.ok(!observed.has(stock.code),'stock appears in multiple institutional sectors');
       observed.add(stock.code);
       assert.equal(docs.stocks.stocks[stock.code]?.industry,sector);
       assert.equal(docs.stocks.stocks[stock.code]?.market,stock.market);
     }
   }
   assert.equal(observed.size,m.complete20DayCohort);
 }
});
test('invalid browser evidence cannot overwrite an existing verified publication',async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'chips-release-')),candidate=path.join(temp,'candidate/data/chips'),destination=path.join(temp,'published');await fs.mkdir(candidate,{recursive:true});await fs.mkdir(destination);
 const m=await read('data/chips/manifest.json'),sector=await read('data/chips/sector-flow.json'),stocks=await read('data/chips/stocks-latest.json');for(const [name,d]of [['sector-flow.json',sector],['stocks-latest.json',stocks]])await fs.writeFile(path.join(candidate,name),JSON.stringify(d));
 await fs.writeFile(path.join(temp,'chips-ui-results.json'),JSON.stringify({results:[{viewport:{width:428}},{viewport:{width:1280}}],candidateHashes:{}}));await fs.writeFile(path.join(temp,'manifest.json'),JSON.stringify({complete:true,calendarDate:m.tradeDate}));await fs.writeFile(path.join(temp,'price-coverage-report.json'),'{}');await fs.writeFile(path.join(destination,'manifest.json'),'previous-valid-publication');
 await assert.rejects(()=>publish(temp,{destination}));assert.equal(await fs.readFile(path.join(destination,'manifest.json'),'utf8'),'previous-valid-publication');
});
