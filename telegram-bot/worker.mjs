import {menuRevision} from './quant-menu.mjs';
import {loadFundamentalCheck,appendDailyFundamentals} from './fundamental-check.mjs';
import {addRankReason,telegramRelease} from './rank-reasons-v952.mjs';
import {supplement,note,loadSara,saraText,saraChunks} from './pattern-guide-v948.mjs';
import {privateMarketReceipt} from './private-market-receipt.mjs';
import {pushMode,pushRecipients} from './owner-push-v935.mjs';
import release from '../version-v50.js';
import {allowed,parse,response,getMarket,getWebStrategyRank,getLiquidityRank,taipei,mainKeyboard,keyboardFor,callbackCommand,commands} from './core.mjs';
import {cachedFetcher,constantTimeEqual,htmlChunks} from './transport-v930.mjs';
import {buildDailyParts,deliverDailyParts} from './daily-delivery-v932.mjs';
import {loadDailyIndustries,labelStrategyRow} from './daily-industry.mjs';
const loadPublishedStrategy=(n,date,fetcher)=>getLiquidityRank(n,date,fetcher,(i,d,f)=>getWebStrategyRank(i,d,f,{requireManifest:true}));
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
  const [data,industries,fundamental]=await Promise.all([supplement(date,fetcher),loadDailyIndustries(date,fetcher),loadFundamentalCheck(date,fetcher)]);
  const explained=ranks.map(r=>({...r,rows:r.rows.map(row=>appendDailyFundamentals(row,addRankReason(labelStrategyRow(note(row,data),industries),r.strategy),industries,fundamental)),
   observations:r.observations.map(row=>labelStrategyRow(row,industries))}));
  const parts=buildDailyParts({date,market:{...market,verified:true},strategies:explained,chunk:htmlChunks});
  if(parts)parts.splice(-1,0,...saraChunks(saraText(await loadSara(date,fetcher,data),date,false,industries,fundamental),htmlChunks));
  return parts;
 }catch{return null;}
}
const ok=()=>new Response('ok');
const denied=()=>new Response('not found',{status:404});
const configured=e=>!!(e.TELEGRAM_BOT_TOKEN&&e.TELEGRAM_WEBHOOK_SECRET&&e.TELEGRAM_CHAT_IDS);

