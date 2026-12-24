// Read-only acceptance: do not modify existing research, estimates, strategies, or data/chips.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {sourceUrl} from './build-official-research-history.mjs';
import {normalize} from './normalize-v930-chips.mjs';
import {assembleRelativeCandidate,sameResponsePair} from './v935-chips-relative-candidate.mjs';
import {fetchInstitutionReceipt} from './v935-chips-source-retry.mjs';
import {MAX_TURNOVER_RECEIPT_BYTES,loadTurnoverReceipt,stashTurnoverReceipt} from './official-turnover-receipts.mjs';
const {parse}=createRequire(import.meta.url)('./update-lifeline-liquidity-v97.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const iso=/^\d{4}-\d\d-\d\d$/;
const fields=['open','high','low','close'];
const markets=['TWSE','TPEX'];
const empty=()=>({exact:0,rawVersionOnly:0,volumeChanged:0,ohlcChanged:0,missingArchive:0,missingQuote:0,missingSource:0});
const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
export function classifyTradeValue({priced,archive,source}){
  if(!archive||archive.bar?.date!==priced?.date||archive.evidence?.date!==priced?.date||
    archive.evidence?.sourceSha256!==priced?.priceSourceSha256||archive.evidence?.source!==priced?.priceSource||
    archive.bar.close!==priced.close||archive.bar.volume!==priced.volumeShares)return 'missingArchive';
  if(!source||source.date!==priced.date||source.market!==priced.market||source.url!==priced.priceSource||
    !/^[0-9a-f]{64}$/.test(source.sha256))return 'missingSource';
  const q=source.records?.[priced.code];
  if(q?.verified!==true||q.date!==priced.date||q.market!==priced.market||q.code!==priced.code||
    !Number.isSafeInteger(q.tradeValue)||q.tradeValue<=0||!Number.isSafeInteger(q.volume)||q.volume<=0)return 'missingQuote';
  if(fields.some(k=>!Number.isFinite(q[k])||q[k]<=0||q[k]!==archive.bar[k]))return 'ohlcChanged';
  if(q.volume!==archive.bar.volume)return 'volumeChanged';
  if(source.sha256!==archive.evidence.sourceSha256)return 'rawVersionOnly';
  return 'exact';
}
export function extractDatedTurnover(bytes,market,date){
  assert.ok(markets.includes(market)&&iso.test(date));
  const utf8=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const {records,source}=parse(utf8,market,date);
  // Keep the original bytes. Their fingerprint, not the normalized report, is the evidence.
  const doc=JSON.parse(utf8);
  const table=doc.tables?.find(t=>t.fields?.includes(market==='TWSE'?'證券代號':'代號')&&t.fields?.includes(market==='TWSE'?'成交金額':'成交金額(元)'));
  const i=table.fields.indexOf(market==='TWSE'?'證券代號':'代號'),seen=new Set();
  for(const row of table.data){
    const code=String(row[i]).trim();
    if(!/^[1-9]\d{3}$/.test(code))continue;
    assert.ok(!seen.has(code),'duplicate official stock');
    seen.add(code);
  }
  assert.ok(seen.size>=(market==='TWSE'?800:600),'official turnover table is incomplete');
  assert.equal(source.url,sourceUrl(market,date));
  return {...source,sha256:sha(bytes),records};
}
// Keep existing official URL, byte fingerprint and all identity checks.
export function fetchDatedTurnoverBytes(market,date,{fetcher,sleep,log=console.error}={}){
  assert.ok(markets.includes(market)&&iso.test(date));
  const url=sourceUrl(market,date);
  return fetchInstitutionReceipt(url,{fetcher,sleep,timeoutMs:20000,
    onRetry:detail=>log('V935_TURNOVER_SOURCE_RETRY '+JSON.stringify({market,date,...detail})),
    consume:async response=>{
      if(!response.ok)throw Error(market+' 成交額 HTTP '+response.status);
      return Buffer.from(await response.arrayBuffer());
    }});
}
// Only an independently audited historical response from the previous successful
// main workflow can fill a transient transport failure. It is never treated as
// the original archive hash; the existing same-response quote/flow checks and
// publication audit still run on these unmodified bytes.
export async function loadHistoricalAuditReceipt(dir,market,date,tradeDate,runId){
  if(!dir||!markets.includes(market)||!iso.test(date)||!iso.test(tradeDate)||
     date>=tradeDate||!/^\d+$/.test(String(runId||'')))return null;
  try{
    const root=path.join(dir,'turnover-audit'),summaryFile=path.join(root,'summary.json');
    const bounded=async file=>{
      const stats=await fs.lstat(file);
      if(!stats.isFile()||stats.size<1||stats.size>MAX_TURNOVER_RECEIPT_BYTES)throw Error('Invalid historical receipt size');
      return fs.readFile(file);
    };
    const summaryBytes=await bounded(summaryFile),report=JSON.parse(summaryBytes);
    const ds=report.dates;
    if(report.schema!=='V935_TURNOVER_MATCH_AUDIT_V1'||!iso.test(report.tradeDate)||
       report.tradeDate>=tradeDate||!Array.isArray(ds)||ds.length!==20||
       ds.some((d,i)=>!iso.test(d)||(i>0&&d<=ds[i-1]))||ds.at(-1)!==report.tradeDate||
       !ds.includes(date)||report.expectedReceipts!==40||report.verifiedReceipts!==40||
       !Array.isArray(report.summaries)||report.summaries.length!==20)return null;
    for(let i=0;i<ds.length;i++){
      const day=report.summaries[i];
      if(day?.date!==ds[i]||day.sources?.length!==2||
        !markets.every(m=>day.sources.filter(q=>q.market===m&&q.date===ds[i]&&
          q.verified===true&&q.url===sourceUrl(m,ds[i])&&/^[0-9a-f]{64}$/.test(q.sha256||'')).length===1))return null;
    }
    const receipt=report.summaries[ds.indexOf(date)].sources.find(q=>q.market===market);
    const bytes=await bounded(path.join(root,date+'-'+market+'.raw'));
    if(sha(bytes)!==receipt.sha256)return null;
    const source=extractDatedTurnover(bytes,market,date);
    if(source.sha256!==receipt.sha256||source.url!==receipt.url||source.count!==receipt.count)return null;
    return {bytes,source,provenance:{date,market,sha256:source.sha256,url:source.url,
      auditTradeDate:report.tradeDate,auditSha256:sha(summaryBytes),runId:String(runId)}};
  }catch{return null;}
}
export async function retrieveDatedTurnover(market,date,tradeDate,{
  fetchBytes=fetchDatedTurnoverBytes,priorDir,priorRunId
}={}){
  let bytes;
  try{bytes=await fetchBytes(market,date);}
  catch(error){
    // No replacement for an explicitly unavailable/invalid official report
    // (e.g. 404), and no historical fallback for the active session.
    const transient=['TimeoutError','AbortError','TypeError'].includes(error?.name)||
      /成交額 HTTP (408|429|500|502|503|504|520|521|522|523|524|525|526)$/.test(error?.message||'');
    if(!transient)throw error;
    const prior=await loadHistoricalAuditReceipt(priorDir,market,date,tradeDate,priorRunId);
    if(!prior)throw error;
    return prior;
  }
  return {bytes,source:extractDatedTurnover(bytes,market,date)};
}
async function main(dir){
  const base=path.join(dir,'candidate','data','chips');
  const stock=await read(path.join(base,'stocks-latest.json')), sec=await read(path.join(base,'sector-flow.json'));
  const history=await read('data/research/manifest.json'),calendar=await read('data/market/research-calendar.json');
  const dates=stock.dates;
  assert.equal(stock.schema,'V930_CHIPS_STOCKS_CANDIDATE_V1');
  assert.equal(sec.schema,'V930_CHIPS_SECTOR_CANDIDATE_V1');
  assert.equal(stock.tradeDate,history.date);assert.equal(stock.tradeDate,calendar.sourceSnapshotDate);
  assert.equal(history.verified,true);assert.equal(calendar.verified,true);assert.equal(calendar.sourceSnapshotHash,history.snapshotContentSha256);
  assert.deepEqual(dates,calendar.dates.slice(-20));assert.deepEqual(dates,sec.dates);
  const codes=Object.keys(stock.stocks);assert.equal(codes.length,stock.completeCohortCount);
  const cache=new Map(), expectedReceipts=new Map();
  for(const code of codes){
    const m=history.stocks[code],meta=stock.stocks[code];
    assert.equal(m?.path,history.date+'/'+code+'.json');assert.equal(m.market,meta.market);
    const bytes=await fs.readFile(path.join('data/research',m.path));assert.equal(sha(bytes),m.sha256);
    const doc=JSON.parse(bytes);
    assert.equal(String(doc.stock),code);assert.equal(doc.market,meta.market);assert.equal(doc.closeDate,history.date);
    assert.equal(doc.priceAdjustment?.basis,'UNADJUSTED_OFFICIAL_OHLC');assert.equal(doc.priceAdjustment?.verified,true);
    for(const e of doc.officialArchiveEvidence.sourceDays){
      if(!dates.includes(e.date)||e.source!==sourceUrl(meta.market,e.date)||!/^[a-f0-9]{64}$/.test(e.sourceSha256))continue;
      const key=meta.market+':'+e.date, prior=expectedReceipts.get(key);
      // A cache hit must be anchored by one agreed original SHA across verified stocks.
      expectedReceipts.set(key,prior===undefined||prior===e.sourceSha256?e.sourceSha256:null);
    }
    cache.set(code,{bars:new Map(doc.originalDailySeries.map(b=>[b.date,b])),
      days:new Map(doc.officialArchiveEvidence.sourceDays.map(e=>[e.date,e]))});
  }
  const auditDir=path.join(dir,'turnover-audit');
  await fs.mkdir(auditDir,{recursive:true});
  const capture=await read(path.join(dir,'manifest.json'));
  assert.equal(capture.complete,true);assert.equal(capture.calendarDate,stock.tradeDate);
  const summaries=[], entries=[], receipts=[],reusedHistoricalReceipts=[],bySector=new Map(sec.sectors.map(s=>[s.name,{sector:s.name,...empty()}]));
  for(const date of dates){
    const priced=await read(path.join(dir,date+'-priced-candidate.json'));
    assert.equal(priced.schema,'V930_CHIPS_PRICED_CANDIDATE_V1');assert.equal(priced.date,date);
    const lookup=new Map(priced.rows.map(r=>[r.market+':'+r.code,r]));assert.equal(lookup.size,priced.rows.length);
    const result={date,...empty(),sources:[]};
    const sources=new Map(),insti=new Map();
    for(const market of markets){
      const key=date+'-'+market;
      const declared=capture.results.find(x=>x.market===market&&x.date===date);
      assert.ok(declared?.verified===true);
      const shares=await fs.readFile(path.join(dir,key+'.raw'));
      assert.equal(sha(shares),declared.sha256);
      const published=await read(path.join(dir,key+'.receipt.json'));
      assert.equal(published.sha256,declared.sha256);
      assert.equal(published.date,date);assert.equal(published.market,market);
      assert.equal(published.source,declared.source);assert.equal(published.verified,true);
      const institution=normalize(JSON.parse(shares),market,date);
      const institutions=new Map(institution.map(x=>[x.code,x]));
      assert.equal(institutions.size,institution.length);
      insti.set(market,{rows:institutions,receipt:declared});
      try{
        const cached=await loadTurnoverReceipt(process.env.V935_TURNOVER_RECEIPT_CACHE,{
          market,date,sha:expectedReceipts.get(market+':'+date)
        });
        let bytes=cached, source;
        if(bytes){
          try{source=extractDatedTurnover(bytes,market,date);}catch{/* Malformed cache entry; fall back to the official URL. */}
        }
        if(!source){
          const retrieved=await retrieveDatedTurnover(market,date,stock.tradeDate,{
            priorDir:process.env.V935_PRIOR_TURNOVER_ARTIFACT,priorRunId:process.env.V935_PRIOR_TURNOVER_RUN
          });
          ({bytes,source}=retrieved);
          if(retrieved.provenance){
            reusedHistoricalReceipts.push(retrieved.provenance);
            console.log('V935_TURNOVER_HISTORICAL_RECEIPT '+JSON.stringify(retrieved.provenance));
          }
          const expected=expectedReceipts.get(market+':'+date);
          if(source.sha256===expected)await stashTurnoverReceipt(process.env.V935_TURNOVER_RECEIPT_CACHE,
            {market,date,sha:expected,bytes});
        }else console.log('V935_TURNOVER_RECEIPT_CACHE_HIT '+market+' '+date);
        await fs.writeFile(path.join(auditDir,date+'-'+market+'.raw'),bytes);
        sources.set(market,source);
        const {records,...meta}=source;result.sources.push({...meta,verified:true});
      }catch(error){
        result.sources.push({market,date,verified:false,error:String(error.message).slice(0,280)});
      }
    }
    for(const code of codes){
      const meta=stock.stocks[code],arch=cache.get(code),p=lookup.get(meta.market+':'+code);
      assert.ok(p&&p.date===date);assert.equal(p.industry,meta.industry);
      const key=classifyTradeValue({priced:p,archive:{bar:arch.bars.get(date),evidence:arch.days.get(date)},source:sources.get(meta.market)});
      result[key]++;
      bySector.get(meta.industry)[key]++;
      const source=sources.get(meta.market),institution=insti.get(meta.market);
      const pair=sameResponsePair({priced:p,institution:institution.rows.get(code),quote:source?.records?.[code],
        archiveStatus:key,quoteSha:source?.sha256,instiSha:institution.receipt.sha256});
      if(pair)entries.push({sector:meta.industry,pair});
    }
    assert.equal(Object.keys(empty()).reduce((n,key)=>n+result[key],0),codes.length);
    for(const source of result.sources){
      const orig=insti.get(source.market).receipt;
      receipts.push({date,market:source.market,quote:source,institution:{url:orig.source,sha256:orig.sha256}});
    }
    summaries.push(result);console.log('V935_TURNOVER_DAY '+JSON.stringify(result));
  }
  const counts=Object.fromEntries(Object.keys(empty()).map(k=>[k,summaries.reduce((n,d)=>n+d[k],0)]));
  const report={schema:'V935_TURNOVER_MATCH_AUDIT_V1',tradeDate:stock.tradeDate,verifiedCohort:codes.length,
    expected:codes.length*dates.length,counts,dates,expectedReceipts:dates.length*markets.length,
    verifiedReceipts:summaries.flatMap(d=>d.sources).filter(s=>s.verified).length,
    qualification:'Only exact original response hash and exact verified OHLCV are eligible. Other categories cannot supply a denominator.',
    warnings:['Not a publication. No ratio is output. A different response hash may reflect a correction or other changes; the audit does not infer its cause.'],
    reusedHistoricalReceipts,summaries,sectors:[...bySector.values()]};
  await fs.writeFile(path.join(auditDir,'summary.json'),JSON.stringify(report,null,2));
  const {summaries:_a,sectors:_b,...summary}=report;
  console.log('V935_TURNOVER_AUDIT '+JSON.stringify(summary));
  const relative=assembleRelativeCandidate({dates,stock,sector:sec,entries,sources:receipts});
  const media=JSON.stringify(relative)+'\n';
  await fs.writeFile(path.join(auditDir,'relative-candidate.json'),media);
  console.log('V935_RELATIVE_CANDIDATE '+JSON.stringify({tradeDate:relative.tradeDate,cohort:relative.cohort,
    eligible:entries.length,expected:report.expected,coverage:relative.coverage,sha256:sha(media),productionReady:false}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main(process.argv[2]||'/tmp/v930-chips-history').catch(e=>{console.error(e);process.exitCode=1;});
}
