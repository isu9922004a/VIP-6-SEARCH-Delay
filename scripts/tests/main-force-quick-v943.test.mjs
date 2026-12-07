import assert from 'node:assert/strict';
import test from 'node:test';
import {verifyMainForceQuick} from '../../strategy-main-force-quick-v943.mjs';
const date='2026-12-04',snapshotHash='a'.repeat(64),historyManifestHash='b'.repeat(64);
const row={code:'3706',name:'神達',close:59.4,score:70.59,grade:'B',distancePct:.34};
const bundle={snapshotRows:3,map:new Map([['3706',{quoteDate:date,close:59.4}],['2330',{}],['2454',{}]]),
 meta:{source:'VERIFIED_OFFICIAL_ARCHIVE',completedTradeDate:date,marketCoverageReady:true,quoteSourcesReady:{twse:true,tpex:true},snapshotContentSha256:snapshotHash,historyManifestFingerprint:historyManifestHash}};
const rank={schema:'MAIN_FORCE_LIFELINE_RANK_ARCHIVE_V1',strategy:'MAIN_FORCE_LIFELINE_COST_V1',date,snapshotHash,historyManifestHash,
 total:3,formal:1,complete:false,unavailable:1,candidates:[row],top8:[row]};
test('same-day partial ranking accepted; verified complete zero stays distinct',()=>{
 assert.equal(verifyMainForceQuick(rank,bundle),rank);
 const all={...rank,complete:true,unavailable:0,formal:0,candidates:[],top8:[]};
 assert.equal(verifyMainForceQuick(all,bundle),all);
});
test('fails closed for old or inconsistent archive and market sources',()=>{
 for(const change of [{date:'2026-12-03'},{snapshotHash:'c'.repeat(64)},{historyManifestHash:'d'.repeat(64)},
  {formal:2},{total:2},{unavailable:3},{complete:true},{top8:[{...row,score:0}]},{candidates:[{...row,close:50}]},
  {candidates:[row,row],formal:2,top8:[row,row]},{candidates:[{...row,grade:'C'}]}])
   assert.equal(verifyMainForceQuick({...rank,...change},bundle),null);
 assert.equal(verifyMainForceQuick(rank,{...bundle,meta:{...bundle.meta,quoteSourcesReady:{twse:true,tpex:false}}}),null);
});
