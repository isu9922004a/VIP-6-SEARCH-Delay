// Beginner wording only. Never set or change a candidate, score, verdict,
// strategy threshold, stop or entry price from this presentation helper.
const price=x=>x.toFixed(2)+' 元',positive=x=>Number.isFinite(x)&&x>0;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(n=>n.toString(16).padStart(2,'0')).join('');
// Same existing ordinary-stock +3% opening caution as the TG report.
// This is a price display conversion, not a new threshold.
export function openingCautionPrice(close){
 if(!positive(close))return null;
 const cents=Math.ceil(Math.round(close*100)*103/100);
 const tick=cents<1000?1:cents<5000?5:cents<10000?10:cents<50000?50:cents<100000?100:500;
 return Math.ceil(cents/tick)*tick/100;
}
export async function loadEntryLight(readText,{raw,proof,release,snapshotHash}={}){
 try{
  if(!raw||!proof||!release||raw.closeDate!==proof.date||raw.stock!==proof.code||raw.market!==proof.market||release.date!==raw.closeDate||
    release.snapshotHash!==snapshotHash||release.records?.[raw.stock]?.sha256!==proof.sha256)return null;
  const {contentSha256,...x}=JSON.parse(await readText('data/telegram-lights.json'));
  if(x.schema!=='TG_LIGHTS_V1'||x.date!==raw.closeDate||x.snapshotHash!==snapshotHash||x.historyManifestHash!==release.historyManifestHash||
     x.priceHash!==await hash(JSON.stringify(release))||!hex(x.liquidityHash)||!hex(x.restrictionHash)||!hex(contentSha256)||
     contentSha256!==await hash(JSON.stringify(x))||!Array.isArray(x.green)||!Array.isArray(x.near))return null;
  const green=x.green.find(r=>r.code===raw.stock),near=x.near.find(r=>r.code===raw.stock);
  if(green&&near)return null;
  if(green&&Array.isArray(green.plans)&&green.plans.length&&green.plans.every(p=>['BREAKOUT','RETEST'].includes(p.id)&&positive(p.triggerPrice)&&positive(p.stopPrice)&&p.triggerPrice>p.stopPrice))
   return {state:'GREEN'};
  if(near&&Array.isArray(near.reasons)&&near.reasons.length&&near.reasons.every(s=>typeof s==='string'&&s.trim()))return {state:'NEAR',reasons:near.reasons};
  return !green&&!near?{state:'NOT_LISTED'}:null;
 }catch{return null;}
}
export function beginnerEntryHint({raw,guard,levels=[],light,eligibleEvidence=false}={}){
 const close=raw?.close;
 if(!eligibleEvidence||!positive(close)||!guard||guard.close!==close||!positive(guard.priorHigh)||typeof guard.watch!=='boolean'||
   !Array.isArray(guard.reasons)||guard.breakout!==(close>guard.priorHigh))return {
   state:'PENDING',lines:['目前：同日進場／流動性條件尚待核對，先不買。','等什麼：等正式盤後資料完成，不用舊價或自行猜買點。']};
 const original=Array.isArray(levels)?levels:[],far=original.find(x=>x.actionState==='NO_ENTRY'&&x.stopTooFar);
 const noEntry=original.find(x=>x.actionState==='NO_ENTRY'&&x.statusText?.startsWith('只是觀察價'));
 const cancelled=original.some(x=>x.actionState==='CANCELLED');
 // These descriptions are derived, not another traffic light. Green/near
 // name is used only when the existing, hash-bound light receipt supplied it.
 const reason=guard.reasons.filter(x=>typeof x==='string'&&x.trim()).join('、');
 let state='WAIT',current;
 if(guard.redFlag||guard.failedDefense||far||cancelled){
  state='NO_CHASE';current='暫不追價'+(far?'：原計畫停損過遠':guard.redFlag?'：交易限制未解除':guard.failedDefense||cancelled?'：原突破曾失守':'');
 }else if(light?.state==='GREEN'&&!guard.watch&&!noEntry){
  state='CHECK';current='原收盤條件符合；下一交易日仍需重新確認';
 }else if(light?.state==='NEAR'||guard.watch){current='等待確認'+(reason?'：'+reason:'');}
 else if(noEntry){state='NO_CHASE';current='暫不追價：原風險條件未過關';}
 else{current=light?.state==='NOT_LISTED'?'未列入原收盤綠／黃燈名單，先觀察':'買進資格待核對，先觀察';}
 const prior=guard.priorHigh,open=openingCautionPrice(close);
 const next=guard.breakout?'等拉回 '+price(prior)+' 附近，收盤守穩才重新觀察。':
  '等帶量收盤高於 '+price(prior)+'，盤中碰到不算。';
 return {state,lines:['目前：'+current+'。','等什麼：'+next+'若開高到 '+price(open)+' 以上（+3% 警戒），先等拉回。',
 '什麼情況不買：前高沒守住、放量回落或原風險條件仍未過關，就不把觀察價當買點。若原計畫失守，取消舊計畫；不是即時買賣指令。']};
}
