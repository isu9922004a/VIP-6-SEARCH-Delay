import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {getAvailableRank,getWebStrategyRank} from './core.mjs';
import {readDatedRank} from '../postclose-dashboard-v933.mjs';
const date='2026-12-03',snapshotHash='a'.repeat(64),version='V9.34',strategy=1;
const hash=s=>createHash('sha256').update(s).digest('hex');
const history=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:snapshotHash,universe:2});
const row={code:'1477',name:'測試樣本',date,close:100};
const market={tradeDateIso:date,marketCoverageReady:true,contentSha256:snapshotHash,rows:[row,{code:'1478'}]};
const rank={schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',strategy,date,total:2,snapshotHash,historyManifestHash:hash(history),
 auditMode:'production',testedVersion:version,complete:false,scanned:2,planned:2,deferred:0,unavailable:1,formal:1,
 coverage:{data:1,failed:0,pending:0,deferred:0,unparsed:0},rows:[row],observations:[],top8:[row]};
const raw=JSON.stringify(rank),receipt={schema:'WEB_STRATEGY_SINGLE_RECEIPT_V1',strategy,date,version,snapshotHash,historyManifestHash:hash(history),sha256:hash(raw)};
const stub=proof=>new Map([
 ['data/research/manifest.json',history],['data/market/research-calendar.json',JSON.stringify({verified:true,sourceSnapshotDate:date,sourceSnapshotHash:snapshotHash,dates:[date]})],
 ['data/web-strategy-ranks/'+date+'/manual-strategy-1.json',raw],['data/web-strategy-ranks/'+date+'/manual-strategy-1.receipt.json',JSON.stringify(proof)]
]);
const fetcher=data=>async url=>{const p=new URL(url).pathname.replace(/^\/VIP-6-SEARCH-Delay\//,'');return data.has(p)?new Response(data.get(p)):new Response(null,{status:404});};
test('same-date partial manual rank shows verified candidates, and scheduled/global read stays unavailable',async()=>{
 const f=fetcher(stub(receipt));
 const r=await getAvailableRank(1,date,f);
 assert.equal(r.ready,true);assert.equal(r.complete,false);assert.match(r.text,/1477 測試樣本/);assert.match(r.text,/非完整市場排名/);
 assert.equal((await getWebStrategyRank(1,date,f,{requireManifest:true})).ready,false);
 assert.equal((await getWebStrategyRank(1,date,f,{independent:true})).ready,false);
});
test('mismatched date or checksum are unavailable rather than zero',async()=>{
 for(const bad of [{...receipt,date:'2026-12-02'},{...receipt,sha256:'b'.repeat(64)}])
  assert.equal((await getAvailableRank(1,date,fetcher(stub(bad)))).ready,false);
});
test('website status uses verified same-date individual receipt without claiming full scope',async()=>{
 const files=stub(receipt),r=await readDatedRank({strategy,market,date,version,readText:async path=>{if(!files.has(path))throw Error('not found');return files.get(path)}});
 assert.equal(r.key,'partial');assert.equal(r.date,date);
});
test('fourth strategy can use its independently signed same-session rank',async()=>{
 const {webStrategyRules,webStrategyNames}=await import('../web-strategy-rank-archive-v932.mjs');
 const fourthRow={...row,score:55,grade:'B',distancePct:3};
 const rank4={...rank,strategy:4,rows:[fourthRow],top8:[fourthRow],ruleVersion:webStrategyRules[4],strategyName:webStrategyNames[4],generatedAt:date+'T13:00:00Z'};
 const bytes=JSON.stringify(rank4);
 const data=stub(receipt);
 const stem='data/web-strategy-ranks/'+date+'/manual-strategy-4';
 data.set(stem+'.json',bytes);
 data.set(stem+'.receipt.json',JSON.stringify({...receipt,strategy:4,sha256:hash(bytes)}));
 const result=await getAvailableRank(4,date,fetcher(data));
 assert.equal(result.dailyRank?.strategy,4);
 assert.equal(result.complete,false);
 data.set(stem+'.receipt.json',JSON.stringify({...receipt,strategy:4}));
 assert.equal((await getAvailableRank(4,date,fetcher(data))).ready,false);
});
