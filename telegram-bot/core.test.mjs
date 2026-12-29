import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,commands,help,keyboardFor,callbackCommand,allowed,taipei,expectedSession,summarize,getStrategy,response,forecastText} from './core.mjs';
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
 const macd=(await (await f('https://local/VIP-6-SEARCH-Delay/data/enhanced-macd/latest.json')).json());
 const snapshot=JSON.parse(await readFile(new URL('../data/market/archive/'+macd.date+'.json',import.meta.url)));
 assert.equal(snapshot.tradeDateIso,macd.date);
 if(current!==macd.date)await assert.rejects(getStrategy(6,current,f),/第六套正式排名尚未核驗/);
 const rank=await getStrategy(6,macd.date,async url=>url.endsWith('/research-calendar.json')?
   Response.json({verified:true,sourceSnapshotDate:snapshot.tradeDateIso,sourceSnapshotHash:snapshot.contentSha256}):f(url));
 assert.equal(rank.ready,true);
 assert.match(rank.text,/強化 MACD/);
});


test('Cloudflare fetch options and redirect fail closed',async()=>{const {read}=await import('./core.mjs');const fetcher=async(url,opts)=>{assert.equal(typeof url,'string');assert.equal(opts.redirect,'manual','workerd does not support error redirect mode');assert.ok(!('cache' in opts));return new Response('{"ok":true}');};assert.deepEqual((await read('data/index/TAIEX.json',fetcher)).data,{ok:true});await assert.rejects(()=>read('data/index/TAIEX.json',async()=>new Response(null,{status:302,headers:{location:'https://example.org/'}})),/REDIRECT_REJECTED_302/);});

 test('strategy menu and clickable shortcuts work without market reads',async()=>{assert.deepEqual(parse('/strategy'),{type:'strategy_menu'});for(let i=1;i<=6;i++)assert.deepEqual(parse('/s'+i),{type:'strategy',number:i});assert.equal(parse('/s6 bad').type,'help');const nofetch=()=>{throw Error('unexpected fetch');};assert.match(await response(parse('/strategy'),nofetch,now),/\/s6 強化 MACD/);assert.match(await response(parse('/s1'),nofetch,now),/尚未核驗/);});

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
test('stock name and daily use verified archive only',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error('do not use public network in fixture');});
 const {getStockByName}=await import('./core.mjs');const {readFile}=await import('node:fs/promises');
 let artifact;
 const f=async u=>{const p=new URL(u).pathname.replace('/VIP-6-SEARCH-Delay/','');if(p==='data/strategy-liquidity/latest.json'&&artifact)return Response.json(artifact);if(p.startsWith('data/web-strategy-ranks/'))return new Response('',{status:404});try{return new Response(await readFile(new URL('../'+p,import.meta.url)));}catch{return new Response('',{status:404});}};
 const ix=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url),'utf8'));const d=ix.closeDate;
 assert.match(await getStockByName('台積電',d,f),/2330/);
 const market=JSON.parse(await readFile(new URL('../data/market/latest.json',import.meta.url),'utf8'));
 assert.equal(market.tradeDateIso,d);
 const {buildLiquidity}=await import('../scripts/build-strategy-liquidity-v957.mjs');
 artifact=await buildLiquidity({market,expectedDate:d,manifestBytes:await readFile(new URL('../data/research/manifest.json',import.meta.url)),
   load:path=>readFile(new URL('../data/research/'+path,import.meta.url))});
 const capture=Date.parse(market.generatedAt);assert.ok(Number.isFinite(capture)&&capture<=Date.now());
 const now=new Date(Math.max(Date.parse(d+'T09:00:00Z'),capture));
 t.mock.timers.enable({apis:['Date'],now});
 const daily=await response(parse('/daily'),f,now);
 const header=daily.match(/^盤後日報｜盤後日期：(\d{4}-\d{2}-\d{2})\n同日正式榜單：([0-6])\/6 套已核驗/);
 assert.equal(header?.[1],d);
 const sections=[...daily.matchAll(/^📌 [1-6]｜[^\n]+ 盤後\n(• 正式候選 \d+ 檔｜資料不足 \d+ 檔|正式榜單尚未核驗，不使用舊資料。)$/gm)];
 assert.equal(sections.length,6);
 assert.equal(Number(header[2]),sections.filter(x=>x[1].startsWith('• 正式候選 ')).length);
 const release=JSON.parse(await readFile(new URL('../data/nextday-daytrade/latest.json',import.meta.url),'utf8'));
 assert.match(sections[1][1],release.date===d?/^• 正式候選/:/^正式榜單尚未核驗/);
 for(const n of [1,3])assert.match(daily,new RegExp(`^📌 ${n}｜[^\n]+ 盤後\n正式榜單尚未核驗`,'m'));
 assert.doesNotMatch(daily,/\\n/);
 const status=await response(parse('/status'),f,now);
 assert.match(status,/應更新至：/);
 for(let n=1;n<=14;n++)assert.match(status,new RegExp('\\n'+n+'｜[^\\n]+'));
 assert.match(status,/data-status-v965\.html$/);
});
test('a fresh partial daily report reads the history manifest once for all six ranks',async t=>{
 const {readFile}=await import('node:fs/promises');
 const file=path=>readFile(new URL('../'+path,import.meta.url));
 const ix=JSON.parse(await file('data/index/TAIEX.json'));
 let manifestReads=0,cachedReads=0;
 const fresh=async url=>{
  const path=new URL(url).pathname.replace('/VIP-6-SEARCH-Delay/','');
  if(path==='data/research/manifest.json')manifestReads++;
  if(path.startsWith('data/web-strategy-ranks/'))return new Response(null,{status:404});
  try{return new Response(await file(path));}catch{return new Response(null,{status:404});}
 };
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
 const text=await response({type:'daily'},()=>{cachedReads++;throw Error('stale cache');},new Date(ix.closeDate+'T12:00:00Z'),fresh);
 assert.ok(text.startsWith('盤後日報｜盤後日期：'+ix.closeDate));
 assert.match(text,/正式榜單尚未核驗/);
 assert.equal(manifestReads,1);
 assert.equal(cachedReads,0);
});
test('daily breadth falls back to the index-bound listed-stock receipt',async()=>{
 const {getMarket}=await import('./core.mjs');
 const {readFile}=await import('node:fs/promises');
 const file=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
 const ix=JSON.parse(await file('data/index/TAIEX.json'));
 const d=ix.closeDate, receipt={schema:'TELEGRAM_TWSE_MARKET_FACTS_V1',date:d,scope:'TWSE_STOCKS',close:ix.close,
  indexReceiptSha256:ix.sourceReceipt.sha256,fmtqikSha256:'a'.repeat(64),miIndexSha256:'b'.repeat(64),
  publishedAt:d+'T08:00:00Z',turnover:100,breadth:{up:23,down:12,flat:3}};
 const fetcher=async url=>{
  const path=new URL(url).pathname;
  if(path.endsWith('/index/TAIEX.json'))return Response.json(ix);
  if(path.endsWith('/postmarket-brief/'+d+'.json'))return Response.json(receipt);
  return new Response(null,{status:404});
 };
 const report=()=>getMarket(fetcher,new Date(d+'T09:00:00Z'),{includeDailyContext:true});
 assert.match((await report()).text,/上市股票（證交所）上漲 23／下跌 12／持平 3｜上櫃待核驗/);
 receipt.indexReceiptSha256='0'.repeat(64);
 assert.match((await report()).text,/市場廣度：當日完整資料尚未核驗/);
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

test('strategy four uses signed same-session sources and preserves website ranking order', async()=>{
 const {getMainForce,sha256}=await import('./core.mjs');
 const snapshotHash='a'.repeat(64);
 const manifest=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:snapshotHash,universe:3});
 const historyManifestHash=await sha256(new TextEncoder().encode(manifest));
 const rows=[{code:'2330',name:'台積電',close:123,score:80,grade:'A',distancePct:2},{code:'2303',name:'聯電',close:58,score:75,grade:'B',distancePct:4}];
 const rank={schema:'MAIN_FORCE_LIFELINE_RANK_ARCHIVE_V1',strategy:'MAIN_FORCE_LIFELINE_COST_V1',date,snapshotHash,historyManifestHash,total:3,formal:2,unavailable:1,complete:false,top8:rows};
 const data=(archive=rank)=>async url=>{
  const filename=new URL(url).pathname;
  if(filename.endsWith('/research-calendar.json'))return new Response(JSON.stringify({verified:true,sourceSnapshotDate:date,sourceSnapshotHash:snapshotHash,dates:[date]}));
  if(filename.endsWith('/manifest.json'))return new Response(manifest);
  if(filename.endsWith('/main-force-lifeline/latest.json'))return new Response(JSON.stringify(archive));
  throw Error('unexpected archive path');
 };
 const valid=await getStrategy(4,date,data());
 assert.equal(valid.ready,true);
 assert.equal(valid.complete,false);
 assert.match(valid.text,/1\. 2330 台積電[\s\S]*2\. 2303 聯電/);
 assert.deepEqual(parse('主力生命線'),{type:'strategy',number:4});
 const noPick=await getMainForce(date,data({...rank,formal:0,top8:[]}));
 assert.match(noPick.text,/已核對範圍未見/);
 for(const patch of [{historyManifestHash:'b'.repeat(64)},{complete:true},{top8:[...rows].reverse()},{top8:[rows[0],rows[0]]},{date:'2000-01-01'}]){
  assert.equal((await getMainForce(date,data({...rank,...patch}))).ready,false);
 }
});

