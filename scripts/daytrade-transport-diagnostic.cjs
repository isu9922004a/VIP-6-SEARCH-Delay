'use strict';

// Observe transport only: never intercept, replay or modify scanner requests.
function observeDayTradeTransport(page) {
  const groups=new Map(), attempts=new Map(), pending=new Set(), samples=new Map();
  const started=Date.now();
  function target(req) {
    const u=new URL(req.url());
    if(!u.hostname.endsWith('.workers.dev'))return null;
    const profile=u.searchParams.get('profile')||'FULL';
    if(!['CORE','FULL','DAILY_ONLY','MOMENTUM_LITE'].includes(profile))return null;
    const direct=u.searchParams.has('stock')&&(profile==='FULL'||profile==='CORE'&&u.searchParams.get('mode')==='SCAN_LITE');
    if(!direct&&u.searchParams.get('market')!=='DEEP_SCAN')return null;
    const codes=(u.searchParams.get(direct?'stock':'codes')||'').split(',').filter(x=>/^\d{4,6}$/.test(x));
    return {profile,codes,endpoint:u.origin+u.pathname,transport:direct?'stock':'market'};
  }
  function record(req,kind,status) {
    const t=target(req);if(!t)return;
    const key=t.profile+'|'+t.transport+'|'+kind+'|'+status;
    const g=groups.get(key)||{profile:t.profile,transport:t.transport,kind,status,count:0,times:[],rowsOk:0,rowsFailed:0,parseFailed:0,rowFailures:{}};
    g.count++;
    const timing=req.timing();if(Number.isFinite(timing.responseEnd)&&timing.responseEnd>=0)g.times.push(timing.responseEnd);
    groups.set(key,g);
    for(const code of t.codes){const k=t.profile+'|'+code;attempts.set(k,(attempts.get(k)||0)+1);}
    return g;
  }
  function recordRowFailure(group,row,details){
    group.rowsFailed++;
    const message=String(row?.failureCode||'')+' '+String(row?.error||row?.error_name||'');
    const reason=/CPU_LIMIT|CPU.*(?:LIMIT|EXCEEDED)|RESOURCE|資源/i.test(message)?'resource':
      /TIMEOUT|TIMED[_ ]?OUT|逾時/i.test(message)?'timeout':
      /HTTP[_ ]?429|RATE[_ ]?LIMIT|限流/i.test(message)?'rate-limit':
      /DATA|HISTORY|STALE|資料不足|日期/i.test(message)?'data':'other';
    group.rowFailures[reason]=(group.rowFailures[reason]||0)+1;
    capture(details,row,reason);
  }
  function capture({target,request,response,code},row,reason){
    if(!code)return;
    const key=[code,target.profile,target.transport,reason].join('|');
    const count=attempts.get(target.profile+'|'+code)||1;
    if(samples.has(key)){samples.get(key).attempts=count;return;}
    if(samples.size>=80)return;
    const hop=row?.diagnostic?.attempts?.at(-1);
    let upstreamEndpoint=null;
    try{const u=new URL(hop?.requestUrl);upstreamEndpoint=u.origin+u.pathname;}catch{}
    samples.set(key,{code,profile:target.profile,transport:target.transport,endpoint:target.endpoint,
      httpStatus:response?.status()??0,cors:response?.headers?.()['access-control-allow-origin']??null,
      elapsedMs:Math.max(0,Math.round(request.timing().responseEnd)),attempts:count,reason,
      failureCode:row?.failureCode||null,message:String(row?.error||row?.error_name||'').slice(0,320),
      upstreamEndpoint,upstreamHttpStatus:hop?.httpStatus??null,
      upstreamResponsePreview:String(hop?.preview||'').slice(0,240),
      date:row?.data?.closeDate||row?.closeDate||null,
      historyBars:row?.data?.dailySeries?.length??row?.dailySeries?.length??null,
      market:row?.data?.market||row?.market||null,
      fields:Object.keys(row?.data||row||{}).slice(0,32)});
  }
  page.on('requestfinished',req=>{
    const targetRequest=target(req);if(!targetRequest)return;
    const work=(async()=>{
      const res=await req.response();
      const g=record(req,'http',res?.status()??0);
      if(!g)return;
      const details={target:targetRequest,request:req,response:res};
      if(!res?.ok()){
        const message=await res?.text?.().catch(()=>null);
        for(const code of targetRequest.codes)capture({...details,code},{error:message},'http-error');
        return;
      }
      try {
        const body=await res.json();
        if(g.transport==='stock'){
          const code=targetRequest.codes[0];
          const matching=String(body?.stock||body?.code||'')===code;
          const profileOk=g.profile==='CORE'?body?.scanLiteProfile?.profile==='CORE':!!body?.decisionLayer&&!!body?.actionGate;
          if(matching&&profileOk&&!body?.error){g.rowsOk++;capture({...details,code},body,'transport-success');}
          else recordRowFailure(g,body,{...details,code});
          return;
        }
        if(!Array.isArray(body.results)){g.parseFailed++;return;}
        for(const [index,row] of body.results.entries()){
          const code=String(row?.code||targetRequest.codes[index]||'');
          if(row?.ok===true){g.rowsOk++;if(g.rowsOk<=6)capture({...details,code},row,'transport-success');}
          else recordRowFailure(g,row,{...details,code});
        }
      }catch(_){g.parseFailed++;}
    })().catch(()=>{});
    pending.add(work);work.finally(()=>pending.delete(work));
  });
  page.on('requestfailed',req=>{
    const message=req.failure()?.errorText||'';
    const kind=/TIMEOUT|TIMED[_ -]?OUT/i.test(message)?'timeout':/ABORT|CANCEL/i.test(message)?'aborted':'network';
    if(!record(req,kind,0))return;
    const t=target(req);
    for(const code of t.codes)capture({target:t,request:req,code},{error:message},kind);
  });
  return async()=>{
    await Promise.allSettled([...pending]);
    const summary=[...groups.values()].map(({times,...g})=>{
      times.sort((a,b)=>a-b);
      const q=p=>times.length?Math.round(times[Math.ceil(p*times.length)-1]):null;
      return {...g,timed:times.length,p50Ms:q(.5),p95Ms:q(.95),maxMs:q(1)};
    });
    const profiles={};
    for(const [key,n] of attempts){
      const profile=key.split('|')[0];
      const p=profiles[profile]??={uniqueCodes:0,repeatedCodes:0,attempts:0,maxAttempts:0};
      p.uniqueCodes++;p.attempts+=n;if(n>1)p.repeatedCodes++;p.maxAttempts=Math.max(p.maxAttempts,n);
    }
    const result={elapsedMs:Date.now()-started,summary,profiles,samples:[...samples.values()]};
    console.log('DAYTRADE_TRANSPORT_DIAGNOSTIC='+JSON.stringify(result));
    return result;
  };
}

module.exports={observeDayTradeTransport};
