import test from 'node:test';
import assert from 'node:assert/strict';
import {marketSummary,marketFacts,readDatedRank,rankState,evidenceLines,digest} from '../../postclose-dashboard-v933.mjs';

const date='2026-12-03',hash='a'.repeat(64),market={tradeDateIso:date,marketCoverageReady:true,contentSha256:hash,rows:[{code:'2330'}]};
const bars=Array.from({length:6},(_,i)=>({date:i===5?date:'2026-12-02',close:101+i,volume:100+i*10}));
const history={closeDate:date,close:106,volumeUnit:'shares',dailySeriesMeta:{volumeSource:'TWSE Official FMTQIK'},sourceReceipt:{sha256:hash}};
const checked={ok:true,bars,timing:{expectedDate:date}};
test('summary uses completed close, preceding five volumes, and existing levels',()=>{
 const s=marketSummary(history,checked,{sourceVerified:true,event:{lifeLinePrice:99}},{pressure:{value:110}});
 assert.equal(s.change,1);assert.equal(s.volumeRatio,1.25);assert.equal(s.life,99);assert.equal(s.pressure,110);
 assert.equal(marketSummary(history,{...checked,timing:{expectedDate:'2026-12-04'}}),null);
 assert.equal(marketSummary(history,checked,{sourceVolumeAudit:{uncertain:true}}).volume,null);
 assert.equal(marketSummary(history,checked,{sourceVerified:true,referenceOnly:true,event:{lifeLinePrice:99}}).life,null);
});
test('turnover and breadth require same date, same source receipt and listed-only scope',()=>{
 const facts={schema:'TELEGRAM_TWSE_MARKET_FACTS_V1',date,scope:'TWSE_STOCKS',close:106,indexReceiptSha256:hash,fmtqikSha256:hash,miIndexSha256:hash,turnover:1000,breadth:{up:600,down:300,flat:10}};
 const summary=marketSummary(history,checked);
 assert.deepEqual(marketFacts(facts,history,summary),{turnover:1000,up:600,down:300,flat:10});
 for(const patch of [{scope:'ALL'},{date:'2026-12-02'},{indexReceiptSha256:'b'.repeat(64)},{close:107}])assert.equal(marketFacts({...facts,...patch},history,summary),null);
});
test('partial and missing archives never masquerade as zero candidates',()=>{
 assert.equal(rankState(null).key,'pending');
 assert.equal(rankState({complete:false,formal:0,unavailable:1,top8:[]}).key,'partial');
 assert.equal(rankState({complete:true,formal:0,unavailable:0,top8:[]}).key,'empty');
 assert.equal(rankState({complete:true,formal:1,unavailable:0,top8:[{code:'2330'}]}).key,'verified');
});
test('native fourth-strategy diagnostic accepts only the exact date and market hash',async()=>{
 const archive={schema:'MAIN_FORCE_LIFELINE_RANK_ARCHIVE_V1',date,total:1,snapshotHash:hash,complete:false,unavailable:1};
 const readFor=patch=>async path=>{if(path!=='data/main-force-lifeline/latest.json')throw Error('expected absent');return JSON.stringify({...archive,...patch});};
 assert.equal((await readDatedRank({strategy:4,market,date,readText:readFor({})})).key,'partial');
 assert.equal((await readDatedRank({strategy:4,market,date,readText:readFor({date:'2026-12-02'})})).key,'pending');
});
test('website archive must match row digest and history scope before an empty label',async()=>{
 const base='data/web-strategy-ranks/'+date+'/';
 const history=JSON.stringify({snapshotContentSha256:hash,universe:1});
 const historyManifestHash=await digest(history);
 const archive=JSON.stringify({schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',strategy:1,date,total:1,snapshotHash:hash,historyManifestHash,auditMode:'production',
   testedVersion:'V9.33',complete:true,scanned:1,planned:1,deferred:0,unavailable:0,formal:0,rows:[],observations:[],top8:[],coverage:{data:0,failed:0,pending:0,deferred:0,unparsed:0}});
 const manifest=JSON.stringify({schema:'WEB_STRATEGY_RANK_MANIFEST_V1',date,version:'V9.33',snapshotHash:hash,historyManifestHash,
   ranks:{1:await digest(archive),2:hash,3:hash,4:hash,5:hash,6:hash}});
 const files={[base+'manifest.json']:manifest,[base+'strategy-1.json']:archive,'data/research/manifest.json':history};
 const request=()=>readDatedRank({strategy:1,market,date,version:'V9.33',readText:async path=>files[path]});
 assert.equal((await request()).key,'empty');
 files[base+'strategy-1.json']+=' ';
 assert.equal((await request()).key,'pending');
});
test('candidate detail cites only available strategy fields',()=>{
 const lines=evidenceLines({distancePct:2,grade:'A',score:72},4);
 assert.match(lines[0][1],/72.00/);
 assert.match(evidenceLines({},3)[2][1],/未提供逐檔失效價/);
});
