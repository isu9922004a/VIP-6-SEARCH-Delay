// The final HTTP response must still pass the original date and schema checks.
// Retry a small set of transient responses only, against the same official URL.
const transient=new Set([408,429,500,502,503,504,520,521,522,523,524,525,526]);
function retryDelay(response,step){
 const raw=response.headers.get('Retry-After');
 if(raw===null)return step;
 if(/^\d+$/.test(raw))return Math.max(step,Number(raw)*1000);
 const date=Date.parse(raw);
 return Number.isFinite(date)?Math.max(step,date-Date.now()):step;
}
export async function fetchInstitutionReceipt(url,{
 fetcher=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onRetry=()=>{},timeoutMs=30_000,consume=response=>response
}={}){
 for(let attempt=1;attempt<=3;attempt++){
  let response;
  try{
   response=await fetcher(url,{redirect:'error',headers:{Accept:'application/json','User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(timeoutMs)});
   if(attempt===3||!transient.has(response.status)||retryDelay(response,attempt*2500)>15000){
    // Reading the stream can time out even when response headers arrive.
    return await consume(response);
   }
  }catch(err){
   if(attempt===3||!['TimeoutError','AbortError','TypeError'].includes(err?.name))throw err;
   const delay=attempt*2500;onRetry({attempt,delay,error:String(err.message??err)});
   await sleep(delay);
   continue;
  }
  const delay=retryDelay(response,attempt*2500);
  await response.body?.cancel().catch(()=>{});
  onRetry({attempt,delay,status:response.status});
  await sleep(delay);
 }
}

