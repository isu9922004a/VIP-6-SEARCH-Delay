import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile, rename} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {AI_SCHEMA, MIN_AVG_AMOUNT, taipeiLatestScreenDay, unpackScreenInput, verifiedAiSessionCalendar} from '../ai-screen-v942-model.mjs';
import {overlayTpexAmount} from './ai-screen-tpex-v942.mjs';
import {buildRiskSnapshot} from '../market-risk-snapshot-v934.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const hash=text=>createHash('sha256').update(text).digest('hex');
const validHash=s=>/^[a-f0-9]{64}$/.test(s||'');
const dayValue = d=>d.replaceAll('-','');
const sum = list=>list.reduce((a,n)=>a+n,0);
const mean=list=>sum(list)/list.length;
const round=x=>Number(x.toFixed(6))||0;
const finite=Number.isFinite;
const pos=n=>finite(n)&&n>0;
const amt=x=>x?.tradeValueSource==='OFFICIAL_REPORTED'&&Number.isSafeInteger(x.officialTradeValue)&&x.officialTradeValue>0;
const bar=x=>x && [x.open,x.high,x.low,x.close,x.volume].every(pos)&&x.volumeUnit==='shares'&&
  x.low<=Math.min(x.open,x.close)&&Math.max(x.open,x.close)<=x.high;
