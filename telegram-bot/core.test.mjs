import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,allowed,taipei,expectedSession,summarize,getStrategy,response,forecastText} from './core.mjs';
import worker from './worker.mjs';
const now=new Date('2026-11-28T02:00:00Z'),date='2026-11-27';
const index={tradingCalendar:{verified:true,coverageYear:'2026',dates:['2026-11-27','2026-11-30']}};
test('commands and allowlist strict',()=>{assert.deepEqual(parse('/stock 2330'),{type:'stock',code:'2330'});assert.equal(parse('/stock ../../x').type,'help');assert.equal(parse('2330').code,'2330');assert.equal(parse('/strategy 7').type,'help');assert.equal(allowed('12,34',12),true);assert.equal(allowed('12,34',2),false);});
test('completed Taipei sessions weekend and cutoff',()=>{assert.equal(taipei(now).date,'2026-11-28');assert.equal(expectedSession(index,now),date);assert.equal(expectedSession(index,new Date('2026-11-30T05:00:00Z')),date);assert.equal(expectedSession(index,new Date('2026-11-30T08:00:00Z')),'2026-11-30');assert.throws(()=>expectedSession({},now));});
test('strict date and OHLC guards',()=>{const rows=Array.from({length:27},(_,i)=>({date:'2026-11-'+String(i+1).padStart(2,'0'),open:10,high:11,low:9,close:10}));const obj={completed:true,closeDate:date,close:10,dailySeriesMeta:{onlyCompletedBars:true},dailySeries:rows};assert.equal(summarize(obj,date,'TAIEX').ma20,10);assert.throws(()=>summarize(obj,'2026-11-30','TAIEX'));assert.throws(()=>summarize({...obj,close:11},date,'TAIEX'));assert.throws(()=>summarize({...obj,completed:false},date,'TAIEX'));});
test('unavailable strategy never fabricates ranking',async()=>{const r=await getStrategy(1,date,()=>{throw Error('unexpected fetch')});assert.equal(r.ready,false);assert.match(r.text,/尚未取得/);});
test('stale source fail closed and model missing not manufactured',async()=>{assert.match(await response({type:'market'},async()=>new Response('{}'),now),/尚未核驗/);assert.match(forecastText({},null,date),/暫/);});
test('webhook secret and allowlist gates',async()=>{const env={TELEGRAM_BOT_TOKEN:'test',TELEGRAM_WEBHOOK_SECRET:'secret',TELEGRAM_CHAT_IDS:'123'};const u='https://example.com/telegram/webhook';assert.equal((await worker.fetch(new Request(u,{method:'POST',body:'{}'}),env,{})).status,401);const req=new Request(u,{method:'POST',headers:{'x-telegram-bot-api-secret-token':'secret'},body:JSON.stringify({update_id:1,message:{chat:{id:456,type:'private'},from:{id:456},text:'/market'}})});assert.equal((await worker.fetch(req,env,{})).status,200);});

test('real archived data integration: market, stock and original MACD Top8',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {getMarket,getStock}=await import('./core.mjs');
 const f=async u=>{const p=new URL(u).pathname.replace('/VIP-6-SEARCH-Delay/','');try{return new Response(await readFile(new URL('../'+p,import.meta.url)),{status:200});}catch{return new Response('',{status:404});}};
 const ix=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url),'utf8'));
 const current=ix.closeDate;
 const cutoff=new Date(current+'T09:00:00Z');
 const market=await getMarket(f,cutoff);
 assert.equal(market.date,current);
 assert.match(market.text,/Kronos .*模擬收盤中位/s,'official current Kronos receipt and input must agree');
 const stock=await getStock('2330',current,f);
 assert.match(stock,/2330/);
 assert.match(stock,/外資 -8710\.559 張｜投信 \+912\.051 張｜自營商 \+592\.423 張/);
 assert.match(stock,/隔日開盤觀察[\s\S]*生命線研究[\s\S]*神奇K線/);
 const missingChips=await getStock('2330',current,async url=>url.includes('/data/chips/')?new Response('',{status:404}):f(url));
 assert.match(missingChips,/三大法人：同日資料尚未核驗/);
 assert.doesNotMatch(missingChips,/外資 0/);
 const rank=await getStrategy(6,current,f);
 assert.equal(rank.ready,true);
 assert.match(rank.text,/強化 MACD/);
});


