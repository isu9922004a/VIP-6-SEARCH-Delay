import {createIndexedStrategyScanCache} from './strategy-scan-cache-v932.mjs';
import {readNextDayResult} from './nextday-daytrade-result-v1.mjs';

let cache;
const pending = new Map();

// Share the immutable archive between the visible dashboard and manual scan.
// Both readers still verify the session, market, digest and rows independently.
export async function readBrowserDayTrade({force=false,signal,readText,...options}) {
  const {market,release} = options;
  const key = {strategy:2,scope:'all',date:release.date,ruleVersion:release.rules,
    snapshotVersion:market.contentSha256,params:{archive:release.contentSha256}};
  try { cache ||= createIndexedStrategyScanCache(globalThis.indexedDB); }
  catch { return readNextDayResult({...options,readText}); }

  let job, downloaded;
  async function load(path) {
    const raw = (await cache.read(key))?.result?.raw;
    if (typeof raw === 'string') {
      const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
      if (Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')===release.contentSha256) return raw;
    }
    signal?.throwIfAborted();
    downloaded = await readText(path);
    return downloaded;
  }
  async function archive(path) {
    signal?.throwIfAborted();
    if (force) {
      downloaded = await readText(path);
      return downloaded;
    }
    const running = pending.get(path);
    if (running) {
      let stop;
      try {
        if (!signal) return await running;
        const cancelled = new Promise((_,reject)=>{
          stop = () => reject(signal.reason);
          signal.addEventListener('abort',stop,{once:true});
        });
        return await Promise.race([running,cancelled]);
      }
      catch (error) {
        // A manual scan may have been stopped while the dashboard was waiting.
        if (error.name !== 'AbortError') throw error;
        signal?.throwIfAborted();
      } finally {
        if (stop) signal.removeEventListener('abort',stop);
      }
    }
    job = load(path);
    pending.set(path,job);
    return job;
  }
  try {
    const result = await readNextDayResult({...options,readText:archive});
    if (result.complete && downloaded && !signal?.aborted) {
      await cache.write(key,{verified:true,status:'complete',result:{raw:downloaded}});
    }
    return result;
  } finally {
    if (job && pending.get(release.path)===job) pending.delete(release.path);
  }
}
