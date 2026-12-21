import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {loadVerifiedLiquidity,filterRankLiquidity,filterDaytradeScanLiquidity} from '../strategy-liquidity-v957.mjs';
import {validateWebStrategyRank,independentWebRankDigest} from '../web-strategy-rank-archive-v932.mjs';
const root=process.argv[2]||'.';
const readText=async path=>readFile(root+'/'+path,'utf8');
const read=async path=>JSON.parse(await readText(path));
const market=await read('data/market/latest.json'),date=market.tradeDateIso;
const artifact=await loadVerifiedLiquidity({date,market,readText});
if(!artifact)throw Error('V9.57 verified liquidity receipt unavailable');
console.log('V957_OFFICIAL_COVERAGE',date,JSON.stringify(artifact.counts));
if(!artifact.counts.swing.PASS||!artifact.counts.daytrade.PASS)throw Error('No fully verified liquid stocks');
for(const strategy of [1,3,4]){
 try{
  const dir='data/web-strategy-ranks/'+date+'/manual-strategy-'+strategy;
  const text=await readText(dir+'.json'),raw=JSON.parse(text),receipt=await read(dir+'.receipt.json');
  const identity={strategy,date,version:raw.version,snapshotHash:market.contentSha256,historyManifestHash:artifact.historyManifestHash,universe:artifact.universe};
  if(!validateWebStrategyRank(raw,identity)||independentWebRankDigest(receipt,identity)!==createHash('sha256').update(text).digest('hex'))
   throw Error('原榜單收據未核驗');
  const filtered=filterRankLiquidity(raw,artifact);
  if(!filtered)throw Error('流動性過濾失敗');
  console.log('V957_ARCHIVE',strategy,JSON.stringify({before:raw.formal,after:filtered.formal,excluded:filtered.liquidityV957.excluded,pending:filtered.liquidityV957.pending,complete:filtered.complete,excludedCodes:raw.rows.filter(r=>!filtered.rows.some(f=>f.code===r.code)).map(r=>r.code)}));
 }catch(e){console.log('V957_ARCHIVE_PENDING',strategy,e.message);}
}
try {
 const pointer=await read('data/nextday-daytrade/latest.json'),bytes=await readText(pointer.path);
 if(pointer.date!==date||pointer.marketSha256!==market.contentSha256||createHash('sha256').update(bytes).digest('hex')!==pointer.contentSha256)throw Error('原當沖封存收據未核驗');
 const {scan}=JSON.parse(bytes),filtered=filterDaytradeScanLiquidity(scan,artifact);
 if(!filtered)throw Error('當沖流動性過濾失敗');
 console.log('V957_ARCHIVE',2,JSON.stringify({before:scan.candidates.length,after:filtered.candidates.length,excluded:filtered.liquidityV957.excluded,pending:filtered.liquidityV957.pending,complete:filtered.complete}));
}catch(e){console.log('V957_ARCHIVE_PENDING',2,e.message);}
