// Rolling price comparability for the 26 sessions used by the stock commentary.
// Does not change market, research, ranking or adjustment flags on source records.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import history from '../research-official-history-v1.js';
import {fetchExRights,queryExRightsWindow} from './v935-chips-ex-rights.mjs';
import {marketArchiveDigest,loadReferenceSnapshots} from './v935-chips-price-reference.mjs';
import {verifyMarketSnapshotCoverage} from './update-market-snapshot.mjs';
import {overlayTpexAmount} from './ai-screen-tpex-v942.mjs';
import {atrFields,entryFromBars} from '../entry-guard.mjs';
import {verifiedEducationBars} from '../stock-education-v961.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const units=n=>Math.round(n*10000);
export function checkedQuotes(snapshot,date){
  const key=date.replaceAll('-','');
  assert.equal(snapshot?.tradeDateIso,date);
  assert.equal(snapshot.tradeDate,key);
  assert.equal(snapshot.contentSha256,marketArchiveDigest(snapshot));
  assert.equal(verifyMarketSnapshotCoverage(snapshot).tradeDate,key);
  // A later archive refresh is permitted. Never use pre-close data.
  assert.ok(Date.parse(snapshot.generatedAt)>=Date.parse(date+'T13:30:00+08:00'));
  const quotes=new Map(snapshot.rows.map(q=>[q.code,q]));
  assert.equal(quotes.size,snapshot.rows.length);
  return quotes;
}

export function checkWindow({bars,dates,code,market,quotes,receipts}){
  if(!bars||dates.length!==26||bars.length!==dates.length||bars.some((b,i)=>b.date!==dates[i]))return 'HISTORY';
  if(!receipts?.length)return 'EX_PENDING';
  for(const date of dates){
    const matches=receipts.filter(r=>r.start<=date && r.end>=date);
    if(matches.length!==1)return 'EX_PENDING';
    const result=queryExRightsWindow(matches[0],{market,code,dates:[date]});
    if(!result)return 'EX_PENDING';
    if(result.dates.length)return 'EX_RIGHTS';
  }
  for(const [i,b] of bars.entries()){
    const q=quotes.get(b.date)?.get(code);
    if(!q||q.code!==code||q.market!==market||q.quoteDate!==b.date.replaceAll('-','')||
      q.volumeUnit!=='shares'||!(q.volume>0)||!['open','high','low','close'].every(k=>q[k]===b[k]))return 'QUOTE';
    // The exchange change is relative to its trading reference, which may
    // reset after a split, capital reduction or nominal value change.
    if(i){
      if(!Number.isFinite(q.change)||!Number.isFinite(q.pct))return 'REFERENCE';
      if(units(q.close)-units(q.change)!==units(bars[i-1].close))return 'RESET';
    }
  }
  return 'ALIGNED';
}

// Only the dated TPEx response with the exact digest used by this stock's
// official history may resolve an otc-vs-dailyQuotes share-count difference.
export function sameShareCounts(bars,raw,quotes,supplements){
  return bars.slice(-11).every(b=>{
    const q=quotes.get(b.date)?.get(raw.stock);
    if(!q||q.market!==raw.market)return false;
    if(q.volume===b.volume)return true;
    const add=supplements.get(b.date);
    if(raw.market!=='TPEX'||!add||add.meta.date!==b.date||add.rows.get(raw.stock)?.volume!==b.volume)return false;
    const evidence=raw.officialArchiveEvidence.sourceDays.find(r=>r.date===b.date);
    return evidence?.source===add.meta.sourceUrl&&evidence.sourceSha256===add.meta.sourceSha256;
  });
}

