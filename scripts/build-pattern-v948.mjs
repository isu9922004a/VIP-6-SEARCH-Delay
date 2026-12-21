import {LIQUIDITY_V957,evaluateStrategyLiquidity} from '../strategy-liquidity-v957.mjs';
import {volumeFromHistory} from '../daily-volume-v949.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {pattern} from './pattern-v948.mjs';
import {explainPlan} from '../nextday-daytrade-v1.mjs';
import {fileURLToPath} from 'node:url';
const digest=buf=>createHash('sha256').update(buf).digest('hex');
export function build(root){
 const read=file=>JSON.parse(readFileSync(join(root,'data',file)));
 const m=read('research/manifest.json'),market=read('market/latest.json'),date=m.date;
 const result={version:948,revision:2,date,liquidityPolicy:LIQUIDITY_V957.version,rows:{},blocked:{}};
 if(!m.verified||date!==market.tradeDateIso||m.snapshotContentSha256!==market.contentSha256||
    m.researchSessions.at(-1)!==date||!market.marketCoverageReady)return result;
 result.snapshotHash=market.contentSha256;
 const idx=read('index/TAIEX.json'),series=idx.dailySeries.slice(-11);
 const bench=idx.completed&&series.length===11&&series.every((x,i)=>x.date===m.researchSessions.at(i-11)&&x.close>0)
  ?series.at(-1).close/series[0].close-1:null;
 let audit=new Set();
 try{
  const r=read('nextday-daytrade/latest.json');
  if(r.date===date&&r.marketSha256===market.contentSha256&&r.rules==='nextday-daytrade-v1'&&
     r.path==='data/nextday-daytrade/archive/'+date+'-'+r.contentSha256+'.json'&&/^[a-f0-9]{64}$/.test(r.contentSha256)){
   const raw=readFileSync(join(root,r.path)),{scan}=JSON.parse(raw);
   if(digest(raw)===r.contentSha256&&scan.complete&&scan.date===date)
    audit=new Set(scan.auditRows.filter(x=>x.status==='FAIL'&&x.reason==='無符合成本及停損條件的近端計畫').map(x=>x.code));
  }
 }catch{ /* A pending day-trade archive cannot supply observation reasons. */ }
 for(const q of market.rows){
  const code=q.code,ref=m.stocks[code];
  if(!/^\d{4,6}$/.test(code)||!ref||ref.path!==date+'/'+code+'.json'||ref.market!==q.market)continue;
  const raw=readFileSync(join(root,'data/research',ref.path));
  if(digest(raw)!==ref.sha256)continue;
  const h=JSON.parse(raw),b=h.canonicalBars;
  if(h.stock!==code||h.market!==q.market||h.closeDate!==date||!h.completed||!h.dailySeriesMeta?.onlyCompletedBars||
     h.volumeUnit!=='shares'||!Array.isArray(b)||b.length!==ref.bars||!b.length||b.at(-1).close!==q.close||
     b.some((x,i)=>x.date!==m.researchSessions.at(i-b.length)))continue;
  if(audit.has(code)&&b.length>=21)result.blocked[code]=explainPlan(b);
  const detail=ref.ready===true&&pattern(b,date,bench);
  if(detail)result.rows[code]={...detail,volumeShares:volumeFromHistory(h,date,q),liquidityV957:evaluateStrategyLiquidity({date,code,market:q.market,quote:q,report:h,sessions:m.researchSessions,verified:true})};
 }
 return result;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const out=build(process.argv[2]);
 writeFileSync(process.argv[3],JSON.stringify(out));
 console.log('V9.51',out.date,Object.keys(out.rows).length,out.blocked);
}
