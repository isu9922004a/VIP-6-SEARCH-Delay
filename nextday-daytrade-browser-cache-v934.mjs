import {readNextDayResult} from './nextday-daytrade-result-v1.mjs';
import {createIndexedStrategyScanCache} from './strategy-scan-cache-v932.mjs';

// One browser-page coordinator for the V9.34 rank preview and the native
// next-day scanner. The persisted key and cryptographic verification remain
// identical to the native scanner's V9.33 cache.
const inFlight=new Map();
let last, cache;

function waitFor(promise,signal){
  if(!signal)return promise;
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const abort=()=>{cleanup();reject(signal.reason);};
    const cleanup=()=>signal.removeEventListener('abort',abort);
    signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{cleanup();resolve(value);},error=>{cleanup();reject(error);});
  });
}

export async function readBrowserNextDayResult({market,release,verifyMarket,readText,force=false,signal}){
  signal?.throwIfAborted();
  const key={strategy:2,scope:'all',date:release.date,ruleVersion:release.rules,
    snapshotVersion:market.contentSha256,params:{archive:release.contentSha256}};
  const id=JSON.stringify([market.tradeDateIso,key,release.marketSha256,release.path]);
  // Revalidate each caller's market and release, even on an in-memory hit.
  if(!force&&last?.id===id)
    return readNextDayResult({market,release,verifyMarket,readText,cached:last.scan});
  if(!force&&inFlight.has(id)){
    const scan=await waitFor(inFlight.get(id),signal);
    signal?.throwIfAborted();
    // A partial result must not become an in-memory complete result.
    if(!scan.complete)return readNextDayResult({market,release,verifyMarket,readText});
    return readNextDayResult({market,release,verifyMarket,readText,cached:scan});
  }
  if(force&&last?.id===id)last=undefined;
  cache ||= createIndexedStrategyScanCache(globalThis.indexedDB);
  const work=async()=>{
    let raw;
    const scan=await readNextDayResult({market,release,verifyMarket,readText:async path=>{
      signal?.throwIfAborted();
      const saved=await cache.read(key,{force});
      if(typeof saved?.result?.raw==='string'){
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
          new TextEncoder().encode(saved.result.raw))),b=>b.toString(16).padStart(2,'0')).join('');
        if(hash===release.contentSha256)return saved.result.raw;
      }
      signal?.throwIfAborted();
      raw=await readText(path);
      return raw;
    }});
    signal?.throwIfAborted();
    if(scan.complete){
      if(raw)await cache.write(key,{verified:true,status:'complete',result:{raw}});
      signal?.throwIfAborted();
      last={id,scan};
    }
    return scan;
  };
  const task=work();
  if(!force)inFlight.set(id,task);
  try{return await task;}
  finally{if(inFlight.get(id)===task)inFlight.delete(id);}
}
