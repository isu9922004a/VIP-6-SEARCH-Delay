// Opening research uses the exact verified comparable daily OHLC window used
// for close forecasts. No intraday data, no alteration to strategy eligibility.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {assertForecastDeadline} from '../forecast-deadline.mjs';
import {prepare,comparableBars} from '../timesfm/prepare.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function prepareOpening(root='.'){
 const p=await prepare(root,process.env.TIMESFM_ARCHIVE_FALLBACK);
 assertForecastDeadline(p.source.targetDates[0]);
 const read=p=>readFileSync(resolve(root,p));
 const market=JSON.parse(read('data/market/latest.json'));
 const manifest=JSON.parse(read('data/research/manifest.json'));
 const long=JSON.parse(read('data/long-history/latest.json'));
 const rows=new Map(market.rows.map(r=>[r.code,r]));
 const candidates=[],unavailable={...p.unavailable};
 // Index forecast remains the existing close forecast; opening research is stock-only.
 delete unavailable.TAIEX;
 for(const c of p.candidates){
  if(c.symbol==='TAIEX')continue;
  const e=manifest.stocks[c.symbol],raw=read('data/research/'+e.path),r=JSON.parse(raw);
  const wanted=c.input.map(x=>x[0]);
  const b=comparableBars(r,wanted);
  if(sha(raw)!==c.archiveSha256||!b||b.length!==c.lookback||!b.every((x,i)=>x.close===c.input[i][1]&&x.date===wanted[i]&&Number.isFinite(x.open)&&x.open>0)){
   unavailable[c.symbol]={symbol:c.symbol,market:c.market,reason:'OPENING_ARCHIVE_MISMATCH'};continue;
  }
  // Daily opening gap (percentage) is the target; NEVER use the close-price forecast.
  const gaps=b.slice(1).map((x,i)=>100*(x.open/b[i].close-1));
  if(!gaps.every(Number.isFinite)||gaps.length<59||long.records[c.symbol]?.verifiedSessions<b.length){unavailable[c.symbol]={symbol:c.symbol,market:c.market,reason:'OPENING_HISTORY_PENDING'};continue;}
  candidates.push({symbol:c.symbol,market:c.market,name:rows.get(c.symbol)?.name??c.symbol,close:c.close,archiveSha256:c.archiveSha256,
   historySignature:c.historySignature,dates:b.slice(1).map(x=>x.date),gaps,verifiedSessions:b.length});
 }
 if(candidates.length+Object.keys(unavailable).length!==Object.keys(manifest.stocks).length)throw Error('OPENING_UNIVERSE_MISMATCH');
 return {schema:'OPENING_INPUT_V1',source:p.source,candidates,unavailable};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const v=await prepareOpening();writeFileSync(process.argv[2]??'/tmp/opening-input.json',JSON.stringify(v));console.log(JSON.stringify({date:v.source.asOf,ready:v.candidates.length,unavailable:Object.keys(v.unavailable).length}));
}
