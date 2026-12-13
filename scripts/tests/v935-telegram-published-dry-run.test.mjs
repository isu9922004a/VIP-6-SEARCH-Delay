import test from 'node:test';
import assert from 'node:assert/strict';
import {collectDailyPush} from '../../telegram-bot/worker.mjs';
import {auditPublishedDaily} from '../v935-telegram-published-dry-run.mjs';

const date='2026-12-04';
const at=s=>new Date(date+'T'+s+'Z');
const inputs={now:at('10:00:00'),fetcher:()=>assert.fail('Unexpected network'),
  loadMarket:async()=>({date,text:'盤後資料'}),
  loadRank:async(strategy,d,_f,options)=>{
    assert.equal(d,date);
    assert.equal(options.requireManifest,true);
    return {ready:true,dailyRank:{date,strategy,verified:true,complete:strategy!==1,formal:0,unavailable:strategy===1?2:0,rows:[],observations:[],name:'策略 '+strategy}};
  }};
test('after 18:00 the real collector checks all six ranks without claiming delivery',async()=>{
 const r=await auditPublishedDaily(inputs);
 assert.equal(r.state,'READY_TO_SEND');
 assert.deepEqual(r.verifiedRanks.map(x=>x.strategy),[1,2,3,4,5,6]);
 assert.equal(r.verifiedRanks[0].complete,false);
 // Market + six verified source ranks + the separate grade digest + disclaimer.
 assert.equal(r.parts,9);
 const parts=await collectDailyPush({...inputs,date,loadStrategy:n=>inputs.loadRank(n,date,null,{requireManifest:true})});
 assert.equal(parts.filter(x=>x.includes('9｜沙拉型態｜'+date)).length,1);
 assert.match(parts.at(-2),/同日資料尚未核驗，暫不列榜/);
 assert.equal(r.cronDeliveryVerified,false);
});
test('before 18:00 or on stale market date no ranking or delivery',async()=>{
 const mustNotCall=()=>assert.fail('Unexpected source before gate');
 const early=await auditPublishedDaily({...inputs,now:at('09:59:00'),loadMarket:mustNotCall,loadRank:mustNotCall});
 assert.equal(early.state,'BEFORE_PUSH_WINDOW');
 const stale=await auditPublishedDaily({...inputs,loadMarket:async()=>({date:'2026-12-03'}),loadRank:mustNotCall});
 assert.equal(stale.state,'MARKET_NOT_READY');
});
test('a stale rank or malformed complete-market claim blocks push',async()=>{
 const badDate=await auditPublishedDaily({...inputs,loadRank:async(...args)=>{
   const r=await inputs.loadRank(...args); if(args[0]===3)r.dailyRank.date='2026-12-03';return r;
 }});
 assert.equal(badDate.state,'RANKS_NOT_READY');
 assert.equal(badDate.parts,0);
 const inconsistent=await auditPublishedDaily({...inputs,loadRank:async(...args)=>{
   const r=await inputs.loadRank(...args); if(args[0]===4)r.dailyRank.unavailable=1;return r;
 }});
 assert.equal(inconsistent.state,'REPORT_CONTRACT_REJECTED');
 assert.equal(inconsistent.parts,0);
});