test('numbered Telegram reports require the same manifest digest as the website',async()=>{
 const {getWebStrategyRank,sha256}=await import('./core.mjs');
 const {webStrategyNames,webStrategyRules}=await import('../web-strategy-rank-archive-v932.mjs');
 const {default:release}=await import('../version-v50.js');
 const version=release.webRankArchiveVersion??release.displayCode,snapshotHash='a'.repeat(64),universe=10;
 const history=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:snapshotHash,universe});
 const historyManifestHash=await sha256(new TextEncoder().encode(history));
 const strategy=5,row={code:'2330',name:'台積電',date,close:103,volumeRatioPrev:3,tradeValue:600000000,ma20:102,ma20Prev:100,closePrev:100};
 const archive={schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',strategy,date,snapshotHash,historyManifestHash,total:universe,scanned:universe,
  planned:universe,deferred:0,unavailable:0,formal:1,complete:true,rows:[row],top8:[row],observations:[],coverage:{data:0,failed:0,pending:0,deferred:0,unparsed:0},
  testedVersion:version,auditMode:'production',strategyName:webStrategyNames[strategy],ruleVersion:webStrategyRules[strategy],generatedAt:date+'T11:00:00Z'};
 const digest=await sha256(new TextEncoder().encode(JSON.stringify(archive)));
 const manifest={schema:'WEB_STRATEGY_RANK_MANIFEST_V1',date,version,snapshotHash,historyManifestHash,ranks:{1:digest,2:digest,3:digest,4:digest,5:digest,6:digest}};
 const fetcher=(rankManifest)=>async url=>{
  const path=new URL(url).pathname;
  if(path.endsWith('/research-calendar.json'))return Response.json({verified:true,sourceSnapshotDate:date,sourceSnapshotHash:snapshotHash,dates:[date]});
  if(path.endsWith('/research/manifest.json'))return new Response(history);
  if(path.endsWith('/strategy-5.json'))return Response.json(archive);
  return rankManifest?Response.json(rankManifest):new Response(null,{status:404});
 };
 const read=manifest=>getWebStrategyRank(strategy,date,fetcher(manifest),{requireManifest:true});
 assert.match((await read(manifest)).dailyRank.rows[0],/2330 .*3 倍.*6 億/);
 if(release.displayCode!==version)assert.equal((await read({...manifest,version:release.displayCode})).ready,false);
 assert.equal((await read(null)).ready,false);
 assert.equal((await read({...manifest,ranks:{...manifest.ranks,5:'b'.repeat(64)}})).ready,false);
});

