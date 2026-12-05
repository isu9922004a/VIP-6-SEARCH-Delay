import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {classifyTradeValue,extractDatedTurnover} from './v935-chips-turnover-audit.mjs';
import {assembleRelativeCandidate,sameResponsePair} from './v935-chips-relative-candidate.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const boards=['TWSE','TPEX'];
// Use only the already reverified institutional rows and archived OHLCV from the base publisher.
export async function verifyRelativePublication({dir,sector,stocks,priced,historical,officialEvidence,onStockPairs}){
 const root=path.join(dir,'turnover-audit'),read=async name=>JSON.parse(await fs.readFile(path.join(root,name),'utf8'));
 const declared=await read('relative-candidate.json');
 assert.equal(declared.schema,'V935_CHIPS_RELATIVE_CANDIDATE_V1');assert.equal(declared.productionReady,false);
 const keys=new Set();
 const declarations=new Map(declared.sources.map(item=>{
   const key=item.date+':'+item.market;
   assert.ok(!keys.has(key));keys.add(key);return [key,item];
 }));
 assert.equal(declarations.size,sector.dates.length*boards.length);
 const entries=[],sources=[],memberCodes=Object.keys(stocks.stocks);
 assert.deepEqual(priced.map(x=>x.date),sector.dates);
 for(const {date,rows} of priced){
   for(const market of boards){
     const expected=declarations.get(date+':'+market);
     assert.ok(expected,'declared quote receipt required for each date and market');
     const origin=officialEvidence.find(x=>x.date===date&&x.market===market);
     assert.ok(origin&&expected.institution.url===origin.url&&expected.institution.sha256===origin.sha256,'institutional receipt mismatch');
     let source=null;
     if(expected.quote.verified===true){
       const bytes=await fs.readFile(path.join(root,date+'-'+market+'.raw'));
       assert.equal(sha(bytes),expected.quote.sha256,'quote receipt bytes changed');
       source=extractDatedTurnover(bytes,market,date);
       const {records,...meta}=source;
       const q={...meta,verified:true};
       assert.deepEqual(q,expected.quote);
       sources.push({date,market,quote:q,institution:{url:origin.url,sha256:origin.sha256}});
     }else{
       assert.equal(expected.quote.verified,false);assert.equal(expected.quote.market,market);assert.equal(expected.quote.date,date);
       sources.push({date,market,quote:expected.quote,institution:{url:origin.url,sha256:origin.sha256}});
     }
     for(const code of memberCodes){
       const meta=stocks.stocks[code];
       if(meta.market!==market)continue;
       const p=rows.get(code),archive=historical.get(code);
       assert.ok(p&&archive);assert.equal(p.industry,meta.industry);assert.equal(p.market,market);
       const status=classifyTradeValue({priced:p,archive:{bar:archive.bars.get(date),evidence:archive.evidence.get(date)},source});
       const pair=sameResponsePair({priced:p,institution:p,quote:source?.records[code],archiveStatus:status,quoteSha:source?.sha256,instiSha:origin.sha256});
       if(pair)entries.push({sector:meta.industry,pair});
     }
   }
 }
 // The pure estimator accumulates in code order within each sector/day. The order above
 // is per board; restore the auditable build order to preserve exact numeric JSON fields.
 const byCode=new Map(memberCodes.map((code,i)=>[code,i]));
 entries.sort((a,b)=>a.pair.flow.date.localeCompare(b.pair.flow.date)||
   byCode.get(a.pair.flow.code)-byCode.get(b.pair.flow.code));
 const computed=assembleRelativeCandidate({dates:sector.dates,stock:stocks,sector,entries,sources});
 assert.deepEqual(computed,declared,'relative candidate did not reproduce from verified raw receipts');
 const complete=computed.dailyCoverage.every(x=>x.sectors===sector.sectors.length)&&
   Object.values(computed.coverage).every(n=>n===sector.sectors.length);
 console.log('V935_RELATIVE_RELEASE_CHECK '+JSON.stringify({date:sector.tradeDate,exact:entries.length,expected:memberCodes.length*sector.dates.length,complete}));
 if(!complete)return null;
 if(entries.length===memberCodes.length*sector.dates.length)onStockPairs?.(entries);
 return computed;
}
