'use strict';

// Observe transport only: never intercept, replay or modify scanner requests.
function observeDayTradeTransport(page) {
  const groups=new Map(), attempts=new Map(), pending=new Set();
  const started=Date.now();
  function target(req) {
    const u=new URL(req.url());
    if(!u.hostname.endsWith('.workers.dev')||u.searchParams.get('market')!=='DEEP_SCAN')return null;
    const profile=u.searchParams.get('profile')||'FULL';
    if(!['CORE','FULL','DAILY_ONLY','MOMENTUM_LITE'].includes(profile))return null;
    const codes=(u.searchParams.get('codes')||'').split(',').filter(x=>/^\d{4,6}$/.test(x));
    return {profile,codes};
  }
  function record(req,kind,status) {
    const t=target(req);if(!t)return;
    const key=t.profile+'|'+kind+'|'+status;
    const g=groups.get(key)||{profile:t.profile,kind,status,count:0,times:[],rowsOk:0,rowsFailed:0,parseFailed:0};
    g.count++;
    const timing=req.timing();if(Number.isFinite(timing.responseEnd)&&timing.responseEnd>=0)g.times.push(timing.responseEnd);
    groups.set(key,g);
    for(const code of t.codes){const k=t.profile+'|'+code;attempts.set(k,(attempts.get(k)||0)+1);}
    return g;
  }
  page.on('requestfinished',req=>{
    if(!target(req))return;
    const work=(async()=>{
      const res=await req.response();
      const g=record(req,'http',res?.status()??0);
      if(!g||!res?.ok())return;
      try {
        const body=await res.json();
        if(!Array.isArray(body.results)){g.parseFailed++;return;}
        for(const row of body.results)if(row?.ok===true)g.rowsOk++;else g.rowsFailed++;
      }catch(_){g.parseFailed++;}
    })().catch(()=>{});
    pending.add(work);work.finally(()=>pending.delete(work));
  });
  page.on('requestfailed',req=>{
    const message=req.failure()?.errorText||'';
    const kind=/TIMEOUT|TIMED[_ -]?OUT/i.test(message)?'timeout':/ABORT|CANCEL/i.test(message)?'aborted':'network';
    record(req,kind,0);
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
    console.log('DAYTRADE_TRANSPORT_DIAGNOSTIC='+JSON.stringify({elapsedMs:Date.now()-started,summary,profiles}));
  };
}

module.exports={observeDayTradeTransport};