test('Cloudflare fetch options and redirect fail closed',async()=>{const {read}=await import('./core.mjs');const fetcher=async(url,opts)=>{assert.equal(typeof url,'string');assert.equal(opts.redirect,'manual','workerd does not support error redirect mode');assert.ok(!('cache' in opts));return new Response('{"ok":true}');};assert.deepEqual((await read('data/index/TAIEX.json',fetcher)).data,{ok:true});await assert.rejects(()=>read('data/index/TAIEX.json',async()=>new Response(null,{status:302,headers:{location:'https://example.org/'}})),/REDIRECT_REJECTED_302/);});

 test('strategy menu and clickable shortcuts work without market reads',async()=>{assert.deepEqual(parse('/strategy'),{type:'strategy_menu'});for(let i=1;i<=6;i++)assert.deepEqual(parse('/s'+i),{type:'strategy',number:i});assert.equal(parse('/s6 bad').type,'help');const nofetch=()=>{throw Error('unexpected fetch');};assert.match(await response(parse('/strategy'),nofetch,now),/\/s6 強化 MACD/);assert.match(await response(parse('/s1'),nofetch,now),/尚未取得/);});

test('native keyboard exposes only known callbacks and authorized private chats',async()=>{
 const {mainKeyboard,keyboardFor,callbackCommand,commands}=await import('./core.mjs');const {authorizedUpdate}=await import('./worker.mjs');
 const env={TELEGRAM_CHAT_IDS:'123,456'};
 const q={id:'callback-1',from:{id:123},message:{chat:{id:123,type:'private'}},data:'/s6'};
 assert.equal(authorizedUpdate({update_id:1,callback_query:q},env).text,'/s6');
 assert.equal(authorizedUpdate({update_id:1,callback_query:{...q,from:{id:999}}},env),null);
 assert.equal(authorizedUpdate({update_id:1,callback_query:{...q,from:{id:999},message:{chat:{id:999,type:'private'}}}},env),null);
 assert.equal(authorizedUpdate({update_id:1,callback_query:{...q,message:{chat:{id:123,type:'group'}}}},env),null);
 assert.equal(authorizedUpdate({update_id:1,callback_query:{...q,data:'/arbitrary'}},env),null);
 for(const row of mainKeyboard.inline_keyboard)for(const b of row)if(b.callback_data){assert.equal(callbackCommand(b.callback_data),b.callback_data);assert.notEqual(parse(b.callback_data).type,'help');}
 assert.equal(keyboardFor(parse('/start')),mainKeyboard);assert.ok(commands.some(x=>x.command==='daily'));
 assert.deepEqual(parse('台積電'),{type:'stock_name',name:'台積電'});
});
test('subscriptions are opt-in per storage and disabled release remains explicit',async()=>{
 const {preferenceReply}=await import('./worker.mjs');const map=new Map();const s={put:async(k,v)=>map.set(k,v)};
 assert.match(await preferenceReply(parse('/subscribe'),s,{ALLOW_PARTIAL_PUSH:'0'},'123'),/尚未啟用/);
 assert.equal(map.get('subscribed'),true);
 assert.match(await preferenceReply(parse('/unsubscribe'),s,{},'123'),/取消/);assert.equal(map.get('subscribed'),false);
 assert.match(await preferenceReply(parse('/myid'),s,{},'123'),/123/);
});
test('stock name and daily use verified archive only',async()=>{
 const {getStockByName}=await import('./core.mjs');const {readFile}=await import('node:fs/promises');
 const f=async u=>{const p=new URL(u).pathname.replace('/VIP-6-SEARCH-Delay/','');try{return new Response(await readFile(new URL('../'+p,import.meta.url)));}catch{return new Response('',{status:404});}};
 const ix=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url),'utf8'));const d=ix.closeDate;
 assert.match(await getStockByName('台積電',d,f),/2330/);
 assert.match(await response(parse('/daily'),f,new Date(d+'T09:00:00Z')),/部分功能/);
});
test('V9.30 strategy five validates archive date, hashes, partial coverage and ranking',async()=>{
 const {getLowBase,sha256,mainKeyboard}=await import('./core.mjs');
 const marketHash='a'.repeat(64);
 const m={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:marketHash,universe:2};
 const manifestText=JSON.stringify(m),historyManifestHash=await sha256(new TextEncoder().encode(manifestText));
 const archive={schema:'LOW_BASE_BREAKOUT_ARCHIVE_V1',model:'LOW_BASE_VOLUME_BREAKOUT_V1',version:'V9.30-THREE-GATE',date,snapshotHash:marketHash,historyManifestHash,total:2,counts:{PASS:0,FAIL:1,EXCLUDED:0,DATA_ERROR:0,INSUFFICIENT_DATA:1},unavailable:1,marketCoverageReady:true,complete:false,zeroConfirmed:false,candidates:[],top8:[],fundamentalsConnected:false,performanceBacktest:false};
 const fake=(rank=archive,manifest=m)=>async url=>{
  const p=new URL(url).pathname;
  if(p.endsWith('/research-calendar.json'))return new Response(JSON.stringify({verified:true,sourceSnapshotDate:date,sourceSnapshotHash:marketHash,dates:[date]}));
  if(p.endsWith('/manifest.json'))return new Response(JSON.stringify(manifest));
  if(p.endsWith('/low-base-breakout/latest.json'))return new Response(JSON.stringify(rank));
  throw Error('unexpected path');
 };
 const x=await getLowBase(date,fake());assert.equal(x.ready,true);assert.equal(x.complete,false);assert.match(x.text,/不可宣稱全市場零入選/);
 for(const bad of [{...archive,date:'2026-11-26'},{...archive,zeroConfirmed:true},{...archive,historyManifestHash:'b'.repeat(64)},{...archive,top8:['2330']}])assert.equal((await getStrategy(5,date,fake(bad))).ready,false);
 assert.equal((await getStrategy(5,date,fake(archive,{...m,universe:3}))).ready,false);
 assert.ok(mainKeyboard.inline_keyboard.flat().some(x=>x.callback_data==='/s5'&&x.text.includes('帶量突破20日均線')));
 assert.ok(!mainKeyboard.inline_keyboard.flat().some(x=>x.text.includes('2560')));
});

