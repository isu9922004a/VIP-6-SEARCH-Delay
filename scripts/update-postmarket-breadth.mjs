// The exchange company roster, trading halts and signed quotes define this
// universe. The market snapshot alone omits non-trading and ex-rights stocks.
import {createHash} from 'node:crypto';
import {readFile,writeFile,appendFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {collect,breadthWindow} from './collect-enhanced-macd-v923.mjs';
import {verifyPublishableSnapshot} from './update-market-snapshot.mjs';
import {marketWind} from '../market-context-v1.mjs';
import {latestRiskSession} from '../market-risk-snapshot-v934.mjs';
import Trend from '../postmarket-trend-v926.js';

const sha=data=>createHash('sha256').update(data).digest('hex');
const root='data/postmarket-breadth/';
const read=path=>readFile(path,'utf8');
const json=async path=>JSON.parse(await read(path));
const exchanges=['TWSE','TPEX'];

export function breadthScope({market,index,calendar,historyText,now=new Date()}){
 const date=latestRiskSession(index?.tradingCalendar,now);
 if(!date||index?.tradingCalendar?.verified!==true||index.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||
   index.closeDate!==date||index.completed!==true||index.dailySeries?.at(-1)?.date!==date)
  return {state:'WAITING',reason:'等候官方交易日曆和加權指數收盤',date};
 if(market?.tradeDateIso!==date||market.marketCoverageReady!==true)
  return {state:'WAITING',reason:'等候同日官方行情',date};
 verifyPublishableSnapshot(market);
 const snapshotHash=market.contentSha256,history=JSON.parse(historyText);
 const sessions=index.tradingCalendar.dates.filter(d=>d<=date).slice(-21);
 if(sessions.length!==21||history.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||history.verified!==true||
    history.date!==date||history.universe!==market.rows.length||history.snapshotContentSha256!==snapshotHash||
    calendar?.verified!==true||calendar.sourceSnapshotDate!==date||calendar.sourceSnapshotHash!==snapshotHash||
    !sessions.every((s,i)=>s===calendar.dates?.at(i-21)&&s===history.researchSessions?.at(i-21)))
  return {state:'WAITING',reason:'等候同日官方歷史與最近 21 個交易日核對',date};
 return {state:'READY',date,snapshotHash,historyManifestHash:sha(historyText),sessions};
}

export function verifyBreadth(archive,scope,now=new Date()){
 if(!archive||scope?.state!=='READY')return false;
 const {date,snapshotHash,historyManifestHash,sessions}=scope;
 const {contentSha256,...body}=archive;
 if(archive.date!==date||archive.snapshotHash!==snapshotHash||archive.historyManifestHash!==historyManifestHash||
    !Number.isFinite(Date.parse(archive.generatedAt))||Date.parse(archive.generatedAt)>+now||
    contentSha256!==sha(JSON.stringify(body)))return false;
 const report=Trend.marketBreadth({analysisDate:date,dataAsOf:archive.generatedAt,
   bars:sessions.map(date=>({date})),instrument:{market:'BREADTH'}},archive);
 const wind=marketWind(archive,snapshotHash,date);
 return exchanges.every(m=>wind[m]&&report.markets?.[m]?.source?.every(r=>
   r.status===200&&breadthWindow(date,new Date(r.retrievedAt))));
}

export function planBreadth(scope,prior,now=new Date()){
 if(scope.state!=='READY')return scope;
 if(verifyBreadth(prior,scope,now))return {state:'EXISTS',date:scope.date,reason:'同日廣度和來源已核對'};
 if(prior?.date>scope.date)throw Error('禁止以較舊日期覆蓋廣度封存');
 if(!breadthWindow(scope.date,now))return {state:'WAITING',date:scope.date,reason:'缺少當日收盤後取得的兩市場官方資料，不沿用舊日廣度'};
 return {state:'BUILD',date:scope.date};
}

async function scopeNow(){
 return breadthScope({market:await json('data/market/latest.json'),index:await json('data/index/TAIEX.json'),
  calendar:await json('data/market/research-calendar.json'),historyText:await read('data/research/manifest.json')});
}
async function note(state,detail){
 console.log(state,detail);
 if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'state='+state+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,'廣度 '+state+'｜'+detail+'\n');
}
export async function update({verify=false}={}){
 const scope=await scopeNow();
 const latest=root+'latest.json',dated=root+scope.date+'.json';
 const prior=await json(latest).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
 const plan=planBreadth(scope,prior);
 if(verify){
  assert.ok(plan.state==='EXISTS','官方來源已變更或廣度不一致，停止發布');
  assert.equal(await read(latest),await read(dated));
  return;
 }
 if(plan.state==='WAITING')return note('WAITING',(scope.date??'日期待核對')+' '+plan.reason);
 if(plan.state==='EXISTS'){
  if(await read(dated).catch(()=>null)===await read(latest))return note('EXISTS',scope.date+' '+plan.reason);
  await writeFile(dated,await read(latest));
  return note('BUILT',scope.date+' 已修復同日封存');
 }
 const {breadth,volumeRevisions,suspensionNoticesUsed}=await collect(process.cwd(),fetch,new Date(),{breadthOnly:true});
 const body={...breadth,historyManifestHash:scope.historyManifestHash,generatedAt:new Date().toISOString(),
   volumeRevisions,suspensionNoticesUsed};
 const archive={...body,contentSha256:sha(JSON.stringify(body))};
 assert.ok(verifyBreadth(archive,scope),'官方漲跌家數、涵蓋率或來源時間未通過核對');
 const text=JSON.stringify(archive)+'\n';
 await mkdir(root,{recursive:true});
 await writeFile(dated,text);
 await writeFile(latest,text);
 await note('BUILT',scope.date+' '+exchanges.map(m=>m+' '+archive.markets[m].coverage.quote+' 檔').join('、'));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 await update({verify:process.argv.includes('--verify')});
