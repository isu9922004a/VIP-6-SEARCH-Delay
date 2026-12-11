import {customRanks} from './custom-ranks-v947.mjs';
// Candidate delivery helper. Caller must verify allowed subscribed chat, current completed session, full source archives, and use existing escaped HTML chunker. Storage is per recipient Durable Object. Acknowledged segments are not repeated; ambiguous network ACK may still duplicate after lease expiration.
export function buildDailyParts({date,market,strategies,supplemental,chunk}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||market?.date!==date||market.verified!==true||!market.text?.trim()||!Array.isArray(strategies)||strategies.length!==6||typeof chunk!=='function')return null;
 const parts=chunk('🔔【每日盤後自動推播｜'+date+'】\n\n'+market.text);
 for(let i=0;i<6;i++){
  const r=strategies[i];
  if(r?.strategy!==i+1||r.date!==date||r.verified!==true||typeof r.complete!=='boolean'||!Number.isSafeInteger(r.formal)||r.formal<0||!Number.isSafeInteger(r.unavailable)||r.unavailable<0||(r.complete&&r.unavailable!==0)||!Array.isArray(r.rows)||r.rows.length!==r.formal||!Array.isArray(r.observations)||typeof r.name!=='string'||!r.name.trim()||[...r.rows,...r.observations].some(x=>typeof x!=='string'||!x.trim()))return null;
  const lines=[String(i+1)+'｜'+r.name+'｜'+date,'正式候選 '+r.formal+' 檔｜資料不足 '+r.unavailable+' 檔',r.complete?'完整市場核驗':'非完整市場排名',...r.rows.map((x,j)=>(j+1)+'. '+x)];
  if(!r.formal)lines.push(r.complete?'本日無符合條件股票。':'已核對範圍無候選，不代表全市場零入選。');
  if(r.observations.length)lines.push('觀察名單（不列正式候選）',...r.observations.map((x,j)=>(j+1)+'. '+x));
  parts.push(...chunk(lines.join('\n')));
 }
 if(supplemental!==undefined){
  for(const n of [7,8]){
   const candidate=supplemental[n-7], rank=candidate?.dailyRank;
   const valid=candidate?.ready===true&&rank?.verified===true&&rank.strategy===n&&rank.date===date&&rank.name===customRanks[n].name&&
      Number.isSafeInteger(rank.formal)&&rank.formal>=0&&Number.isSafeInteger(rank.unavailable)&&rank.unavailable>=0&&
      typeof rank.complete==='boolean'&&rank.complete===(rank.unavailable===0)&&Array.isArray(rank.rows)&&rank.rows.length===rank.formal&&
      rank.rows.every(row=>typeof row==='string'&&row.trim());
   const lines=[n+'｜'+customRanks[n].name+'｜'+date];
   if(valid){
    lines.push('正式候選 '+rank.formal+' 檔｜資料不足 '+rank.unavailable+' 檔',rank.complete?'完整市場核驗':'部分市場核驗，非完整市場排名',...rank.rows.map((row,i)=>(i+1)+'. '+row));
    if(!rank.formal)lines.push(rank.complete?'本日無符合條件股票。':'已核對範圍無候選，不代表全市場零入選。');
   }else lines.push('正式榜單尚未核驗，不使用舊資料。');
   parts.push(...chunk(lines.join('\n')));
  }
 }
 parts.push(...chunk('以上僅供盤後研究參考，不構成買賣建議。'));
 return parts.every(x=>typeof x==='string'&&x.length>0&&x.length<=4096)?parts:null;
}
// Freeze the report once per recipient/session. Each segment is a separate
// storage value, so a large report does not exceed the per-value DO limit.
export async function deliverDailyParts({storage,date,parts,send,now=Date.now,leaseMs=120000,maxParts=12,makeId=()=>crypto.randomUUID()}){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(parts)||!parts.length||parts.length>512||parts.some(x=>typeof x!=='string'||!x.length||x.length>4096)||!Number.isInteger(maxParts)||maxParts<1||maxParts>32||!Number.isFinite(leaseMs)||leaseMs<30000)throw Error('INVALID_DAILY_PARTS');
 const key='daily-delivery-v932-split:'+date;
 const segment=i=>key+':part:'+String(i).padStart(4,'0');
 let delivered=0;
 // Initialize atomically; a retry must resume the original report, not a
 // newly generated version with a different sequence of messages.
 await storage.transaction(async t=>{
  if(await t.get(key))return;
  for(let i=0;i<parts.length;i++)await t.put(segment(i),parts[i]);
  await t.put(key,{date,total:parts.length,next:0,lease:null,createdAt:now()});
 });
 for(let i=0;i<maxParts;i++){
  const claim=await storage.transaction(async t=>{
   const state=await t.get(key);
   if(!state)throw Error('DAILY_STATE_MISSING');
   if(state.next>=state.total)return {status:'complete',next:state.next,total:state.total};
   if(state.lease&&state.lease.until>now())return {status:'busy',next:state.next,total:state.total};
   const index=state.next,text=await t.get(segment(index));
   if(typeof text!=='string'||!text.length||text.length>4096)throw Error('DAILY_SEGMENT_MISSING');
   const token=makeId();state.lease={token,until:now()+leaseMs};
   await t.put(key,state);return {status:'claimed',token,index,text,total:state.total};
  });
  if(claim.status!=='claimed')return {...claim,delivered};
  try{await send(claim.text,claim.index,claim.total);}
  catch(e){await storage.transaction(async t=>{const s=await t.get(key);if(s?.lease?.token===claim.token){s.lease=null;await t.put(key,s);}});return {status:'retry',next:claim.index,total:claim.total,delivered};}
  const ack=await storage.transaction(async t=>{
   const s=await t.get(key);if(s?.lease?.token!==claim.token||s.next!==claim.index)return false;
   s.next++;s.lease=null;await t.put(key,s);
   await t.delete(segment(claim.index));
   return true;
  });
  if(!ack)return {status:'uncertain',next:claim.index,total:claim.total,delivered};
  delivered++;if(claim.index+1===claim.total)return {status:'complete',next:claim.total,total:claim.total,delivered};
 }
 const s=await storage.get(key);return {status:'pending',next:s.next,total:s.total,delivered};
}
