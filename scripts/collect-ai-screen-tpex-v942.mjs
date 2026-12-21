import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {normalizeTpexAmount,overlayTpexAmount,tpexOfficialUrl} from './ai-screen-tpex-v942.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
const read=async (root,p)=>JSON.parse(await readFile(resolve(root,p),'utf8'));
export async function tpexSupplementPlan({root=process.cwd(),index,market,screen}){
  const date=market?.tradeDateIso,days=index?.tradingCalendar?.dates;
  if(index?.tradingCalendar?.verified!==true||index.closeDate!==date||!Array.isArray(days)||!days.includes(date))throw Error('AI supplement session unverified');
  const sessions=days.slice(0,days.indexOf(date)+1).slice(-6);
  if(sessions.length!==6)throw Error('AI supplement lacks six official sessions');
  const pending=[],unincorporated=[];
  for(const day of sessions){
    const snapshot=day===date?market:await read(root,'data/market/archive/'+day+'.json');
    const {generatedAt,contentSha256,note,exclusionStatus,...core}=snapshot;
    if(snapshot.tradeDateIso!==day||snapshot.marketCoverageReady!==true||!Array.isArray(snapshot.rows)||
      snapshot.rows.length!==snapshot.counts?.totalRows||sha(JSON.stringify(core))!==contentSha256||
      !snapshot.rows.every(r=>r.quoteDate===day.replaceAll('-','')))throw Error('AI supplement archive unverified '+day);
    const quotes=new Map(snapshot.rows.map(r=>[r.code,r]));
    if(quotes.size!==snapshot.rows.length)throw Error('AI supplement duplicate quote '+day);
    if(!snapshot.rows.some(r=>r.market==='TPEX'&&r.tradeValueSource!=='OFFICIAL_REPORTED'))continue;
    const path=resolve(root,'data/ai-screen/tpex/'+day+'.json');
    const receipt=await overlayTpexAmount(quotes,snapshot,path);
    if(!receipt)pending.push({day,snapshot,path});
    else if(!screen?.tpexReceipts?.some(r=>r.date===receipt.date&&r.sourceSha256===receipt.sourceSha256&&r.matched===receipt.matched))unincorporated.push(day);
  }
  return {pending,unincorporated,refreshAI:!!(pending.length||unincorporated.length)};
}
export async function collectTpexSupplements(options,fetcher=fetch){
  const plan=await tpexSupplementPlan(options);
  for(const {day,snapshot,path} of plan.pending){
    try{
      const response=await fetcher(tpexOfficialUrl(day),{headers:{Accept:'application/json','User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(20000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      const raw=Buffer.from(await response.arrayBuffer());
      const receipt=normalizeTpexAmount(raw,snapshot);
      await mkdir(dirname(path),{recursive:true});
      const stage=path+'.'+process.pid+'.tmp';
      await writeFile(stage,JSON.stringify(receipt)+'\n');
      await rename(stage,path);
      console.log('Verified AI TPEx receipt',day,receipt.entries.length);
    }catch(e){console.warn('AI TPEx receipt remains pending',day,e.message);}
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const root=process.cwd();
  const market=await read(root,'data/market/latest.json'),index=await read(root,'data/index/TAIEX.json');
  let screen=null;
  try{screen=await read(root,'data/ai-screen/latest.json');}catch(e){if(e.code!=='ENOENT')throw e;}
  await collectTpexSupplements({root,index,market,screen});
}
