/* V9.57 independent admission. Historical scanner formula bytes stay intact.
 * All inputs below are bound to the same official snapshot + manifest receipt. */
(function(root){'use strict';
 if(root.ShitouLiquidityV957)return;
 const base=root.document.baseURI;
 let current=null,job=null,requested=null;
 const dateOf=x=>String(x??'').replaceAll('-','');
 const unavailable=()=>({status:'DATA',pass:false,reasons:['同日流動性資料尚未核驗']});
 async function ensure({market,date,manifestText,signal}={}){
  const read=async path=>{const r=await fetch(new URL(path,base),{cache:'no-store',signal:signal||AbortSignal.timeout(12000)});if(!r.ok)throw Error(path+' 尚未核驗');return r.text();};
  try{
   market=market||JSON.parse(await read('data/market/latest.json'));
   date=date||market.tradeDateIso;
   const key=market.contentSha256+'|'+date;
   if(requested!==key){current=null;requested=key;job=null;}
   if(job)return await job;
   const pending=(async()=>{
    const mod=await import(new URL('strategy-liquidity-v957.mjs',base).href);
    const [raw,h]=await Promise.all([read('data/strategy-liquidity/latest.json'),manifestText===undefined?read('data/research/manifest.json'):manifestText]);
    const history=JSON.parse(h),hash=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(h));
    const historyManifestHash=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
    if(history.verified!==true||history.date!==date||history.snapshotContentSha256!==market.contentSha256)return null;
    const artifact=await mod.verifyLiquidityArtifact(JSON.parse(raw),{market,date,historyManifestHash});
    if(requested!==key)return null;
    current=artifact?{artifact,market:new Map(market.rows.map(q=>[q.code,q])),key}:null;
    return artifact;
   })();
   job=pending;
   return await pending;
  }catch{return null;}
  finally{job=null;}
 }
 function entry(code,date,daytrade=false,quote=null){
  const a=current?.artifact,q=current?.market.get(String(code));
  if(!a||dateOf(a.date)!==dateOf(date)||!q)return unavailable();
  if(quote&&(dateOf(quote.quoteDate)!==dateOf(date)||quote.market!==q.market||
    ['open','high','low','close','volume'].some(k=>quote[k]!==q[k])))return unavailable();
  return a.records[String(code)]?.[daytrade?'daytrade':'swing']||unavailable();
 }
 function rejectBase(result,g){
  if(g.pass||!result||!result.eligible)return result;
  return {...result,eligible:false,status:g.status==='DATA'?'DATA':'REJECT',
    reason:g.reasons.join('；'),liquidityV957:g};
 }
 function strong(){
  const F=root.ShitouStrongStockFilterV47,P=root.ShitouScanPolicy5328;
  if(F&&!F.MODEL.endsWith('-V958-REVIEW'))root.ShitouStrongStockFilterV47=Object.freeze({...F,MODEL:F.MODEL+'-V957-LIQ-V958-REVIEW',
    evaluate(report,d,q){const r=F.evaluate(report,d,q),code=q?.code||report?.stock,g=entry(code,d,false,q),base=rejectBase(r,g);
      if(!base?.eligible)return base;
      const review=current?.artifact?.records?.[code]?.breakoutReviewV958;
      if(current?.artifact?.breakoutReviewPolicy!=='POSTCLOSE_BREAKOUT_REVIEW_V958'||!review||review.status==='DATA')return {...base,status:'DATA',eligible:false,reason:'同日突破風險資料待核驗'};
      if(review.status==='WAIT')return {...base,eligible:false,status:'REJECT',selectionParked:true,breakoutReviewV958:review,reason:review.reasons.join('；'),selectionDecision:{...base.selectionDecision,state:'WATCH',rank:1,formalEligible:false,reasons:review.reasons}};
      return {...base,breakoutReviewV958:review,risk:[...(base.risk||[]),...review.warnings]};}});
  if(P&&!P.liquidityPolicyV957)root.ShitouScanPolicy5328=Object.freeze({...P,liquidityPolicyV957:true,
    classify(code,q,sector,meta){
      const prior=P.classify(code,q,sector,meta);if(prior.excluded)return prior;
      const g=meta?.snapshotContentSha256===current?.artifact?.snapshotHash?entry(code,meta?.targetTradeDate||meta?.completedTradeDate,false,q):unavailable();
      return g.pass?prior:{...prior,excluded:true,key:g.status==='FAIL'?'ILLIQUID':'UNKNOWN',reason:g.reasons.join('；')};
    }});
 }
 function primary(){
  for(const name of ['momentumCandidateV3768','dayTradeCandidateV1']){
   const original=root[name];if(typeof original!=='function'||original.liquidityV957)continue;
   const wrapped=function(...args){
    const c=original.apply(this,args);if(!c||!c.eligible)return c;
    const r=c.report||args[0],code=String(c.code||r?.stock||r?.code||''),d=root.ShitouSelectionDataV2?.getSnapshot?.()?.date||r?.marketDate||r?.closeDate;
    let q=null;try{q=root.ShitouSelectionDataV2?.context(code)?.q;}catch{}
    const snapshot=root.ShitouSelectionDataV2?.getSnapshot?.();
    const g=snapshot?.meta?.snapshotContentSha256===current?.artifact?.snapshotHash&&q?entry(code,d,name==='dayTradeCandidateV1',q):unavailable();
    if(g.pass)return c;
    return {...c,liquidityV957:g,eligible:false,waitingC:false,formalLaunchEligible:false,
      safeEligible:false,top3Eligible:false,hardGateFail:g.status==='FAIL',reason:g.status==='DATA'?'DATA_INVALID':'V957_LIQUIDITY',
      hardFails:[...(c.hardFails||[]),...g.reasons],selectionDecision:{state:g.status==='DATA'?'DATA':'EXCLUDE',rank:g.status==='DATA'?3:4,formalEligible:false,reasons:g.reasons}};
   };wrapped.liquidityV957=true;root[name]=wrapped;
  }
 }
 root.ShitouLiquidityV957=Object.freeze({ensure,entry,strong,primary});
 strong();
 if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',primary,{once:true});else primary();
})(globalThis);