async function read(path){return JSON.parse(await readFile(resolve(root,path),'utf8'));}
async function maybe(path){try{return await read(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function verifiedMarket(raw,date){
  if(raw?.tradeDateIso!==date||String(raw.tradeDate)!==dayValue(date)||raw.marketCoverageReady!==true||
     !Array.isArray(raw.rows)||!raw.rows.length||raw.rows.length!==raw.counts?.totalRows||
     !validHash(raw.contentSha256))throw Error('交易日 '+date+' 的雙市場封存未核驗');
  const {generatedAt,contentSha256,note,exclusionStatus,...core}=raw;
  if(hash(JSON.stringify(core))!==contentSha256)throw Error('交易日 '+date+' 的封存雜湊不符');
  const map=new Map();let twse=0,tpex=0;
  for(const x of raw.rows){
    if(!/^\d{4}$/.test(x.code)||!['TWSE','TPEX'].includes(x.market)||String(x.quoteDate)!==dayValue(date)||map.has(x.code))
      throw Error('交易日 '+date+' 的市場或股票識別不符');
    if(x.market==='TWSE')twse++; else tpex++;
    map.set(x.code,x);
  }
  if(!twse||!tpex||twse!==raw.counts.twseRows||tpex!==raw.counts.tpexRows)
    throw Error('交易日 '+date+' 的雙市場正式檔數不符');
  return map;
}

function chipFacts(chips,{code,market,gross,sessions}){
  const s=chips?.stocks?.[code], rows=s?.s?.slice(-5),streak=s?.st?.[3];
  if(s?.market!==market||rows?.length!==5||!rows.every((r,i)=>r[0]===sessions[i]&&numericChip(r[4])&&numericChip(r[5]))||
     !Number.isInteger(streak)||Math.abs(streak)>20) return null;
  const lots=sum(rows.map(r=>r[4])), estimated=sum(rows.map(r=>r[5]));
  if(!finite(s.tot5)||!finite(s.tot5Yi)||Math.abs(lots-s.tot5)>.006||Math.abs(estimated-s.tot5Yi)>.00002)return null;
  return {chipPct:estimated*1e8/gross*100,lots,streak};
}
const numericChip = n=>finite(n)&&Math.abs(n)<1e9;
async function sharedMasks(date,snapshotHash){
  const dir='data/web-strategy-ranks/'+date+'/';
  const manifest=await maybe(dir+'manifest.json'),masks=new Map();
  if(manifest?.schema!=='WEB_STRATEGY_RANK_MANIFEST_V1'||manifest.date!==date||
     manifest.snapshotHash!==snapshotHash||!validHash(manifest.historyManifestHash))return masks;
  for(let i=1;i<=6;i++){
    try{
      const bytes=await readFile(resolve(root,dir+'strategy-'+i+'.json'),'utf8');
      if(!validHash(manifest.ranks?.[i])||hash(bytes)!==manifest.ranks[i])continue;
      const r=JSON.parse(bytes);
      if(r.schema!=='WEB_STRATEGY_RANK_ARCHIVE_V1'||r.date!==date||r.strategyId!==i||
         r.snapshotHash!==snapshotHash||r.historyManifestHash!==manifest.historyManifestHash||
         !['complete','partial'].includes(r.verificationStatus)||!Array.isArray(r.rows))continue;
      for(const x of r.rows)if(x.date===date&&/^\d{4}$/.test(x.code))masks.set(x.code,(masks.get(x.code)||0)|(1<<(i-1)));
    }catch(e){if(e.code!=='ENOENT')throw e;}
  }
  return masks;
}
// Verify all six byte receipts before binding a generated screen to their
// aggregate. Published partial rank rows remain eligible as labels only.
export async function verifyAiRankSource({date,snapshotHash,universe,manifestBytes,historyBytes,readRank}){
 const fail=()=>{throw Error('同日策略榜單與正式來源尚未核驗');};
 const manifest=JSON.parse(manifestBytes),history=JSON.parse(historyBytes);
 if(history?.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||history.verified!==true||history.date!==date||
    history.snapshotContentSha256!==snapshotHash||history.universe!==universe||
    manifest?.schema!=='WEB_STRATEGY_RANK_MANIFEST_V1'||manifest.date!==date||
    manifest.snapshotHash!==snapshotHash||manifest.historyManifestHash!==hash(historyBytes))fail();
 const masks=new Map();
 for(let i=1;i<=6;i++){
  const bytes=await readRank(i);
  if(!validHash(manifest.ranks?.[i])||hash(bytes)!==manifest.ranks[i])fail();
  const rank=JSON.parse(bytes);
  if(rank?.schema!=='WEB_STRATEGY_RANK_ARCHIVE_V1'||rank.date!==date||rank.strategyId!==i||
     rank.snapshotHash!==snapshotHash||rank.historyManifestHash!==manifest.historyManifestHash||
     !['complete','partial'].includes(rank.verificationStatus)||!Array.isArray(rank.rows))fail();
  for(const row of rank.rows){
   if(row.date!==date||!/^\d{4}$/.test(row.code))continue;
   masks.set(row.code,(masks.get(row.code)||0)|(1<<(i-1)));
  }
 }
 return {masks,rankManifestSha256:hash(manifestBytes),historyManifestSha256:manifest.historyManifestHash};
}
export function evaluateMarketSignal(risk){
  if(!risk?.breadth||risk.breadth.unmatched>risk.breadth.denominator*.1)return 'unknown';
  if(risk.risk.signal==='YELLOW')return 'yellow';
  const {up,down,denominator}=risk.breadth,spread=(up-down)/denominator;
  if(risk.ma20DeviationPct>0&&spread>=.10)return 'green';
  if(risk.ma20DeviationPct<0&&spread<=-.10)return 'red';
  return 'yellow';
}
export async function compileScreen({now=new Date(), asOf,rankSource}={}){
  const market=await read('data/market/latest.json'), date=market.tradeDateIso;
  const index=await read('data/index/TAIEX.json');
  const verifiedSessions=verifiedAiSessionCalendar(index.tradingCalendar);
  if(!verifiedSessions)throw Error('官方交易日曆未核驗');
  const calendar={...market.marketCalendar,verifiedSessions};
  const expected=taipeiLatestScreenDay(calendar,now);
  if(!expected||date!==(asOf??expected)||date>expected)throw Error('最新完成交易日的雙市場資料尚未封存');
  const risk=buildRiskSnapshot({index,market,verifiedMarketHash:market.contentSha256,now});
  if(!risk)throw Error('同日加權指數尚未核驗');
  const today=verifiedMarket(market,date);
  const trading=index.tradingCalendar.dates;
  const sessions=trading.slice(0,trading.indexOf(date)+1).slice(-21);
  if(sessions.length!==21||sessions.at(-1)!==date)throw Error('近 21 日交易日曆未核驗');
  const rawSessions=await Promise.all(sessions.slice(0,-1).map(d=>read('data/market/archive/'+d+'.json')));
  rawSessions.push(market);
  const maps=rawSessions.map((raw,i)=>i===20?today:verifiedMarket(raw,sessions[i]));
  // Historical TPEx reports supply an authoritative same-scope shares/value pair
  // for archives whose original turnover was a close×volume estimate. Limit
  // overrides to the six days used by this isolated screen.
  const tpexReceipts=(await Promise.all(maps.slice(-6).map((quotes,i)=>{
    const source=rawSessions[rawSessions.length-6+i];
    return overlayTpexAmount(quotes,source,resolve(root,'data/ai-screen/tpex/'+source.tradeDateIso+'.json'));
  }))).filter(Boolean);
  const chips=await maybe('data/chips/stocks-latest.json');
  const five=sessions.slice(-5);
  if(chips?.schema!=='V930_CHIPS_STOCKS_V1'||chips.productionReady!==true||chips.tradeDate!==date||
     chips.sourceSnapshotHash!==market.contentSha256||chips.scope!=='FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT'||
     JSON.stringify(chips.dates?.slice(-5))!==JSON.stringify(five))throw Error('同日正式法人籌碼尚未核驗');
  if(rankSource){const dir='data/web-strategy-ranks/'+date+'/';
    Object.assign(rankSource,await verifyAiRankSource({date,snapshotHash:market.contentSha256,universe:today.size,
      manifestBytes:await readFile(resolve(root,dir+'manifest.json')),
      historyBytes:await readFile(resolve(root,'data/research/manifest.json')),
      readRank:i=>readFile(resolve(root,dir+'strategy-'+i+'.json'))}));
  }
  const masks=rankSource?.masks??await sharedMasks(date,market.contentSha256);
  const sourceReasons={trade:0,thin:0,ohlcv:0,chips:0}, items=[];
  const coverage=Object.fromEntries(['TWSE','TPEX'].map(m=>[m,{universe:0,scored:0,...sourceReasons}]));
  const unavailable=(m,key)=>{sourceReasons[key]++;coverage[m][key]++;};
  for(const [code,x] of today){
    coverage[x.market].universe++;
    const series=maps.map(m=>m.get(code)), liquid=series.slice(-5);
    if(!liquid.every(r=>r?.market===x.market&&amt(r))){unavailable(x.market,'trade');continue;}
    const gross=sum(liquid.map(r=>r.officialTradeValue)),avgAmount=gross/5;
    if(avgAmount<MIN_AVG_AMOUNT){unavailable(x.market,'thin');continue;}
    if(!series.every(r=>r?.market===x.market&&bar(r))){unavailable(x.market,'ohlcv');continue;}
    const chip=chipFacts(chips,{code,market:x.market,gross,sessions:five});
    if(!chip){unavailable(x.market,'chips');continue;}
    const last10=series.slice(-10), highs=series.slice(-11,-1).map(r=>r.high), barrier=Math.max(...highs);
    const prev=series.at(-2), ma20=mean(series.slice(-20).map(r=>r.close));
    const med=series.slice(-6,-1).map(r=>r.volume).sort((a,b)=>a-b)[2];
    const range=(Math.max(...last10.map(r=>r.high))/Math.min(...last10.map(r=>r.low))-1)*100;
    const wick=x.high===x.low?0:(x.high-Math.max(x.close,x.open))/(x.high-x.low);
    coverage[x.market].scored++;
    items.push([code,x.name,x.close,avgAmount,x.volume/med,range,(x.close/barrier-1)*100,(prev.close/barrier-1)*100,
      (x.close/ma20-1)*100,(x.close/prev.close-1)*100,wick,chip.chipPct,chip.lots,chip.streak,masks.get(code)||0]
      .map(v=>typeof v==='number'?round(v):v));
  }
  const result={schema:AI_SCHEMA,date,sessions,signal:evaluateMarketSignal(risk),snapshotHash:market.contentSha256,
    calendar,...(tpexReceipts.length?{tpexReceipts}:{}),universe:today.size,sourceReasons,coverage,items};
  unpackScreenInput(result);
  return result;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const k=process.argv.indexOf('--output'),t=process.argv.indexOf('--now');
  const destination=k>0 ? resolve(process.argv[k+1]):resolve(root,'data/ai-screen/latest.json');
  const binding=process.argv.indexOf('--bind-rank-source');
  const rankSource=binding>0?{}:undefined;
  try{
    const result=await compileScreen({now:t>0?new Date(process.argv[t+1]):new Date(),rankSource});
    const body=JSON.stringify(result)+'\n';
    await mkdir(dirname(destination),{recursive:true});
    const temp=destination+'.'+process.pid+'.tmp';
    await writeFile(temp,body);
    await rename(temp,destination);
    if(rankSource){
      const proof=resolve(process.argv[binding+1]);
      const sidecar={schema:'AI_SCREEN_RANK_SOURCE_V1',date:result.date,snapshotHash:result.snapshotHash,
        rankManifestSha256:rankSource.rankManifestSha256,historyManifestSha256:rankSource.historyManifestSha256,
        screenSha256:hash(body)};
      const staging=proof+'.'+process.pid+'.tmp';
      await writeFile(staging,JSON.stringify(sidecar)+'\n');
      await rename(staging,proof);
    }
    console.log('AI_SCREEN_VERIFIED',result.date,result.universe,result.items.length,result.signal);
  }catch(e){
    console.warn('AI_SCREEN_PENDING',e.message);
    if(!process.argv.includes('--keep-fallback'))process.exitCode=1;
  }
}
