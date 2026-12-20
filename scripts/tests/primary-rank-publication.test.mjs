import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {planPrimaryRank,verifyPrimaryReceipt,verifyRedundantFourthRankPush,verifyFourthRankAggregate} from '../plan-primary-rank-publication.mjs';
const evidence=p=>readFileSync(new URL('../fixtures/'+p,import.meta.url));
const market=JSON.parse(evidence('official-market-20261218-weekend-recovery.json'));
const date='2026-12-18', hash=market.contentSha256;
const calendar={verified:true,sourceSnapshotDate:date,sourceSnapshotHash:hash,dates:['2026-12-17',date]};
const index={completed:true,closeDate:date,tradingCalendar:{verified:true,coverageYear:2026,dates:['2026-12-17',date,'2026-12-21']}};
const history={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:hash,universe:market.rows.length};
const plan=(at,patch={})=>planPrimaryRank({strategy:1,market,calendar,index,historyBytes:JSON.stringify(history),now:new Date(at+'+08:00'),...patch});
test('weekend real recovered market allows #1/#3 without overriding the latest completed trading day',()=>{
 assert.equal(market.generatedAt,'2026-12-20T07:16:53.104Z');
 assert.equal(market.rows.length,1970);
 for(const strategy of [1,3])for(const at of ['2026-12-20T17:00:00','2026-12-21T08:50:00']){
  const got=plan(at,{strategy});assert.equal(got.identity.date,date);assert.equal(got.identity.snapshotHash,hash);
 }
 assert.equal(plan('2026-12-21T16:01:00').action,'WAIT');
 assert.equal(plan('2026-12-20T17:00:00',{calendar:{...calendar,sourceSnapshotHash:'a'.repeat(64)}}).action,'WAIT');
 assert.equal(plan('2026-12-20T17:00:00',{historyBytes:JSON.stringify({...history,universe:1})}).action,'WAIT');
 assert.equal(plan('2026-12-20T17:00:00',{index:{...index,completed:false}}).action,'WAIT');
});
// Preserved production rank and receipt bytes, d774d9ce, data/web-strategy-ranks/2026-12-18.
const raw=evidence('primary-rank-20261218-original.json');
const proof=JSON.parse(evidence('primary-rank-20261218-original.receipt.json'));
const originalMarket=JSON.parse(evidence('official-market-20261218-daytrade-original.json'));
const identity={strategy:1,date,version:proof.version,snapshotHash:originalMarket.contentSha256,historyManifestHash:proof.historyManifestHash,universe:originalMarket.rows.length};
test('actual official receipt is valid for its original bytes only; non-complete zero is never confirmed',()=>{
 const result=verifyPrimaryReceipt(raw,proof,identity);
 assert.ok(result);assert.equal(result.rank.complete,false);assert.equal(result.rank.formal,0);
 assert.ok(result.rank.unavailable>0);assert.equal(result.zeroConfirmed,false);
 assert.equal(verifyPrimaryReceipt(raw,proof,{...identity,snapshotHash:hash}),null);
 assert.equal(verifyPrimaryReceipt(raw,proof,{...identity,historyManifestHash:'d'.repeat(64)}),null);
 assert.equal(verifyPrimaryReceipt(Buffer.concat([raw,Buffer.from(' ')]),proof,identity),null);
});
test('synthetic complete zero is distinct from an unavailable scan or display-only receipt',()=>{
 const rank=JSON.parse(raw);Object.assign(rank,{complete:true,unavailable:0});rank.coverage.data=0;
 const body=JSON.stringify(rank), sha256=createHash('sha256').update(body).digest('hex');
 assert.equal(verifyPrimaryReceipt(body,{...proof,sha256},identity).zeroConfirmed,true);
 assert.equal(verifyPrimaryReceipt(body,{...proof,sha256,schema:'WEB_STRATEGY_DISPLAY_RECEIPT_V1'},identity),null);
});

// Pinned exact aggregate production rank/manifest from e0a484cb8 (12/18).
test('closed-session #4 push is redundant only for exact official rank/manifest bytes; partial remains partial',()=>{
 const raw=evidence('strategy4-20261218-official-rank.json');
 const manifest=JSON.parse(evidence('strategy4-20261218-official-rank.manifest.json'));
 const pinned={strategy:4,date,version:manifest.version,snapshotHash:hash,historyManifestHash:manifest.historyManifestHash,universe:market.rows.length};
 assert.deepEqual(verifyFourthRankAggregate(raw,manifest,pinned),{date,complete:false,unavailable:108});
 const historyBytes=JSON.stringify(history);
 const historyManifestHash=createHash('sha256').update(historyBytes).digest('hex');
 const rebound=JSON.stringify({...JSON.parse(raw),historyManifestHash,historyManifestFingerprint:historyManifestHash});
 const reboundProof={...manifest,historyManifestHash,ranks:{...manifest.ranks,4:createHash('sha256').update(rebound).digest('hex')}};
 const args={raw:rebound,manifest:reboundProof,historyBytes,market,index,calendar,now:new Date('2026-12-20T19:00:00+08:00')};
 assert.deepEqual(verifyRedundantFourthRankPush(args),{date,complete:false,unavailable:108});
 assert.equal(verifyRedundantFourthRankPush({...args,raw:Buffer.concat([Buffer.from(args.raw),Buffer.from(' ')])}),null);
 assert.equal(verifyRedundantFourthRankPush({...args,manifest:{...args.manifest,snapshotHash:'1'.repeat(64)}}),null);
 assert.equal(verifyRedundantFourthRankPush({...args,historyBytes:JSON.stringify({...history,universe:1})}),null);
 assert.equal(verifyRedundantFourthRankPush({...args,now:new Date('2026-12-18T19:00:00+08:00')}),null);
 assert.equal(verifyRedundantFourthRankPush({...args,now:new Date('2026-12-21T16:15:00+08:00')}),null);
});
