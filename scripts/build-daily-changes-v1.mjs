// Build a self-contained dated research ledger from already-authorized official
// source receipts. Never rewrite ranks or substitute a missing prior session.
import fs from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {latestRiskSession} from '../market-risk-snapshot-v934.mjs';
import {validateWebStrategyRank,webStrategyArchiveDigest} from '../web-strategy-rank-archive-v932.mjs';
import {loadVerifiedLiquidity,filterRankLiquidity,verifyQuantBoard,partitionQuantWatchlist,LIQUIDITY_V957} from '../strategy-liquidity-v957.mjs';
import {RISK_POLICY} from '../strategy-breakout-review-v958.mjs';
import {verifyCourseFilters,COURSE_SCHEMA,COURSE_DEFS} from '../course-filters-v960.mjs';
import {verifiedPriceRelease} from '../price-window.mjs';
import {openingCautionPrice} from '../stock-entry-hint-v964.mjs';
import {loadNextDayRank} from '../nextday-daytrade-rank-v932.mjs';
import {stockEntryLevels} from '../stock-entry-levels.mjs';
import {stockStage} from '../telegram-bot/stock-postclose.mjs';
import {DAILY_CHANGES_SCHEMA,DAILY_SNAPSHOT_SCHEMA,CHANGE_PATH,CHANGE_NAMES,CHIPS_LABELS,EVENT_LABELS,EVENT_URLS,
 hex,iso,identity,stockKey,digestText,sealChanges,verifySeal,validSnapshot,compareCandidates,validateDailyChanges} from '../daily-changes-v1.mjs';

