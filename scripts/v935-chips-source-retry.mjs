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
 fetcher=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onRetry=()=>{}
}={}){
 for(let attempt=1;attempt<=3;attempt++){
  let response;
  try{
   response=await fetcher(url,{redirect:'error',headers:{Accept:'application/json','User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(30000)});
  }catch(err){
   if(attempt===3||!['TimeoutError','TypeError'].includes(err?.name))throw err;
   const delay=attempt*2500;onRetry({attempt,delay,error:String(err.message??err)});
   await sleep(delay);
   continue;
  }
  if(attempt===3||!transient.has(response.status))return response;
  const delay=retryDelay(response,attempt*2500);
  // Do not issue another request if the upstream asks for a long pause.
  if(delay>15000)return response;
  await response.body?.cancel().catch(()=>{});
  onRetry({attempt,delay,status:response.status});
  await sleep(delay);
 }
}
