'use strict';
// TEST-ONLY synthetic admission evidence. Never used by a production builder.
// Uses explicit synthetic prior-day averages to exercise the display contract;
// current quote volumes and the snapshot/manifest hashes are not substituted.
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x).digest('hex');
const policy={version:'STRATEGY_LIQUIDITY_V957',minTodayShares:1000000,minPrior5AverageShares:1000000,minDaytradeTurnoverNTD:50000000};
function makeLiquidityFixture(market,historyText,{priorLots=1000}={}){
 const records={},counts={swing:{PASS:0,FAIL:0,DATA:0},daytrade:{PASS:0,FAIL:0,DATA:0}};
 for(const q of market.rows){
  const metrics={todayLots:q.volume/1000,prior5AverageLots:priorLots,turnoverNTD:q.officialTradeValue??null};
  const state=kind=>q.volumeUnit!=='shares'||!Number.isSafeInteger(q.volume)?'DATA':
   q.volume<1000000||priorLots<1000?'FAIL':kind==='daytrade'?(q.tradeValueSource!=='OFFICIAL_REPORTED'||!Number.isSafeInteger(q.officialTradeValue)?'DATA':q.officialTradeValue<50000000?'FAIL':'PASS'):'PASS';
  const gate=kind=>{const status=state(kind);counts[kind][status]++;return {status,pass:status==='PASS',reasons:status==='PASS'?[]:['synthetic fixture liquidity'],metrics,policy:policy.version};};
  records[q.code]={code:q.code,market:q.market,swing:gate('swing'),daytrade:gate('daytrade'),historySha256:'c'.repeat(64)};
 }
 const payload={schema:policy.version,date:market.tradeDateIso,snapshotHash:market.contentSha256,historyManifestHash:sha(historyText),policy,universe:market.rows.length,counts,records};
 return {...payload,contentSha256:sha(JSON.stringify(payload))};
}
module.exports={makeLiquidityFixture};
// For rolling current-session browser acceptance, build from actual official files.
async function currentLiquidity(root,market){
 const fs=require('node:fs/promises'),path=require('node:path');
 const {buildLiquidity}=await import('../build-strategy-liquidity-v957.mjs');
 const manifestBytes=await fs.readFile(path.join(root,'data/research/manifest.json'));
 return buildLiquidity({market,manifestBytes,load:p=>fs.readFile(path.join(root,'data/research',p)),expectedDate:market.tradeDateIso});
}
module.exports.currentLiquidity=currentLiquidity;