test('V9.32 primary ranks only accept production archive with explicit same-day coverage and complete rows',async()=>{
 const {getPrimaryRank,sha256}=await import('./core.mjs');
 const snapshotHash='a'.repeat(64),manifest=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:snapshotHash,universe:20});
 const historyManifestHash=await sha256(new TextEncoder().encode(manifest));
 const rows=Array.from({length:9},(_,i)=>({code:String(2300+i),name:'測試'+i,close:100+i,date}));
 const observations=[{code:'1477',name:'聚陽',close:235,date}];
 for(let n=1;n<=3;n++){
  const archive={schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',strategy:n,date,snapshotHash,historyManifestHash,total:20,scanned:15,planned:15,deferred:0,complete:false,unavailable:1,formal:rows.length,rows,observations,top8:rows.slice(0,8),auditMode:'production',testedVersion:'V9.32',coverage:{data:1,failed:0,pending:0,deferred:0,unparsed:0}};
  const fake=(r=archive)=>async url=>{
   const p=new URL(url).pathname;
   if(p.endsWith('/research-calendar.json'))return new Response(JSON.stringify({verified:true,sourceSnapshotDate:date,sourceSnapshotHash:snapshotHash,dates:[date]}));
   if(p.endsWith('/manifest.json'))return new Response(manifest);
   if(p.endsWith('/web-strategy-ranks/'+date+'/strategy-'+n+'.json'))return new Response(JSON.stringify(r));
   return new Response('',{status:404});
  };
  if(n===2){assert.equal((await getPrimaryRank(n,date,fake())).ready,false);continue;}
  const ok=await getPrimaryRank(n,date,fake());
  assert.equal(ok.ready,true);assert.equal(ok.dailyRank.rows.length,9);assert.equal(ok.dailyRank.observations.length,1);assert.equal(ok.complete,false);
  assert.match(ok.text,/非完整市場排名/);
  const empty=await getPrimaryRank(n,date,fake({...archive,formal:0,rows:[],top8:[]}));
  assert.match(empty.text,/不代表全市場零入選/);
  for(const patch of [{date:'2026-11-26'},{auditMode:'candidate-pages-replay'},{complete:true},{historyManifestHash:'b'.repeat(64)},{rows:rows.slice(0,8)},{top8:rows.slice(1)},{unavailable:0},{observations:[rows[0]]},{coverage:{...archive.coverage,pending:1}}])assert.equal((await getPrimaryRank(n,date,fake({...archive,...patch}))).ready,false);
 }
});


