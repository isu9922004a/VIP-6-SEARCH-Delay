// Independent, per-session warm-up receipts. Only raw exchange responses already
// authenticated by V9.64 are read. Never fetch or publish the cache itself.
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {parseReferenceDay} from './build-long-history.mjs';
import {sourceUrl} from './build-official-research-history.mjs';

export const REFERENCE_SCHEMA='BREAKOUT_REFERENCE_V1';
const sha=x=>createHash('sha256').update(x).digest('hex');
const positive=n=>Number.isFinite(n)&&n>0;
export async function researchDay(root,market,date){
  const bytes=gunzipSync(await readFile(resolve(root,'data/research/days/'+market+'-'+date+'.json.gz')));
  const day=JSON.parse(bytes);
  assert(day.schema==='OFFICIAL_MARKET_DAY_V1'&&day.market===market&&day.date===date&&day.volumeUnit==='shares'&&
    day.source===sourceUrl(market,date)&&/^[a-f0-9]{64}$/.test(day.sourceSha256),'研究日 K 來源未核對 '+market+' '+date);
  const rows=new Map(day.rows.map(r=>[r.code,r]));
  assert(rows.size===day.rows.length&&rows.size>0&&day.rows.every(r=>r.date===date&&/^\d{4}$/.test(r.code)));
  return {date,rows,sha256:sha(bytes)};
}
export function referenceDayCheck(previous,day,official){
  // The receipt covers every code on this date. Missing, invalid or reset
  // records are explicitly excluded. The earlier date's close is the ONLY
  // other date that can participate in the check.
  const excluded=[];
  for(const [code,b] of day.rows){
    const r=official.rows.get(code),p=previous.rows.get(code);
    if(!positive(p?.close)||!r||!['open','high','low','close','volume'].every(k=>positive(r[k])&&b[k]===r[k])||
        !positive(r.reference)||Math.abs(r.reference-p.close)>0.011)excluded.push(code);
  }
  return {market:official.market,date:day.date,previous:previous.date,prevHash:previous.sha256,dayHash:day.sha256,
    sourceHash:official.sha256,count:day.rows.size,excluded:excluded.sort()};
}
export async function buildBreakoutReference({root=process.cwd(),cache=process.env.V964_REFERENCE_CACHE||'/tmp/v964-reference'}={}){
  const {contentSha256,...long}=JSON.parse(await readFile(resolve(root,'data/long-history/latest.json')));
  assert(long.schema==='LONG_HISTORY_V1'&&contentSha256===sha(JSON.stringify(long))&&long.dates.at(-1)===long.date);
  // 79 preceding sessions for an 80-bar squeeze and 30 for the rolling archive.
  const dates=long.dates.slice(-110),receipts=[];
  assert(dates.length===110&&dates.every((d,i)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&(!i||d>dates[i-1])));
  for(const market of ['TWSE','TPEX']){
    let prev=await researchDay(root,market,dates[0]);
    for(const date of dates.slice(1)){
      const evidence=long.dailyHashes.find(x=>x.date===date&&x.market===market);
      const b=await readFile(resolve(cache,market+'-'+date+'.json'));
      const raw=parseReferenceDay(b,market,date);
      assert(raw.sha256===evidence?.sha256&&raw.url===evidence.url,'官方價量指紋不符 '+market+' '+date);
      const day=await researchDay(root,market,date);
      receipts.push(referenceDayCheck(prev,day,raw));
      prev=day;
    }
  }
  const body={schema:REFERENCE_SCHEMA,date:long.date,sourceHash:contentSha256,dates,receipts};
  return {...body,contentSha256:sha(JSON.stringify(body))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const data=await buildBreakoutReference();
  const file=resolve('data/breakout-reference/latest.json');
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file+'.tmp',JSON.stringify(data)+'\n');
  await rename(file+'.tmp',file);
  console.log('Official warm-up checks',data.date,data.receipts.length,'receipts',data.receipts.reduce((n,r)=>n+r.count-r.excluded.length,0),'comparable daily quotes');
}