test('duplicate authorized updates and same-session pushes each deliver once',async t=>{
 const {TelegramState}=await import('./worker.mjs');
 const {readFile}=await import('node:fs/promises');
 const sends=[];
 const ix=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url),'utf8'));
 t.mock.timers.enable({apis:['Date'],now:new Date(ix.closeDate+'T09:00:00Z')});
 t.mock.method(globalThis,'fetch',async (input,options)=>{
  const url=new URL(input);
  if(url.hostname==='api.telegram.org'){
   if(url.pathname.endsWith('/sendMessage'))sends.push(JSON.parse(options.body));
   return new Response('{"ok":true}');
  }
  try{
   const file=url.pathname.replace('/VIP-6-SEARCH-Delay/','');
   return new Response(await readFile(new URL('../'+file,import.meta.url)));
  }catch{return new Response('',{status:404});}
 });
 const data=new Map([['subscribed',true]]);
 let queue=Promise.resolve();
 const storage={
  get:async key=>data.get(key),
  put:async (key,value)=>data.set(key,value),
  setAlarm:async()=>{},
  transaction(callback){
   const operation=queue.then(()=>callback(storage));
   queue=operation.catch(()=>{});
   return operation;
  }
 };
 const env={TELEGRAM_BOT_TOKEN:'test',TELEGRAM_WEBHOOK_SECRET:'secret',TELEGRAM_CHAT_IDS:'123',ALLOW_PARTIAL_PUSH:'1'};
 const state=new TelegramState({storage},env);
 const request=(payload)=>new Request('https://example.test/state',{method:'POST',body:JSON.stringify({id:'123',...payload})});
 await Promise.all([1,2].map(()=>state.fetch(request({kind:'update',update:123,text:'/myid'}))));
 assert.equal(sends.length,1);
 assert.match(sends[0].text,/Chat ID：123/);
 await Promise.all([1,2].map(()=>state.fetch(request({kind:'push'}))));
 assert.equal(sends.length,2);
 assert.match(sends[1].text,/盤後摘要/);
 await state.fetch(request({kind:'push'}));
 assert.equal(sends.length,2);
});
