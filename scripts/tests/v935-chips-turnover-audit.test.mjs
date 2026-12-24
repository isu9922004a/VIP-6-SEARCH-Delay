import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {classifyTradeValue,extractDatedTurnover,fetchDatedTurnoverBytes} from '../v935-chips-turnover-audit.mjs';
const date='2026-11-13';
for(const [market,code] of [['TWSE','2330'],['TPEX','8069']]){
  test('parses verified official '+market+' raw quote receipt without estimating turnover',()=>{
    const bytes=gunzipSync(fs.readFileSync(new URL('../fixtures/v932-source-'+date+'-'+market+'.json.gz',import.meta.url)));
    const source=extractDatedTurnover(bytes,market,date),bar=source.records[code];
    assert.ok(bar.tradeValue>0&&bar.volume>0);
    assert.throws(()=>extractDatedTurnover(bytes,market,'2026-11-12'));
    const priced={date,code,market,close:bar.close,volumeShares:bar.volume,priceSource:source.url,priceSourceSha256:source.sha256};
    const archive={bar,evidence:{date,source:source.url,sourceSha256:source.sha256}};
    const check=x=>classifyTradeValue({priced,archive,source,...x});
    assert.equal(check({}),'exact');
    assert.equal(check({source:{...source,sha256:'a'.repeat(64)}}),'rawVersionOnly');
    assert.equal(check({source:{...source,records:{[code]:{...bar,volume:bar.volume+1000}}}}),'volumeChanged');
    assert.equal(check({source:{...source,records:{[code]:{...bar,high:bar.high+1}}}}),'ohlcChanged');
    assert.equal(check({source:{...source,records:{[code]:{...bar,tradeValue:0}}}}),'missingQuote');
    assert.equal(check({source:{...source,market:'OTHER'}}),'missingSource');
    assert.equal(check({archive:{...archive,evidence:{...archive.evidence,sourceSha256:'a'.repeat(64)}}}),'missingArchive');
  });
}

test('historical turnover retries a response-body timeout at the same official URL without transforming bytes',async()=>{
  const calls=[], waits=[], retry=[], original=Buffer.from('official response\n');
  const result=await fetchDatedTurnoverBytes('TPEX',date,{
    fetcher:async (url,options)=>{
      calls.push(url);
      assert.equal(options.redirect,'error');
      if(calls.length<3)return {ok:true,status:200,arrayBuffer:async()=>{throw new DOMException('body stalled','TimeoutError');}};
      return new Response(original);
    },
    sleep:async ms=>waits.push(ms),log:line=>retry.push(line)
  });
  assert.deepEqual(result,original);
  assert.equal(calls.length,3);
  assert.equal(new Set(calls).size,1);
  assert.match(calls[0],/^https:\/\/www\.tpex\.org\.tw\//);
  assert.deepEqual(waits,[2500,5000]);
  assert.equal(retry.length,2);
});
test('a terminal official HTTP failure cannot substitute a turnover receipt',async()=>{
  let attempts=0;
  await assert.rejects(fetchDatedTurnoverBytes('TPEX',date,{
    fetcher:async()=>{attempts++;return new Response('',{status:404});},
    sleep:async()=>assert.fail('no retry on a terminal response')
  }),/HTTP 404/);
  assert.equal(attempts,1);
});

test('a prior successful historical audit supplies exact dated bytes only on transient transport failure',async()=>{
  const {mkdtemp,mkdir,writeFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {sourceUrl}=await import('../build-official-research-history.mjs');
  const {loadHistoricalAuditReceipt,retrieveDatedTurnover}=await import('../v935-chips-turnover-audit.mjs');
  const dir=await mkdtemp(join(tmpdir(),'turnover-historical-'));
  try{
    const root=join(dir,'turnover-audit'),market='TPEX',current='2026-11-23',prior='2026-11-20';
    await mkdir(root);
    const bytes=gunzipSync(fs.readFileSync(new URL('../fixtures/v932-source-'+date+'-'+market+'.json.gz',import.meta.url)));
    const {records,...receipt}=extractDatedTurnover(bytes,market,date);
    const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
    const summary={schema:'V935_TURNOVER_MATCH_AUDIT_V1',tradeDate:prior,dates,expectedReceipts:40,verifiedReceipts:40,
      summaries:dates.map(d=>({date:d,sources:['TWSE','TPEX'].map(m=>d===date&&m===market?
        {...receipt,verified:true}:{date:d,market:m,verified:true,url:sourceUrl(m,d),sha256:'a'.repeat(64)})}))};
    const rawPath=join(root,date+'-'+market+'.raw'),summaryPath=join(root,'summary.json');
    await writeFile(rawPath,bytes);await writeFile(summaryPath,JSON.stringify(summary));
    const priorDir=dir,priorRunId='1234';
    const timeout=async()=>{throw new DOMException('timeout','TimeoutError');};
    const got=await retrieveDatedTurnover(market,date,current,{fetchBytes:timeout,priorDir,priorRunId});
    assert.deepEqual(got.bytes,bytes);
    assert.equal(got.source.sha256,receipt.sha256);
    assert.equal(got.provenance.auditTradeDate,prior);
    assert.equal(got.provenance.runId,priorRunId);
    const live=await retrieveDatedTurnover(market,date,current,{fetchBytes:async()=>bytes,priorDir,priorRunId});
    assert.equal(live.provenance,undefined);
    assert.equal(live.source.sha256,receipt.sha256);
    await assert.rejects(retrieveDatedTurnover(market,date,current,{fetchBytes:async()=>{throw Error('TPEX 成交額 HTTP 404');},priorDir,priorRunId}),/404/);
    await assert.rejects(retrieveDatedTurnover(market,date,current,{fetchBytes:async()=>Buffer.from('malformed'),priorDir,priorRunId}));
    assert.equal(await loadHistoricalAuditReceipt(dir,market,date,date,priorRunId),null);
    assert.equal(await loadHistoricalAuditReceipt(dir,market,date,prior,priorRunId),null);
    assert.equal(await loadHistoricalAuditReceipt(dir,market,date,current,''),null);
    assert.equal(await loadHistoricalAuditReceipt(dir,'TWSE',date,current,priorRunId),null);
    await writeFile(rawPath,Buffer.concat([bytes,Buffer.from(' ')]));
    assert.equal(await loadHistoricalAuditReceipt(dir,market,date,current,priorRunId),null);
    await writeFile(rawPath,bytes);
    const partial={...summary,verifiedReceipts:39};
    await writeFile(summaryPath,JSON.stringify(partial));
    assert.equal(await loadHistoricalAuditReceipt(dir,market,date,current,priorRunId),null);
    await assert.rejects(retrieveDatedTurnover(market,date,current,{fetchBytes:timeout,priorDir,priorRunId}),/timeout/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
