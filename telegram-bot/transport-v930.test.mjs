import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDataFetcher,cachedFetcher,escapeHtml,htmlChunks,pickChineseCompanyName,constantTimeEqual} from './transport-v930.mjs';
import {parse,commands,keyboardFor,callbackCommand,getMarket,getStock,getStrategy,response} from './core.mjs';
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
