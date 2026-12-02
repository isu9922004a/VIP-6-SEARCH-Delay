// Transport only. Preserve core's existing dated archive and checksum guards.
const SITE='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const TTL=300000,MAX_ENTRIES=24,MAX_BYTES=32*1024*1024;
export function createDataFetcher(env,{preferExternal=false,bypassCache=false,externalFetch=(u,o)=>fetch(u,o),clock=Date.now}={}){
 const fallback=new URL(env.DATA_FALLBACK_URL||SITE);
 if(fallback.protocol!=='https:'||fallback.username||fallback.password||fallback.search||fallback.hash)throw Error('INVALID_DATA_FALLBACK_URL');
 if(!fallback.pathname.endsWith('/'))fallback.pathname+='/';
 return async (input,init={})=>{
  const u=new URL(String(input)),prefix=new URL(SITE).pathname;
  if(u.origin!==new URL(SITE).origin||!u.pathname.startsWith(prefix+'data/')||u.search||u.hash||/%|\\/.test(u.pathname))throw Error('INVALID_STATIC_DATA_PATH');
  const relative=u.pathname.slice(prefix.length),external=new URL(relative,fallback).href,internal='https://site-assets.internal/'+relative;
  const options={...init,redirect:'manual'};
  const binding=env.SITE_ASSETS;
  const sources=[...(binding?.fetch?[()=>binding.fetch(internal,options)]:[]),()=>externalFetch(external,options)];
  if(preferExternal&&binding?.fetch)sources.reverse();
  let last;
  for(const source of sources){
   try{const response=await source();if(!response.ok){last=response;continue;}
    // Reject successful HTML/error documents before choosing a source.
    const bytes=await response.arrayBuffer();JSON.parse(new TextDecoder().decode(bytes));
    return new Response(bytes,{status:200,headers:{'content-type':'application/json'}});
   }catch(e){last=e;}
  }
  if(last instanceof Response)return last;
  throw Error('STATIC_SOURCE_UNAVAILABLE');
 };
}
// Small byte-bounded LRU per isolate. Bypass never reads an old entry.
const cache=new Map();let size=0;
export function cachedFetcher(env,options={}){
 const fetcher=createDataFetcher(env,options),clock=options.clock||Date.now;
 return async (u,init)=>{
  const key=String(u),now=clock();
  // Never cache the externally preferred scheduled fetch or explicit refresh.
  if(options.preferExternal||options.bypassCache)return fetcher(u,init);
  // Cache scoped to one configured source and binding identity (not chat).
  const existing=cache.get(key);
  if(existing&&existing.env===env&&existing.expires>now){cache.delete(key);cache.set(key,existing);return new Response(existing.bytes,{headers:{'content-type':'application/json'}});}
  if(existing){cache.delete(key);size-=existing.bytes.byteLength;}
  const response=await fetcher(u,init);if(!response.ok)return response;
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength<=MAX_BYTES){const replaced=cache.get(key);if(replaced){size-=replaced.bytes.byteLength;cache.delete(key);}cache.set(key,{env,bytes,expires:clock()+TTL});size+=bytes.byteLength;
   while(cache.size>MAX_ENTRIES||size>MAX_BYTES){const [k,v]=cache.entries().next().value;cache.delete(k);size-=v.bytes.byteLength;}
  }
  return new Response(bytes,{headers:{'content-type':'application/json'}});
 };
}
export function escapeHtml(value){return String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
export function pickChineseCompanyName(...values){return values.find(v=>typeof v==='string'&&/[\u4e00-\u9fff]/.test(v))?.trim()||'中文名稱待確認';}
export function constantTimeEqual(a,b){if(typeof a!=='string'||typeof b!=='string')return false;let d=a.length^b.length;const length=Math.max(a.length,b.length);for(let i=0;i<length;i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;}
// Plain text is escaped before HTML delivery. Split on code points, never entities.
export function htmlChunks(text,max=4096){const chunks=[];let part='';for(const char of String(text??'')){const e=escapeHtml(char);if(part.length+e.length>max){chunks.push(part);part='';}part+=e;}if(part||!chunks.length)chunks.push(part||'暫無資料');return chunks;}
