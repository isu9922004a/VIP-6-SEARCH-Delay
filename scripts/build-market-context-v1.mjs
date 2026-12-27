import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {checkedQuotes} from './build-price-check.mjs';
import {overlayTpexAmount} from './ai-screen-tpex-v942.mjs';
import {SCHEMA,ROOT,TDCC_URL,breakoutContext,sectorContext,marketWind,holderContext} from '../market-context-v1.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const safe=x=>typeof x==='string'&&/^\d{4}$/.test(x);
const iso=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function seal(d){return {...d,contentSha256:sha(JSON.stringify(d))}}
function verify(d){const {contentSha256,...core}=d??{};return sha(JSON.stringify(core))===contentSha256}
export function parseTdcc(bytes,retrievedAt){
 const lines=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'').trim().split(/\r?\n/);
 assert.equal(lines.shift(),'資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%');
 let date;const groups=new Map();
 for(const line of lines){const [day,raw,level,holders,shares,pct,...rest]=line.split(',');
  assert.ok(!rest.length&&/^\d{8}$/.test(day));const dt=day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6);
  assert.ok(iso(dt)&&(!date||date===dt));date=dt;
  const code=raw.trim();if(!safe(code))continue;
  assert.ok([level,holders,shares].every(x=>/^\d+$/.test(x))&&/^\d+(?:\.\d+)?$/.test(pct));
  const l=Number(level),h=Number(holders),s=Number(shares),p=Number(pct);
  assert.ok(l>=1&&l<=17&&Number.isSafeInteger(h)&&Number.isSafeInteger(s)&&p>=0&&p<=100);
  if(!groups.has(code))groups.set(code,new Map());const a=groups.get(code); assert.ok(!a.has(l));a.set(l,{h,s,p});
 }
 const rows={}; for(const [code,a] of groups){if(a.size!==17)continue;const l=a.get(15),t=a.get(17),adj=a.get(16);
  const own=[...a.entries()].filter(([k])=>k<=15).map(([,x])=>x);
  if(!t.s||t.p!==100||!t.h||own.reduce((s,v)=>s+v.h,0)!==t.h||own.reduce((s,v)=>s+v.s,0)-adj.s!==t.s||Math.abs(100*l.s/t.s-l.p)>.011||l.h>t.h||l.s>t.s)continue;
  rows[code]={pct:l.p,largeHolders:l.h,totalHolders:t.h,totalShares:t.s};
 }
 assert.ok(Object.keys(rows).length>1500,'TDCC coverage insufficient');
 return seal({schema:'TDCC_1000_LOT_WEEK_V1',date,source:TDCC_URL,sourceSha256:sha(bytes),retrievedAt,rows});
}
async function holders(date,override){
 await mkdir(ROOT+'holders',{recursive:true});
 try{
  let bytes;if(override)bytes=await readFile(override);else{const r=await fetch(TDCC_URL,{signal:AbortSignal.timeout(35000),redirect:'error'});assert.ok(r.ok);bytes=Buffer.from(await r.arrayBuffer());}
  const d=parseTdcc(bytes,new Date().toISOString()),target=ROOT+'holders/'+d.date+'.json';
  if(d.date<=date){
   let existing;try{existing=await read(target);}catch(e){if(e.code!=='ENOENT')throw e}
   if(!existing)await writeFile(target,JSON.stringify(d)+'\n');
   else assert.ok(verify(existing)&&existing.schema===d.schema&&existing.source===TDCC_URL&&existing.date===d.date,'Bad existing TDCC receipt');
  }
 }catch(e){console.warn('TDCC pending:',e.message);}
 const archives=[];
 for(const file of await readdir(ROOT+'holders'))if(/^\d{4}-\d{2}-\d{2}\.json$/.test(file)){
  const d=await read(ROOT+'holders/'+file);
  assert.ok(d.schema==='TDCC_1000_LOT_WEEK_V1'&&d.source===TDCC_URL&&/^[a-f0-9]{64}$/.test(d.sourceSha256)&&d.date+'.json'===file&&verify(d));
  if(d.date<=date)archives.push(d);
 }return archives;
}
async function officialAmount(snapshot){
 const quotes=checkedQuotes(snapshot,snapshot.tradeDateIso),meta=await overlayTpexAmount(quotes,snapshot,'data/ai-screen/tpex/'+snapshot.tradeDateIso+'.json');
 return {snapshot:{...snapshot,rows:[...quotes.values()]},meta};
}
export async function build({tdccFile}={}){
 const m=await read('data/market/latest.json'),date=m.tradeDateIso,calendar=await read('data/market/research-calendar.json');
 assert.ok(m.marketCoverageReady&&calendar.verified&&calendar.sourceSnapshotDate===date&&calendar.sourceSnapshotHash===m.contentSha256&&calendar.dates.at(-1)===date);
 const prevDate=calendar.dates.at(-2),prev=await read('data/market/archive/'+prevDate+'.json');
 assert.equal(prev.tradeDateIso,prevDate);
 const a=await officialAmount(m),b=await officialAmount(prev);
 const proof=await read('data/price-check/latest.json').catch(()=>null);
 const prices=proof?.schema==='PRICE_WINDOW_V1'&&proof.date===date&&proof.snapshotHash===m.contentSha256&&verify(proof)?proof.records:{};
 const breadth=await read('data/postmarket-breadth/latest.json').catch(()=>null);
 const wind=marketWind(breadth,m.contentSha256,date),sectors=sectorContext(a.snapshot,b.snapshot),archives=await holders(date,tdccFile);
 const common={schema:SCHEMA,date,snapshotHash:m.contentSha256},stockRows={},identities=[];
 for(const q of m.rows){if(!safe(q.code))continue;
  const breakout=breakoutContext(prices[q.code],q),h=holderContext(q.code,archives,date);
  stockRows[q.code]={code:q.code,name:q.name,market:q.market,sector:q.market+':'+q.industryCode,breakout,holders:h};
  identities.push({code:q.code,name:q.name,market:q.market});
 }
 const counts={universe:identities.length,breakout:Object.values(stockRows).filter(r=>r.breakout).length,holders:Object.values(stockRows).filter(r=>r.holders).length,oneWeek:Object.values(stockRows).filter(r=>r.holders?.oneWeek).length,fourWeek:Object.values(stockRows).filter(r=>r.holders?.fourWeek).length};
 const board={...common,wind,sectors,counts,previousDate:prevDate,receipts:{priorSnapshotHash:prev.contentSha256,tpexAmount:a.meta,priorTpexAmount:b.meta,priceCheckHash:Object.keys(prices).length?proof.contentSha256:null,holders:archives.map(({date,source,sourceSha256,contentSha256})=>({date,source,sourceSha256,contentSha256}))}};
 const emit=async (path,obj)=>{const text=JSON.stringify(obj)+'\n';await writeFile(ROOT+path,text);return {path,sha256:sha(text)}};
 const market=await emit('market.json',board),shards={};
 for(const prefix of new Set(identities.map(r=>r.code[0]))){const rows=Object.fromEntries(Object.entries(stockRows).filter(([code])=>code.startsWith(prefix)));shards[prefix]=await emit(prefix+'.json',{...common,rows});}
 await emit('manifest.json',{...common,identities,market,shards});
 console.log('VERIFIED MARKET CONTEXT',JSON.stringify({date,counts,wind,sectors:sectors.coverage,common:sectors.common,top:sectors.rows.filter(r=>r.rank===1)}));
}
if(process.argv[1]?.endsWith('/build-market-context-v1.mjs'))await build({tdccFile:process.argv[2]});