export async function build(root='data',getReceipt=fetchExRights){
  const read=p=>readFile(resolve(root,p));
  const market=JSON.parse(await read('market/latest.json')),date=market.tradeDateIso;
  const manifestBytes=await read('research/manifest.json');
  const manifest=history.inspectManifest(JSON.parse(manifestBytes),date);
  const calendar=JSON.parse(await read('market/research-calendar.json'));
  const dates=manifest.researchSessions.slice(-26);
  assert.equal(dates.length,26);
  assert.deepEqual(calendar.dates.slice(-26),dates);
  assert.equal(calendar.verified,true);
  assert.equal(calendar.sourceSnapshotDate,date);
  assert.equal(calendar.sourceSnapshotHash,market.contentSha256);
  assert.equal(manifest.snapshotContentSha256,market.contentSha256);
  assert.equal(manifest.universe,market.rows.length);
  checkedQuotes(market,date);
  const snapshots=await loadReferenceSnapshots(dates,resolve(root,'market/archive'));
  assert.equal(snapshots.get(date)?.contentSha256,market.contentSha256);
  const quotes=new Map(dates.map(d=>[d,checkedQuotes(snapshots.get(d),d)]));
  const supplements=new Map();
  for(const d of dates.slice(-11)){
    const snapshot=snapshots.get(d);
    if(snapshot.sourceMeta?.tpexQuotes?.source!=='TPEX_OTC_BY_DATE')continue;
    const rows=new Map(quotes.get(d));
    const meta=await overlayTpexAmount(rows,snapshot,resolve(root,'ai-screen/tpex/'+d+'.json'));
    if(meta)supplements.set(d,{rows,meta});
  }
  const ranges=[];
  // Separate requests stay within each exchange's supported date span.
  for(let start=0;start<dates.length;){
    let end=Math.min(start+12,dates.length-1);
    while(Date.parse(dates[end])-Date.parse(dates[start])>31*86400000)end--;
    ranges.push([dates[start],dates[end]]);
    start=end+1;
  }
  const sources={};
  for(const board of ['TWSE','TPEX']){
    sources[board]=[];
    for(const [start,end] of ranges){
      const receipt=await getReceipt({market:board,start,end});
      assert.ok(queryExRightsWindow(receipt,{market:board,code:'2330',dates:[start,end].filter((v,i,a)=>a.indexOf(v)===i)}));
      assert.equal(receipt.start,start);assert.equal(receipt.end,end);
      assert.ok(receipt.rows.every(([d])=>dates.includes(d)));
      sources[board].push(receipt);
      console.log('EX_RIGHTS',board,start,end,receipt.count);
    }
  }
  const limits=market.exclusionStatus;
  const blocked=new Set(limits?.ready===true&&limits.date===date?
    ['twseCodes','tpexCodes','specialCodes'].flatMap(k=>limits[k]??[]).map(String):[]);
  const records={},counts={};
  for(const {code,market:board} of market.rows){
    const e=manifest.stocks[code];
    assert.ok(/^\d{4}$/.test(code)&&e.code===code&&e.path===date+'/'+code+'.json'&&e.market===board);
    const bytes=await read('research/'+e.path);
    assert.equal(sha(bytes),e.sha256);
    const record={market:board,sha256:e.sha256,state:'HISTORY'};
    if(e.ready){
      const raw=history.inspectReport(JSON.parse(bytes),manifest,code);
      const bars=verifiedEducationBars(raw);
      record.state=checkWindow({bars,dates,code,market:board,quotes,receipts:sources[board]});
      if(record.state==='ALIGNED'){
        // Price comparability is independent of volume admission. Even a stock
        // without an entryGuard can have a verified ATR for the chart and /size.
        const skipAtr=raw.corporateActions?.some(e=>!e?.date||e.date>=dates[0]&&e.date<=date);
        // Cross-check the exact share counts, without assuming an unverified
        // inclusion/exclusion of block trades. Never compare mixed feeds.
        record.sameVolume=sameShareCounts(bars,raw,quotes,supplements);
        // Existing admission requires the original latest snapshot to match.
        // Supplemental volume can restore support, never override admission.
        if(record.sameVolume && quotes.get(date).get(code).volume===bars.at(-1).volume &&
           bars.at(-1).volume>=1e6 && bars.slice(-6,-1).reduce((a,b)=>a+b.volume,0)>=5e6)
          record.entryGuard=entryFromBars(bars,{redFlag:blocked.has(code),skipAtr});
        if(!skipAtr){
          const {atr14,atrPct}=record.entryGuard??atrFields(bars);
          if(atr14>0)Object.assign(record,{atr14,atrPct});
        }
      }
    }
    records[code]=record;
    counts[record.state]=(counts[record.state]||0)+1;
  }
  const data={schema:'PRICE_WINDOW_V1',date,dates,snapshotHash:market.contentSha256,
    historyManifestHash:sha(manifestBytes),dailyHashes:dates.map(d=>snapshots.get(d).contentSha256),
    volumeReceipts:[...supplements.values()].map(s=>s.meta),sources,counts,records};
  console.log('Verified window',dates[0],date,counts,'2385',records['2385']?.state);
  return {...data,contentSha256:sha(JSON.stringify(data))};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const root=process.argv[2]||'data',target=resolve(root,'price-check/latest.json');
  const data=await build(root);
  await mkdir(dirname(target),{recursive:true});
  await writeFile(target+'.tmp',JSON.stringify(data)+'\n');
  await rename(target+'.tmp',target);
}
