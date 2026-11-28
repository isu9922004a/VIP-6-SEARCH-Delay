// Candidate only: join official institutional shares with verified unadjusted exchange closes.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const dir=process.argv[2]||'/tmp/v930-chips-source';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const capture=await read(path.join(dir,'manifest.json')),calendar=await read('data/market/research-calendar.json'),history=await read('data/research/manifest.json'),market=await read('data/market/latest.json');
const dates=capture.dates,asOf=capture.calendarDate;
assert.equal(capture.complete,true);assert.equal(calendar.verified,true);assert.equal(history.verified,true);
assert.equal(asOf,calendar.sourceSnapshotDate);assert.equal(asOf,history.date);assert.equal(asOf,market.tradeDateIso);
assert.equal(history.snapshotContentSha256,market.contentSha256);assert.equal(calendar.sourceSnapshotHash,market.contentSha256);
assert.equal(market.marketCoverageReady===true||market.coverage?.marketCoverageReady===true,true);
assert.ok(dates.length>=20);assert.deepEqual(dates,calendar.dates.slice(-dates.length));
assert.ok(Array.isArray(market.rows)&&market.rows.length>0);
const quotes=new Map(market.rows.map(q=>[String(q.code),q]));
assert.equal(quotes.size,market.rows.length);
const archiveCache=new Map();
async function archive(code){
 if(archiveCache.has(code))return archiveCache.get(code);
 let value;
 try{
  const m=history.stocks[code];assert.ok(m,'missing history index');
  assert.equal(m.code,code);assert.ok(m.market==='TWSE'||m.market==='TPEX');
  assert.equal(m.path,asOf+'/'+code+'.json');
  const bytes=await fs.readFile(path.join('data/research',m.path));assert.equal(sha(bytes),m.sha256);
  const h=JSON.parse(bytes);assert.equal(String(h.stock),code);assert.equal(h.market,m.market);
  assert.equal(h.closeDate,asOf);assert.equal(h.completed,true);
  assert.equal(h.dailySeriesMeta?.onlyCompletedBars,true);
  assert.equal(h.priceAdjustment?.verified,true);assert.equal(h.priceAdjustment?.basis,'UNADJUSTED_OFFICIAL_OHLC');
  assert.equal(h.officialArchiveEvidence?.date,asOf);assert.equal(h.officialArchiveEvidence?.stock,code);
  const bars=h.originalDailySeries;assert.ok(Array.isArray(bars)&&bars.length>0);
  assert.ok(bars.every((b,i)=>typeof b.date==='string'&&b.date<=asOf&&(!i||b.date>bars[i-1].date)));
  const price=new Map(bars.map(b=>[b.date,b]));
  const evidence=new Map((h.officialArchiveEvidence.sourceDays||[]).map(x=>[x.date,x]));
  value={ok:true,type:h.securityType,market:h.market,price,evidence,archiveSha:m.sha256};
 }catch(e){value={ok:false,error:String(e.message||e)};}
 archiveCache.set(code,value);return value;
}
const coverage=[];
for(const date of dates){
 const rows=[],issues=[],counts={sourceRows:0,fourDigitCandidates:0,nonFourDigit:0,notCommon:0,matched:0,missingOrUnverified:0};
 for(const exchange of ['TWSE','TPEX']){
  const raw=await read(path.join(dir,date+'-'+exchange+'.normalized.json'));
  assert.equal(raw.schema,'V930_CHIPS_SHARES_CANDIDATE_V1');assert.equal(raw.date,date);assert.equal(raw.market,exchange);
  assert.equal(raw.allSecurityRows,raw.rows.length);
  for(const row of raw.rows){
   counts.sourceRows++;
   if(!row.ordinaryCodeCandidate){counts.nonFourDigit++;continue;}
   counts.fourDigitCandidates++;
   const h=await archive(row.code),q=quotes.get(row.code);
   const issue=reason=>{counts.missingOrUnverified++;issues.push({market:exchange,code:row.code,date,reason});};
   if(!h.ok){issue('ARCHIVE:'+h.error);continue;}
   if(h.market!==exchange){issue('MARKET_IDENTITY_MISMATCH');continue;}
   if(h.type!=='COMMON'){counts.notCommon++;continue;}
   const industry=String(q?.industryName||q?.industry||'').trim();
   if(!q||!industry||industry==='未知'||industry==='未分類'){issue('INDUSTRY_UNVERIFIED');continue;}
   const b=h.price.get(date),e=h.evidence.get(date);
   if(!b||!Number.isFinite(b.close)||b.close<=0||!Number.isFinite(b.volume)||b.volume<=0||!e||!/^[a-f0-9]{64}$/.test(e.sourceSha256)){issue('SAME_DAY_PRICE_UNVERIFIED');continue;}
   const estimate={};
   for(const k of ['foreign','trust','dealer','total'])estimate[k+'Yi']=row[k+'Shares']*b.close/1e8;
   counts.matched++;
   rows.push({...row,industry,industryAsOf:asOf,close:b.close,volumeShares:b.volume,estimatedNetYi:estimate,priceSource:e.source,priceSourceSha256:e.sourceSha256,archiveSha256:h.archiveSha});
  }
 }
 assert.equal(counts.sourceRows,counts.nonFourDigit+counts.fourDigitCandidates);
 assert.equal(counts.fourDigitCandidates,counts.notCommon+counts.matched+counts.missingOrUnverified);
 assert.ok(counts.matched>0,'no verified matches');
 await fs.writeFile(path.join(dir,date+'-priced-candidate.json'),JSON.stringify({schema:'V930_CHIPS_PRICED_CANDIDATE_V1',date,industryAsOf:asOf,valuation:'same-session unadjusted official close × signed net shares; estimate, not actual transaction value',counts,rows,issues}));
 coverage.push({date,...counts});console.log(JSON.stringify({date,...counts}));
}
await fs.writeFile(path.join(dir,'price-coverage-report.json'),JSON.stringify({schema:'V930_CHIPS_PRICE_COVERAGE_V1',asOf,dates,coverage,scope:'current-universe candidate; no production publication; missing rows never zero-filled; historical sector classifications not point-in-time verified'},null,2));