const pos=x=>Number.isFinite(x)&&x>0;
const currentVersion='V9.34',gateScope=LIQUIDITY_V957.version+'|'+RISK_POLICY;
const rowsSorted=v=>v.sort((a,b)=>a.code.localeCompare(b.code)||a.market.localeCompare(b.market));
const pending=(id,reason='同日正式封存榜尚未完整核對。')=>({id,complete:false,rule:'UNVERIFIED',scope:'UNVERIFIED',sourceSha256:null,rows:[],reason});
const roc=x=>{
 const s=String(x??'').trim().replaceAll('/','').replaceAll('-','');
 if(!/^\d{7}$/.test(s))return null;
 const d=String(+s.slice(0,3)+1911)+'-'+s.slice(3,5)+'-'+s.slice(5,7);return iso(d)?d:null;
};
const taipeiDate=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const sanitize=(x,size=180)=>typeof x==='string'?x.replace(/[\r\n\t]+/g,' ').trim().slice(0,size):'';
async function verifiedMarket(m,date){
 if(m?.tradeDateIso!==date||m.tradeDate!==date.replaceAll('-','')||m.marketCoverageReady!==true||!Array.isArray(m.rows)||
  m.rows.length!==m.counts?.totalRows||!m.rows.every(q=>identity(q)&&q.quoteDate===m.tradeDate&&pos(q.close))||
  new Set(m.rows.map(stockKey)).size!==m.rows.length||new Set(m.rows.map(q=>q.code)).size!==m.rows.length||
  !m.rows.some(q=>q.market==='TWSE')||!m.rows.some(q=>q.market==='TPEX'))return false;
 const {generatedAt,note,exclusionStatus,contentSha256,...core}=m;
 return hex(contentSha256)&&await digestText(JSON.stringify(core))===contentSha256;
}
async function materialData(fetcher,quotes,date,now){
 const today=taipeiDate(now),rows=[],receipts=[];
 for(const [market,source] of [['TWSE',EVENT_URLS.materialTWSE],['TPEX',EVENT_URLS.materialTPEX]])try{
  const r=await fetcher(source,{redirect:'error',signal:AbortSignal.timeout(12000),headers:{Accept:'application/json','User-Agent':'Mozilla/5.0 Daily official disclosure viewer'}});
  if(!r.ok||r.url&&r.url!==source)throw Error('OFFICIAL_SOURCE');
  const raw=await r.text(),doc=JSON.parse(raw);
  if(!Array.isArray(doc)||!doc.length||doc.length>3000)throw Error('NO_DATE_COVERAGE');
  const reportDates=[...new Set(doc.map(z=>roc(market==='TWSE'?z['出表日期']:z.Date)))];
  if(reportDates.length!==1||!reportDates[0]||reportDates[0]<date||reportDates[0]>today)throw Error('SOURCE_DATE');
  const reportDate=reportDates[0],sourceSha256=await digestText(raw),clean=[];
  for(const item of doc){
   const code=String(market==='TWSE'?item['公司代號']:item.SecuritiesCompanyCode??'').trim();
   const publication=roc(item['發言日期']),title=sanitize(market==='TWSE'?item['主旨 ']:item['主旨']);
   if(!publication||publication>reportDate||!title||!/^\d{4,6}$/.test(code))throw Error('SOURCE_SCHEMA');
   const q=quotes.get(code);
   if(!q||q.market!==market||publication<date)continue;
   clean.push({code,name:q.name,market,date:publication,text:title,source,sourceSha256});
  }
  const unique=new Map(clean.map(r=>[r.code+'|'+r.date+'|'+r.text,r]));
  rows.push(...unique.values());receipts.push({market,asOf:reportDate,sourceSha256,source,count:doc.length});
 }catch{/* No dated evidence: never imply the board has no announcements. */}
 rows.sort((a,b)=>b.date.localeCompare(a.date)||a.code.localeCompare(b.code));
 return {rows:rows.slice(0,300),receipts,asOf:receipts.length?receipts.map(x=>x.asOf).sort().at(-1):null};
}
async function chipsTurns(readText,market,dates,quotes){
 const universe=market.rows.length,empty=reason=>({status:'PENDING',coverage:0,universe,rows:[],sourceSha256:null,reason});
 try{
  const m=JSON.parse(await readText('data/chips/manifest.json')),f=m.files?.stocks,id=m.releaseId;
  const expected=dates.slice(-20),date=dates.at(-1),prev=dates.at(-2);
  if(m.schema!=='V930_CHIPS_MANIFEST_V1'||!m.verified||!m.productionReady||!m.releaseApproved||m.tradeDate!==date||
   m.sourceSnapshotHash!==market.contentSha256||m.universe!==universe||! /^(?:[a-f0-9]{20})$/.test(id)||f?.path!=='releases/'+id+'/stocks-latest.json'||
   !hex(f.sha256)||JSON.stringify(m.historyDates)!==JSON.stringify(expected)||!Array.isArray(m.officialEvidence))return empty('同日官方法人資料尚未完整核對。');
  for(const d of [prev,date])for(const exchange of ['TWSE','TPEX']){
   const source=m.officialEvidence.filter(x=>x.market===exchange&&x.date===d);
   if(source.length!==1||!hex(source[0].sha256))return empty('最近兩個交易日的兩市場法人來源未核對。');
   const u=new URL(source[0].url);
   if(u.protocol!=='https:'||(exchange==='TWSE'?(u.host!=='www.twse.com.tw'||!u.pathname.endsWith('/T86')||u.searchParams.get('date')!==d.replaceAll('-','')):
     u.host!=='www.tpex.org.tw'||!u.pathname.endsWith('/dailyTrade')||u.searchParams.get('date')!==d.replaceAll('-','/'))||
     !Number.isFinite(Date.parse(source[0].retrievedAt)))return empty('法人來源網址或交易日尚未核對。');
  }
  const raw=await readText('data/chips/'+f.path);if(await digestText(raw)!==f.sha256)return empty('法人封存雜湊未通過。');
  const p=JSON.parse(raw);
  if(p.schema!=='V930_CHIPS_STOCKS_V1'||p.productionReady!==true||p.scope!=='FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT'||
   p.tradeDate!==date||p.releaseId!==id||p.sourceSnapshotHash!==market.contentSha256||JSON.stringify(p.dates)!==JSON.stringify(expected)||
   Object.keys(p.stocks||{}).length!==m.complete20DayCohort||p.completeCohortCount!==m.complete20DayCohort)return empty('法人封存母體或日期未對齊。');
  const rows=[];let coverage=0;
  const share=x=>Number.isFinite(x)&&Number.isSafeInteger(Math.round(x*1000))&&Math.abs(x*1000-Math.round(x*1000))<.0001?Math.round(x*1000):null;
  for(const [code,s] of Object.entries(p.stocks)){
   const q=quotes.get(code),a=s?.s;
   if(!q||s.n!==q.name||s.market!==q.market||!Array.isArray(a)||a.length!==20||
    a.some((r,i)=>!Array.isArray(r)||r[0]!==expected[i]||r.slice(1,5).length!==4||r.slice(1,5).some(v=>share(v)===null)||
     share(r[1])+share(r[2])+share(r[3])!==share(r[4])))continue;
   const before=a.at(-2),today=a.at(-1),turns=[];coverage++;
   for(const [i,key] of Object.keys(CHIPS_LABELS).entries()){
    const previousShares=share(before[i+1]),currentShares=share(today[i+1]);
    if(previousShares&&currentShares&&Math.sign(previousShares)!==Math.sign(currentShares))
     turns.push({key,direction:currentShares>0?'BUY_REVERSAL':'SELL_REVERSAL',previousShares,currentShares});
   }
   if(turns.length)rows.push({code,name:q.name,market:q.market,turns});
  }
  if(!coverage)return empty('沒有核對到兩日同口徑的個股法人資料。');
  return {status:'VERIFIED',coverage,universe,rows:rowsSorted(rows),sourceSha256:f.sha256,reason:'相鄰兩個交易日的官方法人買賣超異號；零或資料缺漏不判轉向。'};
 }catch{return empty('官方法人同日封存尚未核對。');}
}
function exRightsEvents(release,quotes,date){
 const empty={key:'EX_RIGHTS',label:EVENT_LABELS.EX_RIGHTS,status:'PENDING',asOf:null,rows:[],reason:'官方除權息日期尚未核對，不代表沒有事件。'};
 if(!release)return empty;
 const out=[];
 for(const market of ['TWSE','TPEX']){
  const matching=release.sources?.[market]?.filter(x=>x.start<=date&&date<=x.end);
  if(matching?.length!==1)return empty;
  const source=matching[0];
  for(const [day,code] of source.rows){
   if(day!==date)continue;
   const q=quotes.get(code);if(q?.market===market)out.push({code,name:q.name,market,date:day,text:'官方記錄本日除權息，價格基準改變；不可直接比對前後價位。',source:source.url,sourceSha256:source.sha256});
  }
 }
 return {...empty,status:'VERIFIED',asOf:date,rows:rowsSorted(out),reason:'已核對本交易日上市、上櫃官方除權息結果 '+out.length+' 檔；未代表未來無除權息。'};
}
export async function buildDailyChanges({root,now=new Date(),fetcher=globalThis.fetch,readText=path=>fs.readFile(resolve(root,path),'utf8'),write=true}={}){
 const json=async path=>JSON.parse(await readText(path));
 const [market,calendar,index,historyText]=await Promise.all([json('data/market/latest.json'),json('data/market/research-calendar.json'),json('data/index/TAIEX.json'),readText('data/research/manifest.json')]);
 const date=latestRiskSession(index.tradingCalendar,now);
 if(!date||index.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.completed!==true||index.closeDate!==date||index.tradingCalendar?.verified!==true||
  index.priceAdjustment?.verified!==true||index.priceAdjustment.basis!=='OFFICIAL_INDEX_LEVEL'||index.dailySeries?.at(-1)?.date!==date||index.dailySeries.at(-1).close!==index.close||calendar.schema!=='TW_RESEARCH_SESSIONS_V1'||
  calendar.verified!==true||calendar.source!=='https://www.twse.com.tw/exchangeReport/FMTQIK'||calendar.sourceSnapshotDate!==date||
  calendar.sourceSnapshotHash!==market.contentSha256||calendar.dates?.at(-1)!==date||!await verifiedMarket(market,date))throw Error('DAILY_CHANGES_MARKET_PENDING');
 const previousDate=calendar.dates.at(-2),history=JSON.parse(historyText),historyManifestHash=await digestText(historyText);
 if(!iso(previousDate)||previousDate>=date||history.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||history.verified!==true||
  history.date!==date||history.snapshotContentSha256!==market.contentSha256||history.universe!==market.rows.length)throw Error('DAILY_CHANGES_RESEARCH_PENDING');
 const quotes=new Map(market.rows.map(q=>[q.code,q])),universeKeys=market.rows.map(stockKey).sort();
 const gate=await loadVerifiedLiquidity({date,readText,market});
 let release=null;try{release=await verifiedPriceRelease(readText,{date,snapshotHash:market.contentSha256,historyManifestHash});}catch{}
 const waveCache=new Map();
 async function originalWave(q,h){
  if(waveCache.has(q.code))return waveCache.get(q.code);
  const work=(async()=>{try{
   if(h?.ready!==true||h.path!==date+'/'+q.code+'.json'||!hex(h.sha256))return [];
   const bytes=await readText('data/research/'+h.path);if(await digestText(bytes)!==h.sha256)return [];
   const raw=JSON.parse(bytes),last=raw.canonicalBars?.at(-1);
   if(raw.stock!==q.code||raw.market!==q.market||raw.name!==q.name||raw.closeDate!==date||raw.close!==q.close||
    raw.completed!==true||raw.isComplete!==true||raw.volumeUnit!=='shares'||last?.date!==date||
    !['open','high','low','close','volume'].every(k=>last[k]===q[k]))return [];
   return stockEntryLevels(stockStage(raw,date));
  }catch{return [];}})();waveCache.set(q.code,work);return work;
 }
 async function planFor(q,r={},kind=0){
  if(kind===14)return null;
  const item=release?.records?.[q.code],g=item?.entryGuard,h=history.stocks?.[q.code];
  if(gate?.records?.[q.code]?.swing?.pass!==true||item?.state!=='ALIGNED'||item.sameVolume!==true||item.market!==q.market||
   item.sha256!==h?.sha256||h.market!==q.market||!g||g.close!==q.close||g.high!==q.high||!pos(g.priorHigh)||
   g.breakout!==(q.close>g.priorHigh)||typeof g.watch!=='boolean'||!Array.isArray(g.reasons)||g.watch!==(g.reasons.length>0))return null;
  const blocked=g.redFlag||g.failedDefense;
  let stopPrice=!blocked&&pos(r.stopLoss)&&r.stopLoss<q.close?r.stopLoss:null,triggerPrice=null,originalNote=null,hardRisk=blocked;
  if(!blocked&&kind!==2&&stopPrice===null){
   const levels=await originalWave(q,h),ordered=g.breakout?[levels.find(x=>x.id==='RETEST'),levels.find(x=>x.id==='BREAKOUT')]:[levels.find(x=>x.id==='BREAKOUT'),levels.find(x=>x.id==='RETEST')];
   const w=ordered.find(x=>x&&!['CANCELLED','WAIT_DATA'].includes(x.actionState)&&pos(x.triggerPrice)&&pos(x.stopPrice)&&x.stopPrice<x.triggerPrice);
   if(w){triggerPrice=w.triggerPrice;hardRisk=w.actionState==='NO_ENTRY';stopPrice=hardRisk?null:w.stopPrice;originalNote=hardRisk?'舊計畫風險未過，不提供進場或停損執行價。':'原個股波段'+w.label+'計畫：'+sanitize(w.statusText,90);}
  }
  const plan={actionState:hardRisk?'NO_CHASE':'WAIT',watchPrice:g.priorHigh,watchMode:g.breakout?'RETEST':'BREAKOUT',
   openingCautionPrice:openingCautionPrice(q.close),triggerPrice,stopPrice,originalNote,
   reason:'現在先不買｜'+(g.redFlag?'官方交易限制未解除。':g.failedDefense?'前次突破曾失守，重新確認。':g.hot?'短線漲太快，等拉回。':
    g.watch?sanitize(g.reasons[0],60)+'，等收盤確認。':'仍須依原策略、量價及風險條件確認。')};
  return plan;
 }
 async function projectRows(rows,id){
  if(!Array.isArray(rows))throw Error('RANK_ROWS');
  const seen=new Set(),out=[];
  for(const r of rows){
   const q=quotes.get(r?.code);if(!q||seen.has(r.code)||q.name!==r.name||r.market&&r.market!==q.market||
    !pos(r.close)||Math.abs(q.close-r.close)>.0051)throw Error('RANK_QUOTE');
   seen.add(r.code);out.push({code:q.code,name:q.name,market:q.market,plan:await planFor(q,r,id)});
  }
  return rowsSorted(out);
 }
 const result=[];
 let rankManifest;try{rankManifest=await json('data/web-strategy-ranks/'+date+'/manifest.json');}catch{}
 for(let id=1;id<=14;id++){
  try{
   if(!gate)throw Error('同日流動性資料尚未核驗。');
   if(id===2){
    const r=await loadNextDayRank(date,readText),f=filterRankLiquidity(r,gate,{daytrade:true,strategy:id});
    result.push({id,complete:f.complete,rule:'nextday-daytrade-v1',scope:'NATIVE_FULL_SCAN|'+gateScope,sourceSha256:r.sourceDigest,
     rows:await projectRows(f.rows,id),reason:f.complete?'完整官方當沖封存及原門檻。':'當沖榜單部分資料仍待核驗。'});continue;
   }
   if(id<=6){
    const identity={strategy:id,date,universe:market.rows.length,snapshotHash:market.contentSha256,historyManifestHash,version:currentVersion};
    const receipt=webStrategyArchiveDigest(rankManifest,identity);if(!receipt)throw Error('同日正式榜單收據尚未核對。');
    const raw=await readText('data/web-strategy-ranks/'+date+'/strategy-'+id+'.json');
    if(await digestText(raw)!==receipt)throw Error('正式封存雜湊不符。');
    const rank=JSON.parse(raw);if(!validateWebStrategyRank(rank,identity))throw Error('正式封存榜單內容尚未核驗。');
    const f=filterRankLiquidity(rank,gate,{strategy:id});if(!f)throw Error('流動性與風控尚未核對。');
    result.push({id,complete:f.complete,rule:rank.ruleVersion||'WEB-'+currentVersion,scope:'FORMAL_WEB_ARCHIVE|'+gateScope,
     sourceSha256:receipt,rows:await projectRows(f.rows,id),reason:f.complete?'完整正式封存榜及原門檻。':'原封存或風控資料不完整；以下只列部分已核對名單。'});
    continue;
   }
   if(id<=9){result.push(pending(id,'此策略尚無獨立、完整、具有日期的正式榜單封存。'));continue;}
   if(id===10){
    const raw=await readText('data/n-hook/latest.json'),board=JSON.parse(raw);
    if(!await verifyQuantBoard({board,schema:'N_HOOK_MA10_V1',index,calendar,market,now})||
      !Array.isArray(board.candidates)||!Number.isSafeInteger(board.evaluated)||board.universe!==market.rows.length||board.evaluated>board.universe||
      board.complete!==(board.evaluated===board.universe))throw Error('N字勾榜單待核對。');
    const r={date,complete:board.complete,unavailable:board.universe-board.evaluated,formal:board.candidates.length,rows:board.candidates,observations:[]};
    const f=filterRankLiquidity(r,gate,{strategy:id});if(!f)throw Error('N字勾風控待核對。');
    result.push({id,complete:f.complete,rule:'N_HOOK_MA10_V1',scope:'PUBLISHED_ALL_CANDIDATES|'+gateScope,sourceSha256:await digestText(raw),
     rows:await projectRows(f.rows,id),reason:f.complete?'完整策略名單及流動性門檻。':'原榜部分市場尚未核驗，不能比較進出榜。'});continue;
   }
   if(id===11||id===12){
    const dir=id===11?'bollinger-squeeze':'high-flag',schema=id===11?'BOLLINGER_SQUEEZE_V1':'HIGH_FLAG_RELAY_V1';
    const raw=await readText('data/'+dir+'/latest.json'),board=JSON.parse(raw);
    if(!await verifyQuantBoard({board,schema,index,calendar,market,now}))throw Error('同日策略名單尚未核對。');
    const v=partitionQuantWatchlist(board,market,gate);
    if(!v)throw Error('同日風控名單尚未核對。');
    const complete=board.complete===true&&board.evaluated===board.universe&&board.totalQualified===board.candidates.length&&v.pending.length===0;
    result.push({id,complete,rule:schema,scope:'FULL_CLEAR_WATCHLIST|'+gateScope,sourceSha256:await digestText(raw),rows:await projectRows(v.clear,id),
     reason:complete?'完整市場原榜通過同日風險檢查，屬盤後觀察。':'原榜部分市場或原榜僅顯示前20名／風控未核對；不能比較進出榜。'});continue;
   }
   const raw=await readText('data/course-filters/latest.json'),board=JSON.parse(raw);
   const v=await verifyCourseFilters({board,index,calendar,market,liquidity:gate,now});
   if(!v)throw Error('同日教材策略資料尚未核對。');
   const def=COURSE_DEFS[id-13],criteria=id===13?'OBSERVE':'RISK',rows=v.rows.filter(r=>r.id===def.id&&r.state===criteria);
   result.push({id,complete:v.dataPending===0,rule:COURSE_SCHEMA+'|'+def.id,scope:'COURSE_STATE_'+criteria+'|'+gateScope,sourceSha256:await digestText(raw),
    rows:await projectRows(rows,id),reason:v.dataPending===0?'原掃描完整；多方觀察或空方風險，非下單指令。':'原掃描有 '+v.dataPending+' 檔待核對，不能比較進出榜。'});
  }catch(e){result.push(pending(id,sanitize(e.message,120)||'同日資料尚未核對。'));}
 }
 const snapshot=await sealChanges({schema:DAILY_SNAPSHOT_SCHEMA,date,snapshotHash:market.contentSha256,historyManifestHash,
  liquiditySha256:gate?await digestText(JSON.stringify(gate)):null,priceSha256:release?await digestText(JSON.stringify(release)):null,universeKeys,strategies:result});
 if(!validSnapshot(snapshot))throw Error('DAILY_CHANGES_BASELINE_INVALID');
 let previous=null,priorMarket=null;
 try{
  priorMarket=await json('data/market/archive/'+previousDate+'.json');if(!await verifiedMarket(priorMarket,previousDate))priorMarket=null;
 }catch{}
 try{
  const p=await json('data/daily-changes/snapshots/'+previousDate+'.json');
  if(priorMarket&&p.date===previousDate&&p.snapshotHash===priorMarket.contentSha256&&validSnapshot(p)&&await verifySeal(p))previous=p;
 }catch{}
 const strategies=snapshot.strategies.map((s,i)=>compareCandidates(s,previous?.strategies?.[i],universeKeys,previous?.universeKeys||[]));
 const institutional=await chipsTurns(readText,market,calendar.dates,quotes);
 const material=await materialData(fetcher,quotes,date,now);
 const materialGroup={key:'MATERIAL',label:EVENT_LABELS.MATERIAL,status:material.receipts.length?'PARTIAL':'PENDING',
  asOf:material.asOf,rows:material.rows,reason:material.receipts.length?'官方最新每日重大訊息，核對 '+material.receipts.length+'/2 市場；僅列明示發言日期，非完整期間公告。':'官方最新每日重大訊息尚未核對，不代表沒有公告。'};
 const earningsRows=material.rows.filter(r=>/財務報告|財報|財務業務說明會|法人說明會|法說會/.test(r.text));
 const earnings={key:'EARNINGS',label:EVENT_LABELS.EARNINGS,status:earningsRows.length?'PARTIAL':'PENDING',asOf:material.asOf,
  rows:earningsRows,reason:earningsRows.length?'僅列官方明示財報或法說的公告，日期為發言日，不推測未公告的財報／法說日期。':'完整財報／法說行程尚未核對，不推估事件日期。'};
 const doc=await sealChanges({schema:DAILY_CHANGES_SCHEMA,date,previousDate,snapshotHash:market.contentSha256,
  previousSnapshotHash:priorMarket?.contentSha256??null,currentBaselineSha256:snapshot.contentSha256,previousBaselineSha256:previous?.contentSha256??null,
  strategies,institutional,events:{categories:[exRightsEvents(release,quotes,date),materialGroup,earnings]}});
 if(!await validateDailyChanges(doc,{date,previousDate,snapshotHash:market.contentSha256}))throw Error('DAILY_CHANGES_ARTIFACT_INVALID');
 if(write){
  const p=resolve(root,'data/daily-changes/snapshots/'+date+'.json'),q=resolve(root,CHANGE_PATH);
  await fs.mkdir(dirname(p),{recursive:true});await fs.writeFile(p,JSON.stringify(snapshot)+'\n');
  await fs.writeFile(q,JSON.stringify(doc)+'\n');
 }
 return {snapshot,doc};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=resolve(process.argv[2]||'.');
 let doc;try{({doc}=await buildDailyChanges({root}));}catch(e){if(['DAILY_CHANGES_MARKET_PENDING','DAILY_CHANGES_RESEARCH_PENDING'].includes(e.message)){console.log(e.message);process.exit(3);}throw e;}
 console.log('DAILY_CHANGES',doc.date,doc.strategies.map(s=>s.id+':'+s.status).join(' '),'institutional '+doc.institutional.coverage+'/' +doc.institutional.universe+' turns '+doc.institutional.rows.length,'events '+doc.events.categories.map(c=>c.key+':'+c.status+'/'+c.rows.length).join(','));
}
