// V9.32 browser scan cache adapter. The caller must validate completed session and archive before setting verified=true. Never use this as the Telegram server-side archive.
// Storage adapter accepts the Storage interface; errors fail open to normal scanning.
export function createStrategyScanCache(storage) {
  const prefix='shito:strategy-scan:v1:';
  function canonical(v){
    if(v===null||typeof v==='string'||typeof v==='boolean')return v;
    if(typeof v==='number'&&Number.isFinite(v))return v;
    if(Array.isArray(v))return v.map(canonical);
    if(v&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)){
      return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
    }
    throw new TypeError('Invalid cache parameter');
  }
  function key(meta){
    if(!meta||!/^20\d{2}-\d{2}-\d{2}$/.test(meta.date)||new Date(meta.date+'T00:00:00Z').toISOString().slice(0,10)!==meta.date)throw new TypeError('Invalid session date');
    if(![1,2,3,4,5,6].includes(meta.strategy)||typeof meta.ruleVersion!=='string'||!meta.ruleVersion.trim()||typeof meta.scope!=='string'||!meta.scope.trim()||typeof meta.snapshotVersion!=='string'||!meta.snapshotVersion.trim())throw new TypeError('Missing cache identity');
    return prefix+JSON.stringify(canonical({date:meta.date,strategy:meta.strategy,ruleVersion:meta.ruleVersion,scope:meta.scope,snapshotVersion:meta.snapshotVersion,params:meta.params??{}}));
  }
  function valid(entry,k){return entry?.schema===1&&entry.key===k&&entry.verified===true&&(entry.status==='complete'||entry.status==='partial-finalized')&&entry.result!==null&&typeof entry.result==='object'&&Number.isFinite(entry.savedAt);}
  return {
    read(meta,{force=false}={}){if(force)return null;try{const k=key(meta);const raw=storage.getItem(k);if(raw===null)return null;const entry=JSON.parse(raw);return valid(entry,k)?entry:null;}catch{return null;}},
    write(meta,{status,verified,result}={}){try{const k=key(meta);const entry={schema:1,key:k,status,verified,result:canonical(result),savedAt:Date.now()};if(!valid(entry,k))return false;storage.setItem(k,JSON.stringify(entry));return true;}catch{return false;}},
    remove(meta){try{storage.removeItem(key(meta));return true;}catch{return false;}}
  };
}

// IndexedDB persistence for large full-market results. Reuse the exact same
// identity/validation rules as the synchronous adapter. Storage failures never
// block scanning. Keep at most one finalized identity per strategy and scope.
export function createIndexedStrategyScanCache(indexedDB) {
  let opening;
  function db() {
    if (!opening) opening=new Promise((resolve,reject)=>{
      let settled=false;
      const timer=setTimeout(()=>fail(Error('IndexedDB open timeout')),2500);
      function fail(error){if(settled)return;settled=true;clearTimeout(timer);reject(error);}
      let request;
      try{request=indexedDB.open('shito-strategy-scan-v932',1);}catch(error){fail(error);return;}
      request.onupgradeneeded=()=>{
        if(settled){try{request.transaction?.abort();}catch(_){}return;}
        if(!request.result.objectStoreNames.contains('scans'))request.result.createObjectStore('scans');
      };
      request.onsuccess=()=>{
        const database=request.result;
        if(settled){database.close();return;}
        settled=true;clearTimeout(timer);
        database.onversionchange=()=>{database.close();opening=undefined;};
        resolve(database);
      };
      request.onerror=()=>fail(request.error);
      request.onblocked=()=>fail(Error('IndexedDB blocked'));
    }).catch(e=>{opening=undefined;throw e;});
    return opening;
  }
  function keyOf(meta) {
    let key;
    createStrategyScanCache({getItem:k=>{key=k;return null;}}).read(meta);
    if(!key)throw Error('Invalid cache identity');
    return key;
  }
  async function tx(mode,action){
    const database=await db();
    return new Promise((resolve,reject)=>{
      const t=database.transaction('scans',mode);
      let result,settled=false;
      const timer=setTimeout(()=>{
        if(settled)return;
        try{t.abort();}catch(_){}
        finish(false,Error('IndexedDB transaction timeout'));
      },5000);
      function finish(ok,value){
        if(settled)return;settled=true;clearTimeout(timer);
        if(ok)resolve(value);else reject(value);
      }
      t.oncomplete=()=>finish(true,result);
      t.onabort=t.onerror=()=>finish(false,t.error||Error('IndexedDB transaction failed'));
      try { action(t.objectStore('scans'),v=>{result=v;}); }
      catch(e){try{t.abort();}catch(_){}finish(false,e);}
    });
  }
  return {
    async read(meta,{force=false}={}){
      if(force)return null;
      try{
        const key=keyOf(meta);
        let raw=await tx('readonly',(s,done)=>{const r=s.get(key);r.onsuccess=()=>done(r.result??null);});
        if(raw instanceof Blob)raw=await new Response(raw.stream().pipeThrough(new DecompressionStream('gzip'))).text();
        return createStrategyScanCache({getItem:()=>raw}).read(meta);
      }catch{return null;}
    },
    async write(meta,entry){
      try{
        const key=keyOf(meta);let raw;
        if(!createStrategyScanCache({setItem:(_k,v)=>{raw=v;}}).write(meta,entry))return false;
        if(raw.length>15*1024*1024){
          const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
          raw=await new Response(stream).blob();
          if(raw.size>15*1024*1024)return false;
        }
        await tx('readwrite',(s)=>{
          s.put(raw,key);
          const c=s.openKeyCursor();
          c.onsuccess=()=>{const cursor=c.result;if(!cursor)return;
            if(typeof cursor.key==='string'&&cursor.key!==key&&cursor.key.startsWith('shito:strategy-scan:v1:')){
              try{const old=JSON.parse(cursor.key.slice('shito:strategy-scan:v1:'.length));if(old.strategy===meta.strategy&&old.scope===meta.scope)s.delete(cursor.key);}catch{}
            }
            cursor.continue();
          };
        });
        return true;
      }catch{return false;}
    },
    async remove(meta){
      try{const key=keyOf(meta);await tx('readwrite',s=>s.delete(key));return true;}catch{return false;}
    }
  };
}
