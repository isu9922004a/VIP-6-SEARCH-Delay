import test from 'node:test';
import assert from 'node:assert/strict';
import {validateLowBaseQuick,loadLowBaseQuick} from '../../strategy-low-base-quick-v943.mjs';

function fixture(){
 const date='2026-12-04',hash='a'.repeat(64),history='b'.repeat(64);
 const candidate={code:'2330',name:'測試股',date,close:210,closePrev:190,ma20:199,ma20Prev:198,volume:3000000,volumePrev:1000000,volumeRatioPrev:3,amount:620000000,gatesPassed:3,sourceHash:'c'.repeat(64),historyFingerprint:'example'};
 const bundle={meta:{marketCoverageReady:true,source:'VERIFIED_OFFICIAL_ARCHIVE',quoteSourcesReady:{twse:true,tpex:true},completedTradeDate:date,snapshotContentSha256:hash,historyManifestFingerprint:history},
  map:new Map([['2330',{quoteDate:date,close:210,volume:3000000}],['1234',{quoteDate:date}]]),snapshotRows:2};
 const rank={schema:'LOW_BASE_BREAKOUT_ARCHIVE_V1',model:'LOW_BASE_VOLUME_BREAKOUT_V1',version:'V9.30-THREE-GATE',date,snapshotHash:hash,historyManifestHash:history,
  total:2,counts:{PASS:1,FAIL:0,EXCLUDED:0,DATA_ERROR:0,INSUFFICIENT_DATA:1},unavailable:1,marketCoverageReady:true,complete:false,zeroConfirmed:false,
  candidates:[candidate],top8:['2330'],fundamentalsConnected:false,fundamentalEvidenceHash:null,performanceBacktest:false};
 return {bundle,rank};
}
test('fast path retains original candidate fields, inclusion, order and partial state',()=>{
 const {bundle,rank}=fixture();
 assert.equal(validateLowBaseQuick(rank,bundle),rank);
 rank.counts.PASS=0;rank.counts.FAIL=1;rank.candidates=[];rank.top8=[];
 assert.equal(validateLowBaseQuick(rank,bundle).zeroConfirmed,false);
 rank.counts.FAIL=2;rank.counts.INSUFFICIENT_DATA=0;rank.unavailable=0;rank.complete=true;rank.zeroConfirmed=true;
 assert.equal(validateLowBaseQuick(rank,bundle).zeroConfirmed,true);
});
test('refuses stale, mismatched or forged fast-path proof and preserves the fallback',()=>{
 for(const mutate of [
  r=>r.date='2026-12-03',r=>r.snapshotHash='d'.repeat(64),r=>r.historyManifestHash='e'.repeat(64),
  r=>r.total++,r=>r.complete=true,r=>r.zeroConfirmed=true,r=>r.candidates[0].ma20=211,
  r=>r.candidates[0].amount=500000000,r=>r.candidates[0].close=220,r=>r.candidates[0].volume=3500000,r=>r.top8=['9999']
 ]){const {bundle,rank}=fixture();mutate(rank);assert.equal(validateLowBaseQuick(rank,bundle),null);}
 const {bundle,rank}=fixture();bundle.meta.quoteSourcesReady.tpex=false;
 assert.equal(validateLowBaseQuick(rank,bundle),null);
});
test('reads one archive with verified unbound market bundle and does not contact a Worker',async()=>{
 const {bundle,rank}=fixture(),controller=new AbortController(),req=[];
 bundle.liquidityV957={date:rank.date,snapshotHash:rank.snapshotHash,records:{2330:{swing:{status:'PASS',pass:true}}}};
 const options={base:'https://site.example/path/',signal:controller.signal,loadBundle:async args=>{
  assert.deepEqual(args,{verifiedScan:true,bind:false,signal:controller.signal});return bundle;
 },fetcher:async (url,opts)=>{req.push(url.href);assert.equal(opts.signal,controller.signal);return new Response(JSON.stringify(rank));}};
 const admitted=await loadLowBaseQuick(options);assert.deepEqual(admitted.candidates,rank.candidates);assert.deepEqual(admitted.top8,rank.top8);assert.equal(admitted.complete,false);assert.equal(admitted.unavailable,rank.unavailable);
 delete bundle.liquidityV957;
 assert.deepEqual(req,['https://site.example/path/data/low-base-breakout/latest.json']);
 assert.equal(await loadLowBaseQuick({...options,fetcher:async()=>new Response(null,{status:404})}),null);
});
