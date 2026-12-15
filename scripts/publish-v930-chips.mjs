import {buildSectorCap} from './v935-sector-cap.mjs';
import {buildSectorPriceRelative} from './v935-sector-relative-price.mjs';
import {assembleBorrow} from './v935-chips-borrow.mjs';
import {buildFalseBreakBoard} from './v935-chips-false-breakout-board.mjs';
import {findPriorHolders} from './v935-chips-holders-history.mjs';
import {assembleHolders} from './v935-chips-holders.mjs';
import {marginForPublication} from './v935-chips-margin.mjs';
import {buildNextWatchlist} from '../chips-watchlist-v935.mjs';
import {compileChipsRisk} from '../chips-risk-v935.mjs';
import {computeSectorSignals} from '../chips-sector-ranks-v935.mjs';
// Promote only data independently matched to raw official receipts and browser-tested candidate bytes.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {normalize} from './normalize-v930-chips.mjs';
import {chipsReleaseId,writeVerifiedChipsRelease} from './v935-chips-archive.mjs';
import Flow from '../chips-flow-math-v930.js';
import {verifyRelativePublication} from './v935-chips-relative-release.mjs';
import {assembleInstitution,bindInstitution,assembleStockInstitution,bindStockInstitution} from './v935-chips-institutions.mjs';
import {buildSentiment} from './v935-chips-sentiment.mjs';
import {movementBasis,verifyMovement} from './v935-chips-movement.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
export async function publish(dir,{destination='data/chips',relative=false,institution=false,institutionStocks=false,credit=false,allowPendingCredit=false,holders=false,borrow=false,falseBreak=false}={}){
 const read=async p=>JSON.parse(await fs.readFile(path.join(dir,p),'utf8'));
 const candidate=path.join('candidate','data','chips'),names=['sector-flow.json','stocks-latest.json'],bytes=await Promise.all(names.map(f=>fs.readFile(path.join(dir,candidate,f)))),[sector,stocks]=bytes.map(b=>JSON.parse(b));
 const ui=await read('chips-ui-results.json'),source=await read('manifest.json'),coverage=await read('price-coverage-report.json'),calendar=JSON.parse(await fs.readFile('data/market/research-calendar.json')),market=JSON.parse(await fs.readFile('data/market/latest.json'));
 assert.equal(source.complete,true);assert.equal(calendar.verified,true);assert.equal(market.marketCoverageReady,true);assert.equal(source.calendarDate,market.tradeDateIso);assert.equal(calendar.sourceSnapshotDate,market.tradeDateIso);assert.equal(calendar.sourceSnapshotHash,market.contentSha256);
 assert.ok(ui.results.some(x=>x.viewport.width===428)&&ui.results.some(x=>x.viewport.width>=1000));
 for(const [i,name]of names.entries())assert.equal(ui.candidateHashes?.[name],sha(bytes[i]),'Browser evidence must cover these exact candidate bytes');
 for(const d of [sector,stocks]){assert.equal(d.productionReady,false);assert.equal(d.tradeDate,market.tradeDateIso);assert.equal(d.dates.length,20);assert.deepEqual(d.dates,calendar.dates.slice(-20));assert.equal(d.completeCohortCount,Object.keys(stocks.stocks).length);}
 const history=JSON.parse(await fs.readFile('data/research/manifest.json'));assert.equal(history.verified,true);assert.equal(history.date,market.tradeDateIso);assert.equal(history.snapshotContentSha256,market.contentSha256);const historical=new Map();
 const quotes=new Map(market.rows.map(q=>[String(q.code),q]));
 const movementDate=sector.movement?.earliestDate??null;
 const evidenceDates=movementDate?[movementDate,...sector.dates]:sector.dates;
 assert.deepEqual(evidenceDates,calendar.dates.slice(-evidenceDates.length));
 assert.deepEqual(source.dates,evidenceDates);
 assert.deepEqual(coverage.dates,evidenceDates);
 const priced=[],receipts=[],movementReceipts=[];
 let movementRows=null;
 for(const date of evidenceDates){
  const p=await read(date+'-priced-candidate.json'),rawByCode=new Map();assert.equal(p.date,date);
  for(const exchange of ['TWSE','TPEX']){
   const key=date+'-'+exchange,r=await read(key+'.receipt.json'),raw=await fs.readFile(path.join(dir,key+'.raw'));
   assert.equal(r.verified,true);assert.equal(r.status,200);assert.equal(r.market,exchange);assert.equal(r.date,date);assert.equal(sha(raw),r.sha256);const u=new URL(r.source);assert.equal(u.protocol,'https:');assert.equal(u.hostname,exchange==='TWSE'?'www.twse.com.tw':'www.tpex.org.tw');
   for(const row of normalize(JSON.parse(raw),exchange,date))rawByCode.set(exchange+':'+row.code,row);
   (date===movementDate?movementReceipts:receipts).push({market:exchange,date,url:r.source,sha256:r.sha256,retrievedAt:r.retrievedAt});
  }
  const rows=new Map();for(const r of p.rows){
   let h=historical.get(r.code);if(!h){const e=history.stocks[r.code];assert.ok(e);assert.equal(e.code,r.code);assert.equal(e.path,history.date+'/'+r.code+'.json');const raw=await fs.readFile(path.join('data/research',e.path));assert.equal(sha(raw),e.sha256);const report=JSON.parse(raw);assert.equal(report.stock,r.code);assert.equal(report.market,r.market);assert.equal(report.priceAdjustment.basis,'UNADJUSTED_OFFICIAL_OHLC');assert.equal(report.priceAdjustment.verified,true);h={sha256:e.sha256,bars:new Map(report.originalDailySeries.map(b=>[b.date,b])),evidence:new Map(report.officialArchiveEvidence.sourceDays.map(x=>[x.date,x]))};historical.set(r.code,h);}assert.equal(r.archiveSha256,h.sha256);assert.equal(r.close,h.bars.get(date)?.close);assert.equal(r.volumeShares,h.bars.get(date)?.volume);assert.equal(r.priceSourceSha256,h.evidence.get(date)?.sourceSha256);assert.equal(r.priceSource,h.evidence.get(date)?.source);
   assert.equal(r.date,date);assert.ok(!rows.has(r.code));
   const quote=quotes.get(r.code);
   assert.equal(quote?.market,r.market);assert.equal(String(quote?.industryName||quote?.industry||'').trim(),r.industry);
   const original=rawByCode.get(r.market+':'+r.code);assert.ok(original);if(institutionStocks)assert.equal(r.name,original.name);assert.ok(r.close>0&&r.volumeShares>0);assert.equal(r.industryAsOf,market.tradeDateIso);
   for(const k of ['foreign','trust','dealer','total']){assert.equal(r[k+'Shares'],original[k+'Shares']);assert.ok(close(r.estimatedNetYi[k+'Yi'],r[k+'Shares']*r.close/1e8));}
   assert.match(r.archiveSha256,/^[a-f0-9]{64}$/);assert.match(r.priceSourceSha256,/^[a-f0-9]{64}$/);rows.set(r.code,r);
  }
  assert.equal(rows.size,p.counts.matched);
  if(date===movementDate)movementRows=new Map([...rows.values()].map(r=>[r.market+':'+r.code,r]));
  else priced.push({date,rows,issues:p.issues,counts:p.counts});
 }
 const common=[...priced.at(-1).rows.keys()].filter(c=>priced.every(p=>p.rows.has(c))).sort();assert.deepEqual(Object.keys(stocks.stocks).sort(),common);
 const sectorDaily=new Map();
 for(const code of common){
  const s=stocks.stocks[code];assert.equal(s.s.length,20);
  for(const [i,p]of priced.entries()){
   const r=p.rows.get(code),v=s.s[i];assert.equal(v[0],p.date);assert.equal(s.industry,r.industry);assert.equal(s.market,r.market);
   for(const [j,k]of ['foreign','trust','dealer','total'].entries())assert.ok(close(v[j+1],r[k+'Shares']/1000));assert.ok(close(v[5],r.estimatedNetYi.totalYi));
   const series=sectorDaily.get(r.industry)||Array(20).fill(0);series[i]+=r.estimatedNetYi.totalYi;sectorDaily.set(r.industry,series);
  }
  for(const [key,short]of [['foreign','f'],['trust','t'],['dealer','d'],['total','tot']])for(const n of [1,5,10,20]){const rows=priced.slice(-n).map(p=>p.rows.get(code));assert.ok(close(s[short+n],rows.reduce((a,r)=>a+r[key+'Shares']/1000,0)));assert.ok(close(s[short+n+'Yi'],rows.reduce((a,r)=>a+r.estimatedNetYi[key+'Yi'],0)));}
 }
 const quadrants={accelerate:0,weaken:0,bottoming:0,receding:0,neutral:0};
 assert.equal(sector.sectors.length,sectorDaily.size);
 for(const s of sector.sectors){const values=sectorDaily.get(s.name);assert.ok(values);const net5=values.slice(-5).reduce((a,b)=>a+b,0),net20=values.reduce((a,b)=>a+b,0),y=net5/5-net20/20;assert.ok(close(s.net1dYi,values.at(-1))&&close(s.net5dYi,net5)&&close(s.net20dYi,net20)&&close(s.accelYiPerDay,y));assert.ok(close(s.abs20dYi,values.reduce((a,b)=>a+Math.abs(b),0)));assert.equal(s.quadrant,Flow.quadrant(net5,y));quadrants[s.quadrant]++;}
 assert.deepEqual(sector.quadrantCounts,quadrants);
 if(movementDate)verifyMovement(sector.movement,movementBasis({dates:sector.dates,stocks:stocks.stocks,earliest:movementRows,earliestDate:movementDate}));
 else assert.ok(!sector.movement,'movement without a verified 21st date');
 let stockPairs=null;
 const checked=relative?await verifyRelativePublication({dir,sector,stocks,priced,historical,officialEvidence:receipts,
   onStockPairs:institutionStocks?pairs=>{stockPairs=pairs;}:null}):null;
 const institutionData=institution?assembleInstitution({priced,common,sector}):null;
 assert.ok(!institutionStocks||institutionData,'institutional stock ledgers need verified sector totals');
 const ledgers=institutionStocks?assembleStockInstitution({priced,common,stocks:stocks.stocks,parent:institutionData,stockPairs}):null;
 if(institutionData&&ledgers){
   const signals=computeSectorSignals(ledgers);
   assert.equal(signals?.cohort,common.length,'板塊排行口徑不一致');
   institutionData.sectorSignals=signals;
   // Supplemental price comparison: incomplete reference data must not change the ranking rules.
   try{
     const p=await buildSectorPriceRelative({dates:sector.dates,ledgers,earliestDate:movementDate,
       earliestRows:movementRows,calendar,evidenceDir:path.join(dir,'sector-price-audit')});
     institutionData.sectorPriceRelative=p;
     console.log('V935_SECTOR_PRICE_CHECK '+JSON.stringify({date:p.date,groups:p.rows.length,cohort:p.cohort,
       sectorsByPeriod:Object.fromEntries([1,3,5,10,20].map(n=>[n,p.rows.filter(r=>r.periods[n].relativePct!==null).length]))}));
   }catch(err){console.warn('V935_SECTOR_PRICE_UNVERIFIED '+String(err.message??err));}

   try{
     const cap=await buildSectorCap({date:sector.tradeDate,ledgers});
     institutionData.sectorCap=cap;
     console.log('V935_SECTOR_CAP_CHECK '+JSON.stringify({date:cap.tradeDate,cohort:cap.cohort,
       matched:cap.rows.reduce((n,r)=>n+r.verified,0),comparable:cap.rows.filter(r=>r.largest).length,sectors:cap.rows.length}));
   }catch(err){console.warn('V935_SECTOR_CAP_UNVERIFIED '+String(err.message??err));}
   const watchInputs=[];
   const risk=compileChipsRisk({tradeDate:sector.tradeDate,priced,ledgers,onInput:row=>watchInputs.push(row)});
   assert.equal(risk?.cohort,common.length,'籌碼風險資料與官方個股母體不一致');
   institutionData.risk=risk;
   const watch=buildNextWatchlist(sector.tradeDate,common.length,watchInputs);
   assert.ok(watch,'觀察名單未通過同日母體核驗');
   institutionData.watch=watch;
   if(credit){
     const d=await marginForPublication({calendarDates:sector.dates,stocks:stocks.stocks,inputs:watchInputs,
       evidenceDir:path.join(dir,'credit-audit')},allowPendingCredit);
     if(d){
       institutionData.credit=d;
       console.log('V935_CREDIT_CHECK '+JSON.stringify({date:d.tradeDate,base:d.baseDate,sources:d.sources.length,matched:d.rows.length,
         alerts:d.alerts.length,cohort:d.cohort}));
     }
   }
   if(holders){
     institutionData.holders=await assembleHolders({tradeDate:sector.tradeDate,inputs:watchInputs,evidenceDir:path.join(dir,'holders-audit')});
     const d=institutionData.holders;
     const previous=await findPriorHolders({destination,dates:sector.dates,current:d});
     if(previous)d.previous=previous;
     console.log('V935_HOLDERS_CHECK '+JSON.stringify({dataDate:d.dataDate,tradeDate:d.tradeDate,matched:d.rows.length,cohort:d.cohort,priorPeriod:previous?.dataDate??null,pairedPrior:previous?.rows.length??0}));
   }
   if(borrow){
     // Supplemental market-scoped source: upstream delay does not make the other dated receipts stale.
     try{
       const d=await assembleBorrow({tradeDate:sector.tradeDate,stocks:stocks.stocks,inputs:watchInputs});
       institutionData.borrow=d;
       console.log('V935_BORROW_CHECK '+JSON.stringify({tradeDate:d.tradeDate,market:d.market,unit:d.unit,
         cohort:d.cohort,tpexCohort:d.marketCohort,matched:d.rows.length,source:d.source}));
     }catch(err){console.warn('V935_BORROW_UNVERIFIED '+String(err.message??err));}
   }
   if(falseBreak){
     const d=await buildFalseBreakBoard({dates:sector.dates,market,inputs:watchInputs,stockMap:stocks.stocks,dir});
     institutionData.falseBreak=d;
     console.log('V935_FALSE_BREAK_BOARD '+JSON.stringify({date:d.tradeDate,prior:d.priorDate,cohort:d.cohort,counts:d.counts}));
   }
   const sentiment=buildSentiment({tradeDate:sector.tradeDate,dates:sector.dates,universe:market.rows.length,cohort:common.length,ledgers});
   if(sentiment){
     institutionData.sentiment=sentiment;
     console.log('V935_SENTIMENT_CHECK '+JSON.stringify({date:sentiment.tradeDate,cohort:common.length,score:sentiment.score,experimental:true}));
   }
 }
 const releaseId=chipsReleaseId(market.contentSha256,[...bytes,...[checked,institutionData,ledgers].filter(Boolean).map(x=>Buffer.from(JSON.stringify(x)))]),formal=[sector,stocks].map((d,i)=>({...d,schema:i?'V930_CHIPS_STOCKS_V1':'V930_CHIPS_SECTOR_V1',productionReady:true,releaseId,sourceSnapshotHash:market.contentSha256})),bodies=formal.map(d=>Buffer.from(JSON.stringify(d)+'\n'));
 const missingLatest=market.rows.filter(q=>!priced.at(-1).rows.has(q.code)).map(q=>({code:q.code,market:q.market,reason:priced.at(-1).issues.find(x=>x.code===q.code)?.reason||'官方法人表未提供可配對的同日普通股紀錄；不視為零'}));
 const manifestBase={schema:'V930_CHIPS_MANIFEST_V1',contractVersion:'V930_CHIPS_V1',releaseId,tradeDate:sector.tradeDate,historyDates:sector.dates,sourceDates:sector.dates,sourceSnapshotHash:market.contentSha256,universe:market.rows.length,matched:sector.latestMatched,missing:missingLatest.length,missingReasons:missingLatest,complete20DayCohort:common.length,excludedFromCommonCohort:priced.at(-1).rows.size-common.length,sectorCount:sector.sectors.length,quadrantCounts:quadrants,industryAsOf:sector.industryAsOf,industryHistoricalVerified:false,estimatedValueDefinition:sector.valueBasis,zeroBoundary:Flow.zeroBoundary,officialEvidence:receipts,...(movementDate?{movementEvidence:movementReceipts}:{}),candidateHashes:Object.fromEntries(names.map((n,i)=>[n,sha(bytes[i])])),browserValidation:{viewports:ui.results.map(x=>x.viewport),candidateHashes:ui.candidateHashes},generatedAt:new Date().toISOString(),verified:true,productionReady:true,releaseApproved:true,files:{}};
 const extra=checked?{relative:Buffer.from(JSON.stringify({...checked,schema:'V935_CHIPS_RELATIVE_RELEASE_V1',
   tradeDate:sector.tradeDate,releaseId,sourceSnapshotHash:market.contentSha256,productionReady:true})+'\n')}:{};
 if(institutionData){
   const doc=bindInstitution(institutionData,manifestBase,formal[0]);
   extra.institution=Buffer.from(JSON.stringify(doc)+'\n');
   if(ledgers){
    const documents=bindStockInstitution(ledgers,doc);
    extra.institutionStocks=documents.map(d=>Buffer.from(JSON.stringify(d)+'\n'));
    console.log('V935_INSTITUTION_STOCKS_CHECK '+JSON.stringify({date:doc.tradeDate,ledgers:documents.length,
      stocks:documents.reduce((n,d)=>n+d.stocks.length,0),dates:doc.dates.length,relativeStocks:stockPairs?.length===common.length*doc.dates.length?common.length:0}));
   }
   console.log('V935_INSTITUTION_RELEASE_CHECK '+JSON.stringify({date:doc.tradeDate,cohort:doc.cohort,dates:doc.dates.length,sectors:doc.sectors.length}));
 }
 const manifest=await writeVerifiedChipsRelease(destination,manifestBase,{sector:bodies[0],stocks:bodies[1],...extra});
 console.log('V930_CHIPS_PUBLISHED '+JSON.stringify({date:manifest.tradeDate,releaseId,universe:manifest.universe,matched:manifest.matched,missing:manifest.missing,cohort:common.length,sectors:sector.sectors.length,quadrants}));return manifest;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')))await publish(process.argv[2]||'/tmp/v930-chips-history',{relative:process.argv.includes('--relative')});
