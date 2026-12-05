// Never embed an account ID in source. Test mode is an exact Taipei session,
// only an already allowlisted private chat, and still needs existing opt-in.
export function pushMode(env,allowed){
 const ownerMode=env.OWNER_TEST_PUSH==='1';
 if(ownerMode){
   if(env.ALLOW_FULL_PUSH!=='0')return {kind:'off',ids:[]};
   const id=env.OWNER_TEST_PUSH_CHAT_ID,d=env.OWNER_TEST_PUSH_DATE;
   if(typeof id!=='string'||!/^[1-9]\d{0,15}$/.test(id)||!Number.isSafeInteger(Number(id))||
      !allowed(env.TELEGRAM_CHAT_IDS,id)||typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||
      !Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)return {kind:'off',ids:[]};
   return {kind:'owner',ids:[id],date:d};
 }
 if(env.OWNER_TEST_PUSH!==undefined&&env.OWNER_TEST_PUSH!=='0')return {kind:'off',ids:[]};
 if(env.ALLOW_FULL_PUSH!=='1')return {kind:'off',ids:[]};
 return {kind:'full',ids:[...new Set(env.TELEGRAM_CHAT_IDS?.split(',').map(id=>id.trim())
   .filter(id=>allowed(env.TELEGRAM_CHAT_IDS,id))??[])]};
}
export function pushRecipients(mode,{date,minute}){
 if(minute<18*60||(mode.kind==='owner'&&date!==mode.date))return [];
 return mode.ids;
}
