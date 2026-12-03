import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {createDataFetcher,cachedFetcher,escapeHtml,htmlChunks,pickChineseCompanyName,constantTimeEqual} from './transport-v930.mjs';
import {parse,commands,keyboardFor,callbackCommand,getMarket,getStock,getStockByName,getStrategy,response,sha256,stockTrident,stockTridentText} from './core.mjs';
const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const json=x=>new Response(JSON.stringify(x));
test('static binding first, external first for schedule, fallback and no redirects',async()=>{
 const calls=[],env={SITE_ASSETS:{fetch:async(u,o)=>{calls.push('internal');assert.equal(new URL(u).pathname,'/data/test.json');assert.equal(o.redirect,'manual');return json({source:'binding'});}}};
 const ext=async()=>{calls.push('external');return json({source:'external'});};
 assert.equal((await (await createDataFetcher(env,{externalFetch:ext})(site+'data/test.json')).json()).source,'binding');
 assert.deepEqual(calls,['internal']);calls.length=0;
 assert.equal((await (await createDataFetcher(env,{externalFetch:ext,preferExternal:true})(site+'data/test.json')).json()).source,'external');assert.deepEqual(calls,['external']);
 const bad={SITE_ASSETS:{fetch:async()=>new Response('not JSON')}};
 assert.equal((await (await createDataFetcher(bad,{externalFetch:ext})(site+'data/test.json')).json()).source,'external');
 await assert.rejects(()=>createDataFetcher(env,{externalFetch:ext})('https://other.example/data/test.json'));
});
test('five-minute cache and forced refresh',async()=>{
 let now=0,n=0;const env={SITE_ASSETS:{fetch:async()=>json({n:++n})}};
 const f=cachedFetcher(env,{clock:()=>now}),u=site+'data/cache.json';
 assert.equal((await(await f(u)).json()).n,1);assert.equal((await(await f(u)).json()).n,1);
 assert.equal((await(await cachedFetcher(env,{clock:()=>now,bypassCache:true})(u)).json()).n,2);
 now=300001;assert.equal((await(await f(u)).json()).n,3);
});
test('aliases, menu, callbacks, Chinese name and safe HTML',()=>{
 for(const [name,n] of [['momentum',1],['daytrade',2],['strong',3],['macd',6]]){assert.deepEqual(parse('/'+name+'@Tw_Stone_Stock_BOT'),{type:'strategy',number:n});assert.ok(commands.some(c=>c.command===name));}
 assert.equal(parse('/2330').code,'2330');assert.equal(parse('大盤').type,'market');assert.equal(parse('台積電').type,'stock_name');
 assert.equal(parse('/refresh 2330').bypassCache,true);assert.equal(callbackCommand('/refresh 2330'),'/refresh 2330');assert.equal(callbackCommand('/refresh ../../x'),null);
 assert.match(keyboardFor(parse('/2330')).inline_keyboard[1][0].url,/\?stock=2330$/);
 assert.equal(pickChineseCompanyName('MediaTek Inc.','聯發科'),'聯發科');
 assert.equal(escapeHtml('股本 < 50 億 & A > B'),'股本 &lt; 50 億 &amp; A &gt; B');
 for(const s of htmlChunks('<&>😀'.repeat(3000))){assert.ok(s.length<=4096);assert.doesNotMatch(s,/<(?!\/?(?:b|i|u|s|code|pre|a|blockquote)(?:\s|>))/);assert.doesNotMatch(s,/&(?!(?:amp|lt|gt|quot);)/);}
 assert.equal(constantTimeEqual('abc','abc'),true);assert.equal(constantTimeEqual('abc','ab'),false);
});
test('real archive read with public fetch blocked',async()=>{
 const ix=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url),'utf8'));
 const date=ix.closeDate,now=new Date(date+'T09:00:00Z');
 const external=[];
 const env={SITE_ASSETS:{fetch:async u=>{try{return new Response(await readFile(new URL('..'+new URL(u).pathname,import.meta.url)));}catch{return new Response('',{status:404});}}}};
 const f=createDataFetcher(env,{externalFetch:async u=>{external.push(new URL(u).pathname);throw Error('external blocked');}});
 assert.equal((await getMarket(f,now)).date,date);
 assert.match(await getStock('2330',date,f),/2330/);
 const macd=JSON.parse(await readFile(new URL('../data/enhanced-macd/latest.json',import.meta.url)));
 if(macd.date===date)assert.equal((await getStrategy(6,date,f)).ready,true);
 else assert.match(await response(parse('/s6'),f,now),/尚未/);
 assert.ok(external.every(p=>p.endsWith('/strategy-6.json')));
 const daily=await response(parse('/daily'),f,now);
 assert.match(daily,/盤後日報/);
 assert.ok(external.every(p=>p.startsWith(`/VIP-6-SEARCH-Delay/data/web-strategy-ranks/${date}/`)),JSON.stringify(external));
});


