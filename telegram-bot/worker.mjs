import release from '../version-v50.js';
import {allowed,parse,response,getMarket,getWebStrategyRank,taipei,mainKeyboard,keyboardFor,callbackCommand,commands} from './core.mjs';
import {cachedFetcher,constantTimeEqual,htmlChunks} from './transport-v930.mjs';
import {buildDailyParts,buildStrategyParts,dailyDeliveryKey,deliverDailyParts} from './daily-delivery-v932.mjs';
import {marketBrief} from './market-brief-v1.mjs';
const loadPublishedStrategy=(n,date,fetcher)=>getWebStrategyRank(n,date,fetcher,{requireManifest:true});
export async function collectDailyPush({date,now,fetcher,loadMarket=getMarket,loadStrategy=loadPublishedStrategy}){
 const session=taipei(now);
 if(session.date!==date||session.minute<18*60)return null;
 try{
  const market=await loadMarket(fetcher,now,{includeDailyContext:true});
  if(market.date!==date)return null;
  const ranks=[];
  for(let n=1;n<=6;n++){
   const r=await loadStrategy(n,date,fetcher);
   if(r?.ready!==true||!r.dailyRank)return null;
   ranks.push(r.dailyRank);
  }
  return buildDailyParts({date,market:{...market,verified:true},strategies:ranks,chunk:htmlChunks});
 }catch{return null;}
}
export async function collectStrategyPush({date,now,fetcher,loadStrategy=loadPublishedStrategy}){
 const t=taipei(now);
 if(t.date!==date||t.minute<15*60)return null;
 try{
  const results=await Promise.all([1,2,3,4,5,6].map(n=>loadStrategy(n,date,fetcher)));
  if(results.some(r=>r?.ready!==true))return null;
  return buildStrategyParts({date,strategies:results.map(r=>r.dailyRank),chunk:htmlChunks});
 }catch{return null;}
}
export async function deliverPersonalStages({date,now,fetcher,storage,send,loadBrief=marketBrief,loadStrategies=collectStrategyPush}){
 const t=taipei(now);
 if(t.date!==date||t.minute<15*60)return;
 const ready=stage=>storage.get(dailyDeliveryKey(date,stage));
 const finished=state=>state&&state.next>=state.total;
 const market=await ready('market');
 if(!finished(market)){
  const brief=await loadBrief({date,now,fetcher});
  if(!brief)return;
  const result=await deliverDailyParts({storage,date,stage:'market',parts:htmlChunks(brief),send});
  if(result.status!=='complete')return;
 }
 if(finished(await ready('strategies')))return;
 const parts=await loadStrategies({date,now,fetcher});
 if(parts)await deliverDailyParts({storage,date,stage:'strategies',parts,send});
}
const ok=()=>new Response('ok');
const denied=()=>new Response('not found',{status:404});
const configured=e=>!!(e.TELEGRAM_BOT_TOKEN&&e.TELEGRAM_WEBHOOK_SECRET&&e.TELEGRAM_CHAT_IDS);

// Explicit one-recipient mode takes precedence and never widens a malformed target
// to the full allowlist. Subscription and daily source checks still apply.
export function pushRecipients(env){
 const raw=env.TELEGRAM_PERSONAL_PUSH_ID;
 if(raw!==undefined&&raw!==null&&raw!==''){
  const id=String(raw).trim();
  return /^[1-9]\d{0,15}$/.test(id)&&Number.isSafeInteger(Number(id))&&allowed(env.TELEGRAM_CHAT_IDS,id)?[id]:[];
 }
 if(env.ALLOW_FULL_PUSH!=='1')return [];
 return [...new Set(String(env.TELEGRAM_CHAT_IDS||'').split(',').map(x=>x.trim()).filter(x=>allowed(env.TELEGRAM_CHAT_IDS,x)))];
}