test('manual strategy 2 shows verified observations without promoting or pushing them',async t=>{
 const {getWebStrategyRank}=await import('./core.mjs');
 const {readFile}=await import('node:fs/promises');
 const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
 const release=JSON.parse(await read('data/nextday-daytrade/latest.json'));
 const raw=JSON.parse(await read(release.path)).scan;
 const market=JSON.parse(await read('data/market/archive/'+release.date+'.json'));
 const capture=Date.parse(market.generatedAt);assert.ok(Number.isFinite(capture)&&capture<=Date.now());
 const now=new Date(Math.max(Date.parse(release.date+'T09:00:00Z'),capture));
 t.mock.timers.enable({apis:['Date'],now});
 const fetcher=async url=>{
  const path=new URL(url).pathname.replace('/VIP-6-SEARCH-Delay/','');
  return new Response(await read(path==='data/market/latest.json'?'data/market/archive/'+release.date+'.json':path));
 };
 const manual=await getWebStrategyRank(2,release.date,fetcher,{requireManifest:true});
 assert.equal(manual.ready,true);
 assert.equal(manual.dailyRank.formal,raw.candidates.length);
 assert.deepEqual(manual.dailyRank.observations,[]);
 const watch=raw.auditRows.filter(row=>row.status==='FAIL'&&row.reason==='無符合成本及停損條件的近端計畫')
  .sort((a,b)=>a.code.localeCompare(b.code,'en'));
 if(watch.length){
  assert.ok(manual.text.includes('觀察名單 '+watch.length+' 檔（不列正式候選）'));
  for(const row of watch.slice(0,8))assert.ok(manual.text.includes(row.code+' '+row.name+'｜'+row.reason));
 }
 if(watch.length>8)assert.ok(manual.text.includes('其餘 '+(watch.length-8)+' 檔請見網站'));
 const stale=await getWebStrategyRank(2,'2026-01-01',fetcher,{requireManifest:true});
 assert.equal(stale.ready,false);
 assert.doesNotMatch(stale.text,/觀察名單/);
});

