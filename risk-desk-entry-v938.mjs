import {buildRiskSnapshot,latestRiskSession} from './market-risk-snapshot-v934.mjs';
import {mountRiskDesk} from './risk-desk-v938.mjs';

const dateShape=/^20\d\d-\d\d-\d\d$/;
export async function loadRiskDesk({readJSON,verifyMarket,now=new Date()}) {
 const index=await readJSON('data/index/TAIEX.json');
 const date=index?.closeDate;
 if(!dateShape.test(date??'')||date!==latestRiskSession(index.tradingCalendar,now))
  return {snapshot:null,index:null,institutionalHistory:[]};
 const dates=index.tradingCalendar.dates.filter(d=>d<=date).slice(-5);
 const optional=path=>Promise.resolve().then(()=>readJSON(path)).catch(()=>null);
 const [market,institutionalHistory]=await Promise.all([
  optional('data/market/latest.json'),
  Promise.all(dates.map(d=>optional('data/market-risk-institutional/'+d+'.json')))
 ]);
 let verifiedMarketHash;
 try{verifiedMarketHash=(await verifyMarket(market,date))?.fingerprint;}catch{/* Incomplete evidence must not become breadth. */}
 const snapshot=buildRiskSnapshot({index,market,verifiedMarketHash,institutionalFacts:institutionalHistory.at(-1),now});
 return {snapshot,index,institutionalHistory:institutionalHistory.filter(Boolean)};
}
if(typeof document!=='undefined'){
 const host=document.getElementById('risk-desk-root938');
 if(host){
  const readJSON=async path=>{
   const result=await fetch(new URL(path,document.baseURI),{cache:'no-cache',signal:AbortSignal.timeout(12000)});
   if(!result.ok)throw Error('盤後封存未發布');
   return result.json();
  };
  // Only existing same-origin, published end-of-day inputs. No Worker or other
  // API call is added to the home, and this page never opens an intraday source.
  loadRiskDesk({readJSON,verifyMarket:(market,date)=>globalThis.ShitouLowBaseLifecycleV929?.verifyArchive(market,date)})
   .then(data=>mountRiskDesk(host,data),()=>mountRiskDesk(host,{snapshot:null,index:null,institutionalHistory:[]}));
 }
}
