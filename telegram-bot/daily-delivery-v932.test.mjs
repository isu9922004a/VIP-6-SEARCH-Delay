import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDailyParts,deliverDailyParts} from './daily-delivery-v932.mjs';
import {htmlChunks} from './transport-v930.mjs';

const date='2026-11-27';
const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
function makeStorage(){
 const map=new Map();let lock=Promise.resolve();
 return {map,get:async k=>clone(map.get(k)),transaction(fn){
  const p=lock.then(async()=>{const draft=new Map(map);
   const result=await fn({get:async k=>clone(draft.get(k)),put:async(k,v)=>{assert.ok(Buffer.byteLength(JSON.stringify(v))<=128*1024);draft.set(k,clone(v));},delete:async k=>draft.delete(k)});
   map.clear();for(const [k,v] of draft)map.set(k,v);return result;
  });lock=p.catch(()=>{});return p;
 }};
}
const market={date,verified:true,text:'市場 & 大盤'};
const strategies=Array.from({length:6},(_,i)=>({strategy:i+1,date,verified:true,complete:true,formal:1,unavailable:0,rows:['候選 '+i],observations:[],name:'策略 '+(i+1)}));
test('six same-day complete lists required; top-only lists rejected',()=>{
 const build=(s=strategies,m=market)=>buildDailyParts({date,market:m,strategies:s,chunk:htmlChunks});
 assert.ok(build()?.join('').includes('市場 &amp; 大盤'));
 assert.equal(build(strategies.slice(0,5)),null);
 assert.equal(build(strategies,{...market,date:'2026-11-26'}),null);
 assert.equal(build(strategies.map((x,i)=>i===2?{...x,formal:13}:x)),null);
 assert.equal(build(strategies.map((x,i)=>i===2?{...x,verified:false}:x)),null);
});
test('all rows, escaped long segments, observed and partial zero separate',()=>{
 const rows=Array.from({length:80},(_,i)=>'候選-'+i+' & < '+ '中'.repeat(150));
 const s=strategies.map((x,i)=>i===0?{...x,rows,formal:rows.length,observations:['觀察甲']}:i===1?{...x,rows:[],formal:0,complete:false,unavailable:129}:x);
 const parts=buildDailyParts({date,market,strategies:s,chunk:htmlChunks});
 assert.ok(parts.every(p=>p.length<=4096));const all=parts.join('');
 assert.ok(all.includes('候選-79'));assert.ok(all.includes('觀察甲'));
 assert.ok(all.includes('不代表全市場零入選'));assert.ok(all.includes('&lt;'));
});
test('resume after failure, original report frozen, delivered segments removed',async()=>{
 const storage=makeStorage(),sent=[];let n=0;const opts={storage,date,parts:['a','b','c'],makeId:()=>String(++n)};
 const first=await deliverDailyParts({...opts,send:async x=>{if(x==='b')throw Error('offline');sent.push(x);}});
 assert.equal(first.status,'retry');assert.equal(first.next,1);
 assert.equal((await deliverDailyParts({...opts,parts:['replacement'],send:async x=>{sent.push(x)}})).status,'complete');
 assert.deepEqual(sent,['a','b','c']);
 assert.equal((await deliverDailyParts({...opts,send:async()=>assert.fail('duplicate')})).status,'complete');
 assert.equal(storage.map.size,1);
});
test('large report stored in bounded values, resumable batches',async()=>{
 const storage=makeStorage(),parts=Array.from({length:40},(_,i)=>String(i)+'中'.repeat(4090)),sent=[];
 let n=0;const opts={storage,date,parts,maxParts:12,makeId:()=>String(++n),send:async x=>sent.push(x)};
 for(let i=0;i<4;i++){const r=await deliverDailyParts(opts);assert.equal(r.status,i===3?'complete':'pending');}
 assert.deepEqual(sent,parts);assert.equal(storage.map.size,1);
});
test('concurrent send claims only one active segment',async()=>{
 const storage=makeStorage(),parts=['a'],sent=[];let n=0,release,started;
 const ready=new Promise(r=>{started=r}),gate=new Promise(r=>{release=r});
 const opts={storage,date,parts,makeId:()=>String(++n)};
 const first=deliverDailyParts({...opts,send:async x=>{sent.push(x);started();await gate;}});
 await ready;
 const second=await deliverDailyParts({...opts,send:async()=>assert.fail('concurrent duplicate')});
 assert.equal(second.status,'busy');release();
 assert.equal((await first).status,'complete');assert.deepEqual(sent,['a']);
});

