// Presentation only: classify report rows from the report's own verified market snapshot.
import {industryLabel} from './industry-label.mjs';

const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const iso=/^\d{4}-\d{2}-\d{2}$/;
const codeRx=/^\d{4,6}$/;
const sha=/^[a-f0-9]{64}$/;
const canonicalName=name=>name.trim().normalize('NFKC');
const head=/^((?:\d+\. )?(\d{4,6}) +)([^\n｜]+?)(?=｜| +\d[\d,.]* *元(?:｜|\n|$)|\n|$)/u;

export async function loadDailyIndustries(date,fetcher){
 try{
  if(typeof date!=='string'||!iso.test(date)||typeof fetcher!=='function')return new Map();
  const fetchJSON=async path=>{
   const r=await fetcher(site+path,{redirect:'manual',signal:AbortSignal.timeout(7000)});
   return r.ok?r.json():null;
  };
  const [calendar,source]=await Promise.all([fetchJSON('data/market/research-calendar.json'),fetchJSON('data/market/latest.json')]);
  const {generatedAt,contentSha256,note,exclusionStatus,...core}=source??{};
  if(calendar?.verified!==true||calendar.sourceSnapshotDate!==date||calendar.dates?.at(-1)!==date||
     !sha.test(contentSha256||'')||contentSha256!==calendar.sourceSnapshotHash||
     core.tradeDateIso!==date||core.tradeDate!==date.replaceAll('-','')||core.marketCoverageReady!==true||
     !Array.isArray(core.rows)||!core.rows.length||core.counts?.totalRows!==core.rows.length)return new Map();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(core)))),x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==contentSha256)return new Map();
  const rows=new Map(),seen=new Set();
  for(const q of core.rows){
   if(typeof q?.code!=='string'||!codeRx.test(q.code))continue;
   if(seen.has(q.code)){rows.delete(q.code);continue;}
   seen.add(q.code);
   if(q.quoteDate!==core.tradeDate||!['TWSE','TPEX'].includes(q.market)||typeof q.name!=='string'||!q.name.trim())continue;
   rows.set(q.code,{market:q.market,name:canonicalName(q.name),industry:q.industryName||q.industry||q.industryCode});
  }
  return rows;
 }catch{return new Map();}
}

export function strategyRowIdentity(line,industries){
 const m=typeof line==='string'&&line.match(head);
 const q=m&&industries?.get(m[2]);
 return q?.name===canonicalName(m?.[3]??'')?{code:m[2],market:q.market}:null;
}

export function labelStrategyRow(line,industries){
 if(typeof line!=='string')return line;
 const m=line.match(head);
 if(!m)return line;
 const q=industries?.get(m[2]);
 const label=industryLabel(q?.name===canonicalName(m[3])?q.industry:undefined);
 const end=m[0].length;
 return line.slice(0,end)+label+line.slice(end);
}
