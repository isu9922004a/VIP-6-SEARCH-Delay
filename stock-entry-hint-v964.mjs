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
   state:'PENDING',lines:['現在先不買｜成交量等進場條件還沒核對完成。','等什麼：等正式盤後資料完成，不用舊價或自行猜買點。']};
 const original=Array.isArray(levels)?levels:[],far=original.find(x=>x.actionState==='NO_ENTRY'&&x.stopTooFar);
 const noEntry=original.find(x=>x.actionState==='NO_ENTRY'&&x.statusText?.startsWith('只是觀察價'));
 const cancelled=original.some(x=>x.actionState==='CANCELLED');
 // These descriptions are derived, not another traffic light. Green/near
 // name is used only when the existing, hash-bound light receipt supplied it.
 const reason=guard.reasons.filter(x=>typeof x==='string'&&x.trim()).map(x=>x==='短線過熱'?'短線漲太快':x).join('、');
 let state='WAIT',current;
 if(guard.redFlag||guard.failedDefense||far||cancelled){
  state='NO_CHASE';current='現在先不買｜'+(far?'原計畫停損太遠，買進風險過大':guard.redFlag?'交易限制未解除':guard.failedDefense||cancelled?'原突破曾失守，不能沿用舊買點':'暫不追價');
 }else if(light?.state==='GREEN'&&!guard.watch&&!noEntry){
  state='CHECK';current='今天收盤條件符合；下一交易日仍需重新確認，不直接追價';
 }else if(light?.state==='NEAR'||guard.watch){current='現在先不買｜'+(reason?reason+'，':'')+'等待確認';}
 else if(noEntry){state='NO_CHASE';current='現在先不買｜原風險條件未過關';}
 else{current=light?.state==='NOT_LISTED'?'現在先不買｜未列入原收盤綠／黃燈名單':'現在先不買｜買進資格待核對';}
 const prior=guard.priorHigh,open=openingCautionPrice(close);
 const next=guard.breakout?'等股價拉回 '+price(prior)+'附近，收盤守穩才重新觀察。':
  '等收盤高於 '+price(prior)+'，成交量也要跟上；盤中碰到不算。';
 // Keep the original price references and statuses paired, without creating a new range or trigger.
 const planLines=original.filter(x=>['BREAKOUT','RETEST'].includes(x?.id)&&['WAIT_CLOSE','CLOSE_CONDITIONS_MET','NO_ENTRY'].includes(x.actionState)&&positive(x.triggerPrice)&&positive(x.stopPrice)&&x.triggerPrice>x.stopPrice)
  .map(x=>{
   const name=x.id==='RETEST'?'拉回再轉強':'突破';
   const available=state==='CHECK'||state==='WAIT'&&light?.state==='NEAR'&&!guard.redFlag&&!guard.failedDefense&&!noEntry;
   const actionable=available&&['WAIT_CLOSE','CLOSE_CONDITIONS_MET'].includes(x.actionState);
   return name+'原計畫｜'+(actionable?'等收盤確認價：':'僅觀察價：')+price(x.triggerPrice)+'；原防守參考：'+price(x.stopPrice)+'，收盤跌破就取消這個計畫。'+(actionable?'':' 這不是買點。');
  });
 return {state,lines:[current+'。','等什麼：'+next,'開盤若達 '+price(open)+'以上（開高3%警戒價），先等拉回。',...planLines,...(!planLines.length?['原防守價：目前沒有已核對且成對的計畫，先不自行猜價。']:[]),
 '什麼情況不買：前高沒守住、放量漲上去卻又跌回來，或原風險條件沒過，就不買。原計畫失守就取消，碰價不等於買點。']};
}