async function telegram(env,method,body){
 const r=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const j=await r.json();
 if(!r.ok||j.ok!==true)throw Error('Telegram delivery failed');
 const receipt=privateMarketReceipt(method,body,j.result,env.TELEGRAM_PERSONAL_PUSH_ID);
 if(receipt)console.info(receipt);
}
async function send(env,id,text,keyboard){const parts=saraChunks(text,htmlChunks);for(const [i,part] of parts.entries())await telegram(env,'sendMessage',{chat_id:id,text:part,parse_mode:'HTML',link_preview_options:{is_disabled:true},...(keyboard&&i===parts.length-1?{reply_markup:keyboard}:{})});}
export function authorizedUpdate(update,env){if(!Number.isSafeInteger(update?.update_id)||update.update_id<0)return null;const q=update.callback_query,m=q?.message||update.message,from=q?q.from:m?.from,id=m?.chat?.id;if(m?.chat?.type!=='private'||from?.id!==id||from?.is_bot||!allowed(env.TELEGRAM_CHAT_IDS,id))return null;const text=q?callbackCommand(q.data):m.text;if(typeof text!=='string'||(q&&(typeof q.id!=='string'||!q.id)))return null;return {kind:'update',id,update:update.update_id,text,...(q?{callbackId:q.id}:{})};}
export async function preferenceReply(cmd,s,env,id){if(cmd.type==='myid')return '你的 Telegram Chat ID：'+id;if(cmd.type==='subscribe'){await s.put('subscribed',true);const mode=pushMode(env,allowed);return mode.kind==='full'?'已登記每日盤後完整日報；六套資料核驗就緒才發送。':mode.kind==='owner'&&mode.ids.includes(String(id))?'已登記單日私人盤後測試；只有指定交易日的六套資料就緒才發送。':'已登記推播意願；目前自動推播尚未啟用，啟用後才會收到。';}if(cmd.type==='unsubscribe'){await s.put('subscribed',false);return '已取消每日盤後推播。你仍可手動查詢。';}return null;}
export class TelegramState{constructor(ctx,env){this.ctx=ctx;this.env=env;}async fetch(req){const x=await req.json(),id=String(x.id);if(!configured(this.env)||!allowed(this.env.TELEGRAM_CHAT_IDS,id))return denied();const s=this.ctx.storage;if(x.kind==='update'){if(!Number.isSafeInteger(x.update)||x.update<0)return denied();const key='update:'+x.update;const accepted=await s.transaction(async t=>{if(await t.get(key))return false;await t.put(key,Date.now());return true;});if(!accepted)return ok();const cmd=parse(x.text);if(x.callbackId)await telegram(this.env,'answerCallbackQuery',{callback_query_id:x.callbackId}).catch(()=>{});const preference=await preferenceReply(cmd,s,this.env,id);const text=preference??await response(cmd,cachedFetcher(this.env,{bypassCache:cmd.bypassCache===true}),new Date(),cachedFetcher(this.env,{bypassCache:true,preferExternal:true}));await send(this.env,id,text,keyboardFor(cmd));const menuVersion=release.displayCode+'-'+menuRevision+'-opening-button-context1';if(await s.get('menuVersion')!==menuVersion||cmd.type==='start'){try{await telegram(this.env,'setMyCommands',{scope:{type:'chat',chat_id:Number(id)},commands});await s.put('menuVersion',menuVersion);}catch{/* retry on next authorized update */}}await s.setAlarm(Date.now()+86400000);return ok();}if(x.kind==='push'){
 const now=new Date(),t=taipei(now);
 const mayPush=()=>pushRecipients(pushMode(this.env,allowed),taipei(new Date())).includes(id);
 if(!mayPush()||await s.get('subscribed')!==true)return ok();
 const parts=await collectDailyPush({date:t.date,now,fetcher:cachedFetcher(this.env,{preferExternal:true})});
 if(!parts)return ok();
 await deliverDailyParts({storage:s,date:t.date,parts,send:async(part)=>{
  if(await s.get('subscribed')!==true||!mayPush())throw Error('SUBSCRIPTION_ENDED');
  await telegram(this.env,'sendMessage',{chat_id:id,text:part,parse_mode:'HTML',link_preview_options:{is_disabled:true}});
 }});
 await s.setAlarm(Date.now()+86400000);
 return ok();
}return denied();}async alarm(){const s=this.ctx.storage;const entries=await s.list({prefix:'update:',limit:1000});const old=[...entries].filter(([,v])=>v<Date.now()-7*86400000).map(([k])=>k);if(old.length)await s.delete(old);const pushes=await s.list({prefix:'push:',limit:1000});const stale=[...pushes].filter(([,v])=>v<Date.now()-30*86400000).map(([k])=>k);if(stale.length)await s.delete(stale);const cutoff=taipei(new Date(Date.now()-30*86400000)).date;const daily=await s.list({prefix:'daily-delivery-v932-split:',limit:1000});const expired=[...daily.keys()].filter(k=>k.slice('daily-delivery-v932-split:'.length,'daily-delivery-v932-split:'.length+10)<cutoff);if(expired.length)await s.delete(expired);if(entries.size||pushes.size||daily.size)await s.setAlarm(Date.now()+86400000);}}
function state(env,id){return env.TELEGRAM_STATE.get(env.TELEGRAM_STATE.idFromName(String(id)));}
export default {async fetch(req,env,ctx){const url=new URL(req.url);if(url.pathname==='/health'&&req.method==='GET')return Response.json({service:'telegram-bot',version:telegramRelease,triBacktestReady:parse('/backtest')?.type==='backtest'&&callbackCommand('/backtest')==='/backtest'&&commands.some(x=>x.command==='backtest'),marketContextReady:parse('/observe 2385')?.type==='observe'&&callbackCommand('/observe 2385')==='/observe 2385'&&commands.some(x=>x.command==='observe'),openingButtonReady:parse('/opening 2049')?.type==='opening'&&callbackCommand('/opening 2049')==='/opening 2049'&&commands.some(x=>x.command==='opening'),longHistoryVersion:'V9.64',configured:configured(env),stateBound:!!env.TELEGRAM_STATE,siteAssetsBound:!!env.SITE_ASSETS,stockApiBound:!!env.STOCK_API,marketApiBound:!!env.MARKET_API,partialPushEnabled:false,fullPushEnabled:pushMode(env,allowed).kind==='full',privateTestConfigured:pushMode(env,allowed).kind==='owner'});if(url.pathname!=='/telegram/webhook'||req.method!=='POST'||!configured(env))return denied();if(!constantTimeEqual(req.headers.get('x-telegram-bot-api-secret-token'),env.TELEGRAM_WEBHOOK_SECRET))return new Response('unauthorized',{status:401});if(Number(req.headers.get('content-length')||0)>65536)return denied();let update;try{const body=await req.text();if(body.length>65536)return denied();update=JSON.parse(body);}catch{return denied();}const accepted=authorizedUpdate(update,env);if(!accepted)return ok();ctx.waitUntil(state(env,accepted.id).fetch('https://internal/update',{method:'POST',body:JSON.stringify(accepted)}).catch(()=>{}));return ok();},async scheduled(event,env,ctx){if(!configured(env))return;const mode=pushMode(env,allowed),now=taipei(new Date());if(mode.kind==='owner'){
 if(!Number.isFinite(event?.scheduledTime)||taipei(new Date(event.scheduledTime)).date!==mode.date)return;
}for(const id of pushRecipients(mode,now))ctx.waitUntil(state(env,id).fetch('https://internal/push',{method:'POST',body:JSON.stringify({kind:'push',id})}).catch(()=>{}));}};