test('17:15 Taipei market-only brief names nine rankings without sending or relaxing evidence gates',async()=>{
 const {marketBrief}=await import('./market-brief-v1.mjs');
 const dailySeries=Array.from({length:27},(_,i)=>({date:'2026-11-'+String(i+1).padStart(2,'0'),open:100,high:101,low:99,close:i===26?101:100}));
 const verified={...index,completed:true,closeDate:date,close:101,dailySeriesMeta:{onlyCompletedBars:true},dailySeries,
  symbol:'TAIEX',instrumentType:'TAIEX',market:'TWSE_INDEX',priceAdjustment:{basis:'OFFICIAL_INDEX_LEVEL',verified:true},sourceReceipt:{sha256:'a'.repeat(64)}};
 const missing=async()=>new Response(null,{status:404});
 const inputs={date,now:new Date(date+'T09:15:00Z'),fetcher:async()=>Response.json(verified),archiveFetcher:missing,
  turnoverFetcher:async()=>Response.json({stat:'OK',fields:['日期','成交金額','發行量加權股價指數'],data:[['115/11/27','100,000,000','101']]}),
  breadthFetcher:async()=>Response.json({stat:'OK',date:'20261127',tables:[{title:'漲跌證券數合計',fields:['類型','股票'],
   data:[['上漲(漲停)','23'],['下跌(跌停)','12'],['持平','3']]}]})};
 assert.equal(await marketBrief(inputs),[
  '🔔 盤後快報｜2026-11-27','臺灣加權指數 101.00 點（+1.00 點／+1.00%）',
  '上市成交金額：1.00 億元（證交所）','上市股票（證交所）：上漲 23／下跌 12／持平 3',
  '這則是大盤快報；九套完整榜單核驗後另發。'
 ].join('\n'));
 assert.equal(await marketBrief({...inputs,breadthFetcher:missing}),null);
});

test('size is reachable from the menu and runs locally without a stock code',async()=>{
 assert.ok(commands.some(c=>c.command==='size'));
 assert.match(help,/\/size 2385 97 95\.1 10000/);
 assert.ok(keyboardFor(parse('/start')).inline_keyboard.flat().some(b=>b.callback_data==='/size'));
 assert.equal(callbackCommand('/size'),'/size');
 assert.equal(callbackCommand('/size 100 94 10000'),null);
 let reads=0;
 const local=text=>response(parse(text),async()=>{reads++;throw Error('unexpected request');},now);
 const result=await local('/size 100 94 10000');
 assert.match(result,/最多約 1,666 股（1 張 666 股）/);
 assert.match(result,/每股風險 6\.00 元（-6\.0%）/);
 assert.match(result,/預估投入 166,600 元.*9,996 元/);
 assert.doesNotMatch(result,/ATR/);
 for(const bad of ['/size','部位試算','/size 100 94','/size 100 100 1000','/size 100 101 1000',
   '/size 123 100 94 1000','/size -10 9 500','/size 100 94 0','/size 100 94 Infinity','/size 100 1e2 1000']){
   const msg=await local(bad);
   assert.match(msg,/停損價須低於進場價/);
   assert.match(msg,/\/size 100 94 10000/);
 }
 assert.equal(reads,0);
});