test('full-only scheduled collector waits until 18:00 Taipei and all six verified payloads',async()=>{
 const {collectDailyPush}=await import('./worker.mjs');
 const now=new Date('2026-11-27T10:00:00Z');
 const opts={date,now,fetcher:()=>{throw Error('unexpected fetch')},loadMarket:async()=>market,loadStrategy:async n=>({ready:true,dailyRank:strategies[n-1]})};
 assert.ok((await collectDailyPush(opts)).length>=8);
 assert.equal(await collectDailyPush({...opts,now:new Date('2026-11-27T09:59:00Z')}),null);
 assert.ok((await collectDailyPush({...opts,now:new Date('2026-11-27T15:30:00Z')})).length>=8);
 assert.equal(await collectDailyPush({...opts,now:new Date('2026-11-27T16:00:00Z')}),null);
 assert.equal(await collectDailyPush({...opts,loadMarket:async()=>({...market,date:'2026-11-26'})}),null);
 assert.equal(await collectDailyPush({...opts,loadStrategy:async n=>n===3?{ready:false}:({ready:true,dailyRank:strategies[n-1]})}),null);
 assert.equal(await collectDailyPush({...opts,loadStrategy:async n=>n===4?{ready:true}:({ready:true,dailyRank:strategies[n-1]})}),null);
});


test('single-recipient release schedules only the explicit private target and never falls back when invalid',async()=>{
 const {default:worker,pushRecipients,preferenceReply,TelegramState}=await import('./worker.mjs');
 const targeted='123456789',other='987654321';
 const scheduled=[];
 const env={TELEGRAM_BOT_TOKEN:'test-not-a-credential',TELEGRAM_WEBHOOK_SECRET:'test',TELEGRAM_CHAT_IDS:targeted+','+other,ALLOW_FULL_PUSH:'0',
  TELEGRAM_STATE:{idFromName:id=>id,get:id=>({fetch:async(_url,req)=>{scheduled.push([id,JSON.parse(req.body)]);return new Response('ok');}})}};
 const ctx={waitUntil:promise=>promise};
 assert.deepEqual(pushRecipients(env),[]);
 const personal={...env,TELEGRAM_PERSONAL_PUSH_ID:targeted};
 assert.deepEqual(pushRecipients(personal),[targeted]);
 assert.deepEqual(pushRecipients({...personal,ALLOW_FULL_PUSH:'1'}),[targeted]);
 for(const invalid of ['-100','1,2','555',' ','9999999999999999'])assert.deepEqual(pushRecipients({...personal,TELEGRAM_PERSONAL_PUSH_ID:invalid,ALLOW_FULL_PUSH:'1'}),[]);
 await worker.scheduled({},env,ctx);
 await worker.scheduled({},{...personal,TELEGRAM_PERSONAL_PUSH_ID:'555',ALLOW_FULL_PUSH:'1'},ctx);
 await worker.scheduled({},personal,ctx);
 assert.deepEqual(scheduled,[[targeted,{kind:'push',id:targeted}]]);
 const health=await (await worker.fetch(new Request('https://test.invalid/health'),personal,ctx)).json();
 assert.equal(health.personalPushEnabled,true);
 assert.equal(health.fullPushEnabled,false);
 assert.ok(!JSON.stringify(health).includes(targeted));
 let checks=0;
 const storage={get:async()=>{checks++;return true;},put:async()=>{}};
 assert.match(await preferenceReply({type:'subscribe'},storage,personal,targeted),/六套資料核驗/);
 assert.match(await preferenceReply({type:'subscribe'},storage,personal,other),/尚未啟用/);
 const directPush=new Request('https://internal/push',{method:'POST',body:JSON.stringify({kind:'push',id:other})});
 await new TelegramState({storage},personal).fetch(directPush);
 assert.equal(checks,0);
});