test('manual rank aliases retry fresh official data when bound archive is missing',async()=>{
 const {sha256}=await import('./core.mjs');
 const {webStrategyNames,webStrategyRules}=await import('../web-strategy-rank-archive-v932.mjs');
 const version=(await import('../version-v50.js')).default.displayCode;
 const ix=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url),'utf8'));
 const date=ix.closeDate,now=new Date(date+'T11:00:00Z'),snapshotHash='a'.repeat(64),universe=10;
 const history=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:snapshotHash,universe});
 const hash=async s=>sha256(new TextEncoder().encode(s)),historyManifestHash=await hash(history);
 const archives={},ranks=Object.fromEntries([1,2,3,4,5,6].map(n=>[n,'b'.repeat(64)]));
 for(const n of [1,3,4]){
  const rows=n===1?[]:[{code:'2330',name:'台積電',date,close:100,...(n===4?{grade:'A',score:90,distancePct:2}:{})}];
  archives[n]=JSON.stringify({schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',strategy:n,date,snapshotHash,historyManifestHash,total:universe,scanned:universe,planned:universe,deferred:0,complete:n!==1,unavailable:n===1?1:0,formal:rows.length,rows,observations:[],top8:rows,coverage:{data:n===1?1:0,failed:0,pending:0,deferred:0,unparsed:0},testedVersion:version,auditMode:'production',strategyName:webStrategyNames[n],ruleVersion:webStrategyRules[n],generatedAt:date+'T11:00:00Z'});
  ranks[n]=await hash(archives[n]);
 }
 const manifest={schema:'WEB_STRATEGY_RANK_MANIFEST_V1',date,version,snapshotHash,historyManifestHash,ranks};
 const fresh=async u=>{
  const path=new URL(u).pathname;
  if(path.endsWith('/research-calendar.json'))return json({verified:true,sourceSnapshotDate:date,sourceSnapshotHash:snapshotHash,dates:[date]});
  if(path.endsWith('/research/manifest.json'))return new Response(history);
  if(path.endsWith('/web-strategy-ranks/'+date+'/manifest.json'))return json(manifest);
  const match=path.match(/\/strategy-(\d)\.json$/);
  if(match)return archives[match[1]]?new Response(archives[match[1]]):new Response('',{status:404});
  if(path.endsWith('/data/index/TAIEX.json'))return json(ix);
  return new Response('',{status:404});
 };
 const stale=async u=>new URL(u).pathname.includes('/web-strategy-ranks/')?new Response('',{status:404}):fresh(u);
 for(const alias of ['/momentum','/s1','/strong','/s3','/mainforce','/s4']){
  const cmd=parse(alias),expected=await response(cmd,fresh,now);
  assert.match(expected,new RegExp(date));assert.doesNotMatch(expected,/尚未取得與網站相同/);
  assert.equal(await response(cmd,stale,now,fresh),expected,alias);
 }
 assert.match(await response(parse('/momentum'),stale,now,fresh),/不代表全市場零入選/);
 const status=await response(parse('/status'),stale,now,fresh);
 assert.equal(status,await response(parse('/status'),fresh,now));
 const invalid=async u=>new URL(u).pathname.endsWith('/web-strategy-ranks/'+date+'/manifest.json')?json({...manifest,ranks:{...ranks,1:'c'.repeat(64)}}):fresh(u);
 assert.match(await response(parse('/s1'),stale,now,invalid),/尚未取得與網站相同/);
});

