// Read-only health view. Does not run scans, change strategy eligibility or write caches.
import {webStrategyNames, webStrategyArchiveDigest, validateWebStrategyRank} from './web-strategy-rank-archive-v932.mjs';

const dateRx = /^\d{4}-\d{2}-\d{2}$/;
const hashRx = /^[a-f0-9]{64}$/;
const numbers = Object.keys(webStrategyNames).map(Number);
async function readAsset(path, fetcher) {
  const response = await fetcher(path);
  if (!response?.ok) throw Error('資料尚未發布');
  const bytes = await response.arrayBuffer();
  return {bytes, doc:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))};
}
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
  .map(n=>n.toString(16).padStart(2,'0')).join('');

export async function loadVerifiedStrategyRanks({date, snapshotHash, version}, fetcher = fetch) {
  const unknown = strategy => ({strategy, name:webStrategyNames[strategy], date:null,status:'unverified',rows:[]});
  if (!dateRx.test(date || '') || !hashRx.test(snapshotHash || '') || !/^V9\.\d+$/.test(version || ''))
    return numbers.map(unknown);
  const root = './data/web-strategy-ranks/'+date+'/';
  let manifest, base;
  try {
    const [{doc:m},history] = await Promise.all([
      readAsset(root+'manifest.json',fetcher),
      readAsset('./data/research/manifest.json',fetcher)
    ]);
    const h=history.doc;
    if(h.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||h.verified!==true||h.date!==date||
       h.snapshotContentSha256!==snapshotHash||!Number.isSafeInteger(h.universe)||h.universe<=0)
      return numbers.map(unknown);
    manifest=m;
    base={date,version,snapshotHash,universe:h.universe,historyManifestHash:await digest(history.bytes)};
    if (!webStrategyArchiveDigest(manifest,{...base,strategy:1})) return numbers.map(unknown);
  } catch (_) {return numbers.map(unknown);}
  return Promise.all(numbers.map(async strategy=>{
    try{
      const context={...base,strategy};
      const {doc,bytes}=await readAsset(root+'strategy-'+strategy+'.json',fetcher);
      const expected=webStrategyArchiveDigest(manifest,context);
      if(!expected || await digest(bytes)!==expected || !validateWebStrategyRank(doc,context)) return unknown(strategy);
      return {strategy, name:webStrategyNames[strategy], date:doc.date, status:doc.complete?'complete':'partial',rows:doc.rows};
    }catch(_){return unknown(strategy);}
  }));
}

export async function auditStrategyDates(context,fetcher){
  return (await loadVerifiedStrategyRanks(context,fetcher)).map(({rows,...health})=>health);
}