test('two-stage personal push sends an early market brief, never partially sends rankings, and resumes each stage independently',async()=>{
 const {collectStrategyPush,deliverPersonalStages}=await import('./worker.mjs');
 const {dailyDeliveryKey}=await import('./daily-delivery-v932.mjs');
 const date='2026-12-03',now=new Date(date+'T08:00:00Z');
 const entries=new Map(),counts={brief:0,strategies:0},sent=[];
 const storage={get:async k=>structuredClone(entries.get(k)),put:async(k,v)=>{entries.set(k,structuredClone(v));},delete:async k=>entries.delete(k)};
 storage.transaction=async fn=>fn(storage);
 let all=false,sendFails=true;
 const resolved=async (n,day)=>({ready:true,dailyRank:{strategy:n,date:day,name:'策略'+n,verified:true,complete:all||n!==2,formal:1,unavailable:all||n!==2?0:2,rows:['樣本 '+n],observations:[]}});
 const opts={date,now,storage,send:async part=>{
  if(part.includes('樣本 2')&&sendFails){sendFails=false;throw Error('test interruption');}sent.push(part);
 },loadBrief:async()=>{counts.brief++;return '已驗證大盤快報';},
 loadStrategies:async params=>{counts.strategies++;return collectStrategyPush({...params,loadStrategy:resolved});}};
 await deliverPersonalStages({...opts,now:new Date(date+'T06:59:00Z')});
 assert.deepEqual(sent,[]);
 await deliverPersonalStages(opts);await deliverPersonalStages(opts);
 assert.deepEqual(sent,['已驗證大盤快報']);
 assert.deepEqual(counts,{brief:1,strategies:2});
 assert.equal(entries.has(dailyDeliveryKey(date,'strategies')),false);
 all=true;
 await deliverPersonalStages(opts);await deliverPersonalStages(opts);await deliverPersonalStages(opts);
 assert.equal(sent.filter(x=>x==='已驗證大盤快報').length,1);
 assert.equal(sent.filter(x=>x.includes('六套完整榜單')).length,1);
 assert.equal(sent.filter(x=>x.includes('樣本 1')).length,1);
 assert.equal(sent.filter(x=>x.includes('樣本 2')).length,1);
 assert.ok(sent.some(x=>x.includes('樣本 6')));
 assert.equal(await collectStrategyPush({date,now,loadStrategy:async(n)=>resolved(n,'2026-12-02')}),null);
});

test('market brief first stage requires same-day TAIEX, verified turnover, and TWSE stocks breadth',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {marketBrief}=await import('./market-brief-v1.mjs');
 const index=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url)));
 const date=index.closeDate,now=new Date(date+'T08:00:00Z'),[y,m,d]=date.split('-');
 const [y0,y1,y2]=[Number(y)-1911,m,d];
 const turnover={stat:'OK',fields:['日期','成交金額','發行量加權股價指數'],data:[[y0+'/'+y1+'/'+y2,'783,412,230,305',index.close.toFixed(2)]]};
 const breadth={stat:'OK',date:date.replaceAll('-',''),tables:[{title:'漲跌證券數合計',fields:['類型','整體市場','股票'],data:[['上漲(漲停)','8,574(180)','907(47)'],['下跌(跌停)','3,543(105)','111(1)'],['持平','714','64']]}]};
 const settings={date,now,archiveFetcher:async()=>new Response('',{status:404}),fetcher:async()=>Response.json(index),turnoverFetcher:async()=>Response.json(turnover),breadthFetcher:async()=>Response.json(breadth)};
 const reply=await marketBrief(settings);
 assert.match(reply,/盤後快報/);
 assert.match(reply,/7,834\.12 億元/);
 assert.match(reply,/上漲 907／下跌 111／持平 64/);
 assert.doesNotMatch(reply,/8,574|3,543|完整榜單｜/);
 assert.equal(await marketBrief({...settings,breadthFetcher:async()=>Response.json({...breadth,date:'20250101'})}),null);
 assert.equal(await marketBrief({...settings,turnoverFetcher:async()=>new Response('',{status:503})}),null);
 assert.equal(await marketBrief({...settings,fetcher:async()=>Response.json({...index,sourceReceipt:null})}),null);
});


test('early brief serves validated dated TWSE archive when Worker cannot reach TWSE directly',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {marketBrief}=await import('./market-brief-v1.mjs');
 const date='2026-12-03',now=new Date(date+'T14:00:00Z');
 const archive=JSON.parse(await readFile(new URL('../data/postmarket-brief/'+date+'.json',import.meta.url)));
 const current=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url)));
 const archivedRows=current.dailySeries.filter(row=>row.date<=date);
 assert.equal(archive.close,archivedRows.at(-1)?.close);
 const index={...current,close:archive.close,closeDate:date,dailySeries:archivedRows,sourceReceipt:{sha256:archive.indexReceiptSha256}};
 const fails=async()=>new Response('',{status:503});
 const settings={date,now,turnoverFetcher:fails,breadthFetcher:fails,fetcher:async()=>Response.json(index)};
 const fromArchive=doc=>async url=>{
  assert.match(url,/^https:\/\/raw\.githubusercontent\.com\/isu9922004a\/VIP-6-SEARCH-Delay\/main\/data\/postmarket-brief\/2026-12-03\.json$/);
  return Response.json(doc);
 };
 const text=await marketBrief({...settings,archiveFetcher:fromArchive(archive)});
 assert.match(text,/7,834\.12 億元（證交所封存）/);
 assert.match(text,/上漲 907／下跌 111／持平 64/);
 for(const bad of [{...archive,date:'2026-12-02'},{...archive,scope:'ALL_SECURITIES'},{...archive,indexReceiptSha256:'0'.repeat(64)},{...archive,close:archive.close+1},{...archive,publishedAt:'2026-12-05T04:00:00Z'}])assert.equal(await marketBrief({...settings,archiveFetcher:fromArchive(bad)}),null);
});
