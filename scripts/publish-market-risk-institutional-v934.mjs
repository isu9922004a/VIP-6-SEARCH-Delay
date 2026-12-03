import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {latestRiskSession,TWSE_INSTITUTIONAL_SOURCE,verifyInstitutionalFacts} from '../market-risk-snapshot-v934.mjs';

const tpex='https://www.tpex.org.tw/openapi/v1/tpex_3insti_summary';
function amount(x){
 const text=String(x??'').replaceAll(',','').trim();
 if(!/^-?\d+$/.test(text)||!Number.isSafeInteger(Number(text)))throw Error('invalid institutional amount');
 return Number(text);
}
function key(x){return String(x??'').normalize('NFKC').trim();}
function amounts(rows,id){
 const chosen=rows.filter(r=>key(r[0])===id);
 if(chosen.length!==1)throw Error('missing or duplicate '+id);
 const [,b,s,n]=chosen[0].map((x,i)=>i?amount(x):x);
 if(b<0||s<0||b-s!==n)throw Error('institutional balance mismatch');
 return n;
}
export function parseInstitutionalExchange(data,market,date){
 const compact=date.replaceAll('-',''),roc=String(Number(date.slice(0,4))-1911)+compact.slice(4);
 if(market==='TWSE'){
  if(data?.stat!=='OK'||data.date!==compact||!Array.isArray(data.data)||
     JSON.stringify(data.fields)!==JSON.stringify(['單位名稱','買進金額','賣出金額','買賣差額']))throw Error('TWSE date/columns mismatch');
  const a=name=>amounts(data.data,name);
  return {foreign:a('外資及陸資(不含外資自營商)'),trust:a('投信'),dealer:a('自營商(自行買賣)')+a('自營商(避險)'),total:a('合計')};
 }
 if(market!=='TPEX'||!Array.isArray(data)||!data.length||data.some(r=>r?.Date!==roc))throw Error('TPEX date mismatch');
 const rows=data.map(r=>[r.Investor,r.PurchaseAmount,r.SaleAmount,r.Net]),a=name=>amounts(rows,name);
 return {foreign:a('外資及陸資(不含自營商)'),trust:a('投信'),dealer:a('自營商合計'),total:a('三大法人合計*')};
}
async function officialRow(market,date,source,provided){
 let text=provided;
 if(text==null){
  const res=await fetch(source,{signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'},redirect:'error'});
  if(!res.ok)throw Error('HTTP '+res.status);
  text=await res.text();
 }
 const row=parseInstitutionalExchange(JSON.parse(text),market,date);
 if(row.total!==row.foreign+row.trust+row.dealer)throw Error('three-component total differs from exchange');
 return {market,...row,source,sourceSha256:createHash('sha256').update(text).digest('hex'),retrievedAt:new Date().toISOString()};
}
async function main(){
 const now=new Date(),today=new Date(+now+8*3600000).toISOString().slice(0,10);
 const index=JSON.parse(await readFile('data/index/TAIEX.json','utf8'));
 if(index.closeDate!==today||latestRiskSession(index.tradingCalendar,now)!==today){
  console.log('No same-day verified close');return;
 }
 const twse=TWSE_INSTITUTIONAL_SOURCE+'?dayDate='+today.replaceAll('-','')+'&type=day&response=json';
 const dir='data/market-risk-institutional',file=dir+'/'+today+'.json';
 let prior;
 try{prior=JSON.parse(await readFile(file,'utf8'));}catch{/* no previous archive */}
 if(verifyInstitutionalFacts(prior,today)?.scope==='上市櫃'){console.log('Both official receipts already verified');return;}
 const current=new Map(verifyInstitutionalFacts(prior,today)?prior.markets.map(row=>[row.market,row]):[]);
 for(const result of await Promise.allSettled([
  officialRow('TWSE',today,twse),
  officialRow('TPEX',today,tpex)
 ])){
  if(result.status==='fulfilled')current.set(result.value.market,result.value);
  else console.warn('Official source pending:',result.reason.message);
 }
 const next={schema:'OFFICIAL_RISK_INSTITUTIONAL_V934',date:today,markets:[...current.values()].sort((a,b)=>a.market.localeCompare(b.market))};
 if(!verifyInstitutionalFacts(next,today))throw Error('No official receipt is ready');
 if(prior&&JSON.stringify(next.markets.map(x=>x.sourceSha256))===JSON.stringify(prior.markets.map(x=>x.sourceSha256)))return;
 await mkdir(dir,{recursive:true});await writeFile(file+'.tmp',JSON.stringify(next)+'\n');await rename(file+'.tmp',file);
 console.log(JSON.stringify(verifyInstitutionalFacts(next,today)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