test('8039 manual lookup uses the same-session chart engine, never the next day screenshot',async()=>{
 const date='2026-12-02',code='8039';
 const bytes=await readFile(new URL('../data/research/'+date+'/'+code+'.json',import.meta.url));
 const report=JSON.parse(bytes),html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const extract=name=>{
  const i=html.indexOf('function '+name+'('),j=html.indexOf('\n}',i);
  assert.ok(i>=0&&j>i,'website renderer function '+name);return html.slice(i,j+2);
 };
 const web=runInNewContext([
  'const TRIDENT_LOOKBACK_BARS_V3672=120;',
  extract('normalizeDailyBarsV361'),extract('tridentBarsV3672'),extract('tridentEngineV361'),
  'tridentEngineV361(report)'
 ].join('\n'),{report,n:x=>x===null||x===undefined||x===''||!Number.isFinite(Number(x))?null:Number(x),fmt:x=>String(x),datefmt:x=>x,pctTextV367:x=>String(x)});
 const values={pressure:web.pressure?.value??null,support:web.support?.value??null,preparatory:web.preparatory?.value??null};
 assert.deepEqual(values,{pressure:169,support:163,preparatory:160});
 assert.deepEqual(stockTrident(report.dailySeries,report.close),values);
 const manifest={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[code]:{code,ready:true,path:date+'/'+code+'.json',name:report.name,market:report.market,sha256:await sha256(bytes)}}};
 const fetcher=async url=>new URL(url).pathname.endsWith('/manifest.json')?json(manifest):new URL(url).pathname.endsWith('/'+date+'/'+code+'.json')?new Response(bytes):new Response('',{status:404});
 const reply=await getStock('8039',date,fetcher);
 assert.equal(await getStockByName(report.name,date,fetcher),reply);
 assert.match(reply,/台虹 8039｜2026-12-02 盤後/);
 assert.match(reply,/🔱 三叉戟防線\n壓力線：169\.00 元\n支撐線：163\.00 元\n預備防線：160\.00 元/);
 await assert.rejects(()=>getStock('8039','2026-12-03',fetcher),/STOCK_MANIFEST_OR_DATE_INVALID/);
});

test('missing volume and incomplete trident slots never substitute moving averages or zero',()=>{
 const bar=(open,high,low,close,volume)=>({open,high,low,close,volume});
 const bars=[bar(101,103,100,102,10),bar(99,103,98,102,20)];
 assert.deepEqual(stockTrident(bars,102),{pressure:null,support:98,preparatory:null});
 assert.match(stockTridentText({rows:bars,close:102}),/壓力線：尚未建立\n支撐線：98\.00 元\n預備防線：尚未建立/);
 assert.match(stockTridentText({rows:[...bars,bar(99,103,98,102,null)],close:102}),/同日量價不足/);
});

test('2471 life-line agrees with the archived 11/24 website image, independently of trident',async()=>{
 const {stockLifeModel,lifeText}=await import('./lifeline.mjs');
 const date='2026-11-24',code='2471';
 const bytes=await readFile(new URL('../data/research/'+date+'/'+code+'.json',import.meta.url));
 const raw=JSON.parse(bytes);
 const model=stockLifeModel(raw);
 assert.equal(model.close,60.60);
 assert.equal(model.line,59.60);
 assert.equal(model.event.k3Date,'2026-11-12');
 assert.equal(model.referenceOnly,false);
 assert.equal(model.lifecycleState,'SUPPORT_RECLAIMED');
 assert.equal(model.ma[5].toFixed(2),"60.62");
 assert.equal(model.observation.shortTerm.historicalResistance,66);
 assert.equal(model.range.low,53.70);
 assert.match(lifeText(model),/已站回生命線，尚未確認轉強/);
 assert.match(lifeText(model),/收盤比生命線高 1\.00 元/);
 assert.match(lifeText(model),/收盤比 5 日均線低 0\.02 元/);
 assert.match(lifeText(model),/16,504 張｜前 5 日均量的 1\.29 倍/);
 const manifest={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,stocks:{[code]:{code,ready:true,path:date+'/'+code+'.json',name:raw.name,market:raw.market,sha256:await sha256(bytes)}}};
 const fetcher=async url=>url.endsWith('/manifest.json')?Response.json(manifest):new Response(bytes);
 const reply=await getStock(code,date,fetcher);
 assert.match(reply,/🔱 三叉戟[\s\S]*🛡️ 生命線/);
 assert.match(keyboardFor({type:'stock_name',name:raw.name},reply).inline_keyboard.at(-1)[0].url,/2471/);
 assert.equal(keyboardFor({type:'stock_name',name:raw.name},'無法唯一確認名稱'),undefined);
 assert.equal(stockLifeModel({...raw,priceAdjustment:{verified:false}}),null);
 assert.equal(stockLifeModel({...raw,closeDate:'2026-11-25'}),null);
 assert.doesNotMatch(lifeText({...model,referenceOnly:true}),/收盤跌破 59\.60 元，支撐失守/);
});