async function telegram(env,method,body){const r=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const j=await r.json();if(!r.ok||j.ok!==true)throw Error('Telegram delivery failed');}
async function send(env,id,text,keyboard){const parts=htmlChunks(text);for(const [i,part] of parts.entries())await telegram(env,'sendMessage',{chat_id:id,text:part,parse_mode:'HTML',link_preview_options:{is_disabled:true},...(keyboard&&i===parts.length-1?{reply_markup:keyboard}:{})});}
export function authorizedUpdate(update,env){if(!Number.isSafeInteger(update?.update_id)||update.update_id<0)return null;const q=update.callback_query,m=q?.message||update.message,from=q?q.from:m?.from,id=m?.chat?.id;if(m?.chat?.type!=='private'||from?.id!==id||from?.is_bot||!allowed(env.TELEGRAM_CHAT_IDS,id))return null;const text=q?callbackCommand(q.data):m.text;if(typeof text!=='string'||(q&&(typeof q.id!=='string'||!q.id)))return null;return {kind:'update',id,update:update.update_id,text,...(q?{callbackId:q.id}:{})};}
export async function preferenceReply(cmd,s,env,id){if(cmd.type==='myid')return '你的 Telegram Chat ID：'+id;if(cmd.type==='subscribe'){await s.put('subscribed',true);return pushRecipients(env).includes(String(id))?(env.TELEGRAM_PERSONAL_PUSH_ID?'已登記盤後快報；大盤先發，六套資料核驗後另發完整榜單。':'已登記每日盤後完整日報；六套資料核驗就緒才發送。'):'已登記推播意願；目前自動推播尚未啟用，啟用後才會收到。';}if(cmd.type==='unsubscribe'){await s.put('subscribed',false);return '已取消每日盤後推播。你仍可手動查詢。';}return null;}
export class TelegramState{constructor(ctx,env){this.ctx=ctx;this.env=env;}async fetch(req){const x=await req.json(),id=String(x.id);if(!configured(this.env)||!allowed(this.env.TELEGRAM_CHAT_IDS,id))return denied();const s=this.ctx.storage;if(x.kind==='update'){if(!Number.isSafeInteger(x.update)||x.update<0)return denied();const key='update:'+x.update;const accepted=await s.transaction(async t=>{if(await t.get(key))return false;await t.put(key,Date.now());return true;});if(!accepted)return ok();const cmd=parse(x.text);if(x.callbackId)await telegram(this.env,'answerCallbackQuery',{callback_query_id:x.callbackId}).catch(()=>{});const preference=await preferenceReply(cmd,s,this.env,id);const text=preference??await response(cmd,cachedFetcher(this.env,{bypassCache:cmd.bypassCache===true}),new Date(),cachedFetcher(this.env,{bypassCache:true,preferExternal:true}));await send(this.env,id,text,keyboardFor(cmd));const menuVersion=release.displayCode;if(await s.get('menuVersion')!==menuVersion||cmd.type==='start'){try{await telegram(this.env,'setMyCommands',{scope:{type:'chat',chat_id:Number(id)},commands});await s.put('menuVersion',menuVersion);}catch{/* retry on next authorized update */}}await s.setAlarm(Date.now()+86400000);return ok();}if(x.kind==='push'){
 const now=new Date(),t=taipei(now);
 const personal=!!this.env.TELEGRAM_PERSONAL_PUSH_ID;
 if(!pushRecipients(this.env).includes(id)||t.minute<(personal?15:18)*60||await s.get('subscribed')!==true)return ok();
 const fetcher=cachedFetcher(this.env,{preferExternal:true});
 const sendPart=async(part)=>{
  if(await s.get('subscribed')!==true||!pushRecipients(this.env).includes(id))throw Error('SUBSCRIPTION_ENDED');
  await telegram(this.env,'sendMessage',{chat_id:id,text:part,parse_mode:'HTML',link_preview_options:{is_disabled:true}});
 };
 if(personal)await deliverPersonalStages({date:t.date,now,fetcher,storage:s,send:sendPart});
 else{
  const parts=await collectDailyPush({date:t.date,now,fetcher});
  if(!parts)return ok();
  await deliverDailyParts({storage:s,date:t.date,parts,send:sendPart});
 }
 await s.setAlarm(Date.now()+86400000);
 return ok();
}return denied();}async alarm(){const s=this.ctx.storage;const entries=await s.list({prefix:'update:',limit:1000});const old=[...entries].filter(([,v])=>v<Date.now()-7*86400000).map(([k])=>k);if(old.length)await s.delete(old);const pushes=await s.list({prefix:'push:',limit:1000});const stale=[...pushes].filter(([,v])=>v<Date.now()-30*86400000).map(([k])=>k);if(stale.length)await s.delete(stale);const cutoff=taipei(new Date(Date.now()-30*86400000)).date;const daily=await s.list({prefix:'daily-delivery-v932-split:',limit:1000});const expired=[...daily.keys()].filter(k=>k.slice('daily-delivery-v932-split:'.length,'daily-delivery-v932-split:'.length+10)<cutoff);if(expired.length)await s.delete(expired);if(entries.size||pushes.size||daily.size)await s.setAlarm(Date.now()+86400000);}}
function state(env,id){return env.TELEGRAM_STATE.get(env.TELEGRAM_STATE.idFromName(String(id)));}
export default {async fetch(req,env,ctx){const url=new URL(req.url);if(url.pathname==='/health'&&req.method==='GET')return Response.json({service:'telegram-bot',version:release.displayCode,configured:configured(env),stateBound:!!env.TELEGRAM_STATE,siteAssetsBound:!!env.SITE_ASSETS,stockApiBound:!!env.STOCK_API,marketApiBound:!!env.MARKET_API,partialPushEnabled:false,fullPushEnabled:!env.TELEGRAM_PERSONAL_PUSH_ID&&env.ALLOW_FULL_PUSH==='1',personalPushEnabled:!!env.TELEGRAM_PERSONAL_PUSH_ID&&pushRecipients(env).length===1});if(url.pathname!=='/telegram/webhook'||req.method!=='POST'||!configured(env))return denied();if(!constantTimeEqual(req.headers.get('x-telegram-bot-api-secret-token'),env.TELEGRAM_WEBHOOK_SECRET))return new Response('unauthorized',{status:401});if(Number(req.headers.get('content-length')||0)>65536)return denied();let update;try{const body=await req.text();if(body.length>65536)return denied();update=JSON.parse(body);}catch{return denied();}const accepted=authorizedUpdate(update,env);if(!accepted)return ok();ctx.waitUntil(state(env,accepted.id).fetch('https://internal/update',{method:'POST',body:JSON.stringify(accepted)}).catch(()=>{}));return ok();},async scheduled(event,env,ctx){if(!configured(env)||!env.TELEGRAM_STATE)return;for(const id of pushRecipients(env))ctx.waitUntil(state(env,id).fetch('https://internal/push',{method:'POST',body:JSON.stringify({kind:'push',id})}).catch(()=>{}));}};
