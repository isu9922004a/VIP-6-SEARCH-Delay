import {createHash} from 'node:crypto';
import {readFile, mkdir, writeFile, rename, unlink} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import history from '../research-official-history-v1.js';
import {taipeiLatestScreenDay} from '../ai-screen-v942-model.mjs';
import {assignRanks, assignTrustMembership, deriveHistory, institutionalMetrics} from '../custom-screener-strategies.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const isNtd=x=>Number.isSafeInteger(x)&&x>=0;
const read=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'));
const optional=p=>read(p).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const lots=x=>x?.volumeUnit==='shares'&&isNtd(x.volume)?x.volume/1000:null;
function verifySnapshot(raw,date){
 const {generatedAt,contentSha256,note,exclusionStatus,...core}=raw;
 if(raw.tradeDateIso!==date||String(raw.tradeDate)!==date.replaceAll('-','')||raw.marketCoverageReady!==true||
    raw.rows?.length!==raw.counts?.totalRows||!raw.rows?.length||!isHash(contentSha256)||
    digest(JSON.stringify(core))!==contentSha256)throw Error('雙市場封存日期或指紋未核驗');
 const map=new Map(), counts={TWSE:0,TPEX:0};
 for(const r of raw.rows){
  if(!/^\d{4}$/.test(r.code)||!Object.hasOwn(counts,r.market)||String(r.quoteDate)!==String(raw.tradeDate)||map.has(r.code))
   throw Error('市場封存股票識別不符');
  counts[r.market]++;map.set(r.code,r);
 }
 if(!counts.TWSE||!counts.TPEX||counts.TWSE!==raw.counts.twseRows||counts.TPEX!==raw.counts.tpexRows)
   throw Error('市場封存檔數不符');
 return map;
}
// Only reconcile the known TPEx snapshot scope mismatch using the dated
// daily-quote archive. Never compare volume from incompatible market scopes.
export function verifiedTpexVolumeSource(archive,{date,contentSha256}){
 if(archive?.schema!=='LIFELINE_OFFICIAL_TURNOVER_V97'||archive.verified!==true||
    archive.date!==date||!isHash(contentSha256)||archive.snapshotContentSha256!==contentSha256||
    !archive.records||!Array.isArray(archive.sources))return null;
 const url='https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+date.replaceAll('-','/')+'&type=EW&response=json';
 const receipts=archive.sources.filter(s=>s?.market==='TPEX');
 if(receipts.length!==1||receipts[0].date!==date||receipts[0].url!==url||
    !isHash(receipts[0].sha256)||!Number.isSafeInteger(receipts[0].count)||receipts[0].count<1)return null;
 return archive.records;
}
export function verifyScreenerVolume(report,quote,date,officialTpex){
 const last=report?.dailySeries?.at(-1);
 if(!last||report.volumeUnit!=='shares'||quote.volumeUnit!=='shares'||
    last.date!==date||last.close!==quote.close||last.high!==quote.high||!isNtd(last.volume))return null;
 if(last.volume===quote.volume)return last.volume;
 if(quote.market!=='TPEX'||quote.volumeSource!=='TPEX_OFFICIAL_DAILY_QUOTES'||
    quote.volumeScope!=='OFFICIAL_REPORTED_SCOPE_UNVERIFIED')return null;
 const row=officialTpex?.[quote.code];
 if(!row||row.verified!==true||row.code!==quote.code||row.market!==quote.market||row.date!==date||
    row.volume!==last.volume||!['open','high','low','close'].every(key=>Number.isFinite(last[key])&&last[key]>0&&
    row[key]===last[key]&&quote[key]===last[key]))return null;
 return row.volume;
}
function capitalize(macd,market,date){
 const values=new Map();
 if(macd?.schema!=='ENHANCED_MACD_SCAN_V2'||macd.date!==date||macd.snapshotHash!==market.contentSha256||macd.capitalUnit!=='NTD')return values;
 const receipts=new Set((macd.sources??[]).filter(s=>s.date===date&&s.dataset==='companies'&&s.status===200&&isHash(s.sha256)&&
   ((s.market==='TWSE'&&s.source==='https://openapi.twse.com.tw/v1/opendata/t187ap03_L')||
    (s.market==='TPEX'&&s.source==='https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'))).map(s=>s.market));
 for(const r of [...(macd.result?.qualified??[]),...(macd.result?.comparison??[])]){
  const source=market.rows.find(x=>x.code===r.code);
  if(source&&r.date===date&&r.product==='COMMON'&&r.market===source.market&&receipts.has(r.market)&&isNtd(r.capital)&&r.capital>0)values.set(r.code,r.capital);
 }
 return values;
}
export async function compileCustomScreener(now=new Date()){
 const market=await read('data/market/latest.json'),date=market.tradeDateIso;
 if(date!==taipeiLatestScreenDay(market.marketCalendar,now))throw Error('最新完成交易日的行情尚未核驗');
 const today=verifySnapshot(market,date);
 const manifestBytes=await readFile(resolve(root,'data/research/manifest.json'));
 const manifest=history.inspectManifest(JSON.parse(manifestBytes),date);
 if(manifest.snapshotContentSha256!==market.contentSha256||manifest.universe!==today.size)
  throw Error('日K母體與同日市場收據不一致');
 const sessions=manifest.researchSessions;
 const [chips,capitalEvidence,officialLiquidity]=await Promise.all([optional('data/chips/stocks-latest.json'),
   optional('data/enhanced-macd/latest.json'),optional('lifeline-liquidity-v97.json')]);
 const officialTpex=verifiedTpexVolumeSource(officialLiquidity,{date,contentSha256:market.contentSha256});
 const chipReady=chips?.schema==='V930_CHIPS_STOCKS_V1'&&chips.productionReady===true&&chips.tradeDate===date&&
   chips.sourceSnapshotHash===market.contentSha256&&chips.scope==='FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT'&&
   Array.isArray(chips.dates)&&chips.dates.length===20&&chips.dates.every((d,i)=>d===sessions.at(i-20));
 const capital=capitalize(capitalEvidence,market,date);
 const rows=[],coverage={history:0,institutional1d:0,institutional5d:0,capital:capital.size};
 for(const [code,q] of today){
  const item=manifest.stocks[code];
  let bars=[],volumeLots=lots(q);
  try{
   if(item?.path!==date+'/'+code+'.json'||item.market!==q.market||!isHash(item.sha256))throw Error('日K清單不符');
   const bytes=await readFile(resolve(root,'data/research',item.path));
   if(digest(bytes)!==item.sha256)throw Error('日K檔案指紋不符');
   const report=history.inspectReport(JSON.parse(bytes),manifest,code);
   const volume=verifyScreenerVolume(report,q,date,officialTpex);
   if(volume===null)throw Error('日K與最新封存不符');
   volumeLots=volume/1000;
   bars=report.dailySeries;coverage.history++;
  }catch{ /* No invented OHLCV or historical values. */ }
  const tech=deriveHistory(bars,sessions);
  const c=chipReady?chips.stocks?.[code]:null;
  const chipRows=c?.market===q.market&&Array.isArray(c.s)&&c.s.length===20&&c.s.every((r,i)=>r?.[0]===chips.dates[i])?c.s:[];
  const byDate=new Map(bars.map(b=>[b.date,b]));
  const pct=institutionalMetrics(chipRows,sessions.slice(-20).map(d=>({
    date:d,volumeLots:d===date?volumeLots:isNtd(byDate.get(d)?.volume)?byDate.get(d).volume/1000:null})));
  if(pct.institutionalProxy1d!==null)coverage.institutional1d++;
  if(pct.institutionalProxy5d!==null)coverage.institutional5d++;
  rows.push({...tech,code,name:q.name,market:q.market,close:Number.isFinite(q.close)&&q.close>0?q.close:null,
    volumeLots,turnover:q.tradeValueSource==='OFFICIAL_REPORTED'&&isNtd(q.officialTradeValue)?q.officialTradeValue:null,
    ...pct,shareCapitalNtd:capital.get(code)??null});
 }
 const ranks={volume:assignRanks(rows,'volumeLots','volumeRank'),turnover:assignRanks(rows,'turnover','turnoverRank'),
   trust:assignRanks(rows,'trustBuyLots','trustBuyRank',{positiveOnly:true})};
 assignTrustMembership(rows);
 return {schema:'CUSTOM_SCREENER_V1',date,snapshotHash:market.contentSha256,historyManifestHash:digest(manifestBytes),
   calendar:market.marketCalendar,universe:today.size,coverage,ranks,chipDate:chips?.tradeDate??null,rows};
}
const dest=process.argv[2];
if(dest&&resolve(process.argv[1]??'')===fileURLToPath(import.meta.url)){
 try{
  const now=process.argv[3]?new Date(process.argv[3]):new Date();
  const data=await compileCustomScreener(now),parent=dirname(dest),temp=dest+'.'+process.pid;
  await mkdir(parent,{recursive:true});await writeFile(temp,JSON.stringify(data)+'\n');await rename(temp,dest);
  console.log('CUSTOM_SCREENER_VERIFIED',data.date,data.universe,data.coverage,data.ranks);
 }catch(e){
  // Only the staged output is affected. Never publish an old file as current.
  await unlink(dest).catch(e=>{if(e.code!=='ENOENT')throw e;});
  console.warn('CUSTOM_SCREENER_PENDING',e.message);
  if(!process.env.CUSTOM_SCREENER_ALLOW_PENDING)process.exitCode=1;
 }
}