test('TAIEX manual life-line uses verified points; turnover and breadth fail closed on date mismatch',async()=>{
 const {getMarket}=await import('./core.mjs');
 const {lifeText,marketLifeModel,officialMarketAmount,officialStockBreadth}=await import('./lifeline.mjs');
 const index=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url)));
 const now=new Date(index.closeDate+'T09:00:00Z'),date=index.closeDate;
 const [y,m,d]=date.split('-'),roc=(Number(y)-1911)+'/'+m+'/'+d;
 const payload={stat:'OK',fields:['日期','成交金額','發行量加權股價指數'],data:[[roc,'783,412,230,305',index.close.toFixed(2)]]};
 const fetcher=async url=>url.endsWith('/data/index/TAIEX.json')?Response.json(index):new Response('',{status:404});
 const turnoverFetcher=async (url)=>{assert.match(url,/^https:\/\/www\.twse\.com\.tw\/rwd\/zh\/afterTrading\/FMTQIK/);return Response.json(payload);};
 const result=await getMarket(fetcher,now,{includeLife:true,turnoverFetcher,breadthFetcher:async()=>new Response('',{status:502})});
 assert.equal(result.date,date);
 assert.match(result.text,/🛡️ 生命線[\s\S]* 點/);
 assert.match(result.text,/上市成交金額：7,834\.12 億元/);
 assert.match(result.text,/上市廣度：當日完整資料尚未核驗/);
 assert.doesNotMatch(result.text,/均量| 張| 元/);
 assert.doesNotMatch((await getMarket(fetcher,now,{turnoverFetcher:async()=>{throw Error('nonmanual must not fetch turnover');}})).text,/🛡️|成交金額/);
 assert.match(lifeText(marketLifeModel({...index,sourceReceipt:null},now),{market:true}),/暫不列價/);
 assert.equal(officialMarketAmount(payload,date,index.close+1),null);
 assert.equal(officialMarketAmount(payload,'2026-01-01',index.close),null);
 assert.equal(officialMarketAmount({...payload,data:[...payload.data,...payload.data]},date,index.close),null);
 const report={date:date.replaceAll('-',''),stat:'OK',tables:[{title:'漲跌證券數合計',fields:['類型','整體市場','股票'],data:[['上漲(漲停)','8,574(180)','907(47)'],['下跌(跌停)','3,543(105)','111(1)'],['持平','714','64']]}]};
 assert.deepEqual(officialStockBreadth(report,date),{up:907,down:111,flat:64});
 assert.equal(officialStockBreadth({...report,date:'20250101'},date),null);
 assert.equal(officialStockBreadth({...report,tables:[{...report.tables[0],fields:['類型','整體市場','ETF']}]},date),null);
 const liveBreadth=await getMarket(fetcher,now,{includeLife:true,turnoverFetcher,breadthFetcher:async url=>{
  assert.match(url,/MI_INDEX\?type=MS/);return Response.json(report);
 }});
 assert.match(liveBreadth.text,/上市股票（證交所）：上漲 907／下跌 111／持平 64/);
 assert.doesNotMatch(liveBreadth.text,/8,574|3,543/);
 assert.match(keyboardFor({type:'market'}).inline_keyboard[0][0].url,/market-outlook\.html$/);
});

test('TAIEX trident uses the website chart rule and never falls back to another date',async()=>{
 const {marketTridentText,stockTrident}=await import('./core.mjs');
 const index=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url)));
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const rule=html.slice(html.indexOf('function tridentEngineV361(report)'),html.indexOf('function tridentImageTextV361('));
 const web=runInNewContext(rule+'\ntridentEngineV361',{
   n:v=>Number.isFinite(v)?v:null,fmt:String,datefmt:String,tridentBarsV3672:r=>r.dailySeries.slice(-120)
 })(index);
 const levels=stockTrident(index.dailySeries,index.close);
 assert.deepEqual(levels,Object.fromEntries(['pressure','support','preparatory'].map(k=>[k,web[k]?.value??null])));
 const out=marketTridentText(index,index.closeDate);
 assert.match(out,/大盤三叉戟防線/);
 assert.match(out,/🔥壓力線：.*\n🔱支撐線：.*\n⚠️預備線：/u);
 for(const value of Object.values(levels))if(value!==null)assert.ok(out.includes(value.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2})+' 點'));
 assert.doesNotMatch(out,/元/);
 assert.match(marketTridentText(index,'2000-01-01'),/暫不列點位/);
 assert.match(marketTridentText({...index,volumeUnit:'lots'},index.closeDate),/暫不列點位/);
 assert.match(marketTridentText({...index,sourceReceipt:null},index.closeDate),/暫不列點位/);
});


test('manual market footer renders only the fixed official-page URL as the named link',async()=>{
 const {marketDisplayPart}=await import('./worker.mjs');
 const url='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/market-outlook.html';
 const text='臺灣加權指數｜2026-12-03 盤後\n🔱 大盤三叉戟防線\n'+url;
 const last=marketDisplayPart(text,'&lt;user&gt;\n'+url);
 assert.ok(last.startsWith('&lt;user&gt;\n'));
 assert.ok(last.endsWith('">石頭少爺Agent V9.33｜獨立大盤分析</a>'));
 assert.equal(marketDisplayPart('個股查詢 '+text,url),url);
 assert.equal(marketDisplayPart(text,url+'?other=true'),url+'?other=true');
});
