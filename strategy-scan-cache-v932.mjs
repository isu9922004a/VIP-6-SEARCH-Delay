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
