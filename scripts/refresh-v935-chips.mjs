import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {publish} from './publish-v930-chips.mjs';

export function assertChipsRefreshHead(chips,market,calendar,index){
 assert.match(market?.contentSha256??'',/^[0-9a-f]{64}$/);
 assert.equal(market.marketCoverageReady,true,'current market snapshot is incomplete');
 assert.equal(index?.completed,true,'current index is incomplete');
 assert.equal(index.closeDate,market.tradeDateIso,'index and equity snapshots differ');
 assert.equal(calendar?.verified,true,'current exchange calendar is not verified');
 assert.equal(calendar.sourceSnapshotDate,market.tradeDateIso,'calendar belongs to a different market snapshot date');
 assert.equal(calendar.sourceSnapshotHash,market.contentSha256,'calendar is not bound to the current snapshot');
 assert.equal(calendar.dates?.at(-1),market.tradeDateIso,'market snapshot is not the latest verified trading session');
 assert.equal(chips?.tradeDate,market.tradeDateIso,'market data advanced after candidate verification');
 assert.equal(chips.sourceSnapshotHash,market.contentSha256,'market snapshot content changed after candidate verification');
 assert.equal(chips.productionReady,true,'chips release is not publishable');
 assert.ok(chips.files?.institution&&chips.files?.relative&&chips.files?.institutionStocks,
   'required V9.35 data files were not built');
}

export function refreshChips(dir,destination='data/chips'){
 return publish(dir,{destination,relative:true,institution:true,institutionStocks:true,credit:true,
   allowPendingCredit:process.env.V935_ALLOW_PENDING_CREDIT==='1',holders:true,borrow:true,falseBreak:true});
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [command,dir,destination]=process.argv.slice(2);
 if(command==='validate-head'){
  const json=async file=>JSON.parse(await readFile(path.join(dir||'.',file),'utf8'));
  assertChipsRefreshHead(...await Promise.all([
   json('data/chips/manifest.json'),json('data/market/latest.json'),json('data/market/research-calendar.json'),json('data/index/TAIEX.json')
  ]));
 }else{
  assert.equal(command,'build');
  assert.ok(dir,'missing verified source work directory');
  await refreshChips(dir,destination);
 }
}
