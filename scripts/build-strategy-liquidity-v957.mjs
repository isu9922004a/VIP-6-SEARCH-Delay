// Candidate builder. Run after the official same-session market and research
// archives are available, before any strategy is permitted to publish a rank.
import {createHash} from 'node:crypto';
import {readFile, writeFile, mkdir, rename} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import history from '../research-official-history-v1.js';
import {RISK_POLICY,evaluateBreakoutReview} from '../strategy-breakout-review-v958.mjs';
import {LIQUIDITY_V957, evaluateStrategyLiquidity} from '../strategy-liquidity-v957.mjs';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
export async function buildLiquidity({market, manifestBytes, load, expectedDate, concurrency=16}) {
  const {generatedAt, contentSha256, note, exclusionStatus, ...core} = market ?? {};
  const date = market?.tradeDateIso;
  if (!date || date !== expectedDate || market.tradeDate !== date.replaceAll('-', '') ||
      market.marketCoverageReady !== true || !hash(contentSha256) ||
      sha(JSON.stringify(core)) !== contentSha256 || !Array.isArray(market.rows) ||
      market.rows.length !== market.counts?.totalRows || !market.rows.length)
    throw Error('同日官方市場快照指紋未核驗');
  const manifest = history.inspectManifest(JSON.parse(manifestBytes),date);
  if (manifest.snapshotContentSha256 !== contentSha256 || manifest.universe !== market.rows.length)
    throw Error('官方日線清單與市場快照不一致');
  const rows = [...market.rows].sort((a,b)=>a.code.localeCompare(b.code));
  const seen = new Set(), markets={TWSE:0,TPEX:0};
  for(const q of rows) {
    if (!/^\d{4}$/.test(q.code) || !Object.hasOwn(markets,q.market) || q.quoteDate!==market.tradeDate ||
        seen.has(q.code) || manifest.stocks[q.code]?.market!==q.market)
      throw Error('市場股票識別、日期或清單不符');
    seen.add(q.code); markets[q.market]++;
  }
  if (markets.TWSE !== market.counts.twseRows || markets.TPEX !== market.counts.tpexRows ||
      !markets.TWSE || !markets.TPEX) throw Error('上市與上櫃母體未核驗');
  const records = {};
  let cursor=0;
  const sessions = manifest.researchSessions;
  await Promise.all(Array.from({length:Math.min(Math.max(1,concurrency),rows.length)},async()=>{
    while(cursor<rows.length){
      const q=rows[cursor++], e=manifest.stocks[q.code];
      let report=null;
      // A failed absolute volume threshold needs no expensive history lookup.
      const early=evaluateStrategyLiquidity({date,code:q.code,market:q.market,quote:q,sessions,verified:true});
      if(early.status!=='FAIL' && e?.ready===true && e.code===q.code &&
          e.path===date+'/'+q.code+'.json' && hash(e.sha256)){
        try {
          const bytes=await load(e.path);
          if(sha(bytes)!==e.sha256) throw Error('歷史檔案指紋不符');
          report=history.inspectReport(JSON.parse(bytes),manifest,q.code);
        } catch { /* The rule below returns DATA, not PASS. */ }
      }
      const args={date,code:q.code,market:q.market,quote:q,report,sessions,verified:true};
      const swing=evaluateStrategyLiquidity(args),daytrade=evaluateStrategyLiquidity({...args,daytrade:true});
      records[q.code]={code:q.code,market:q.market,
        swing,daytrade,historySha256:report?e.sha256:null,
        ...(swing.pass?{breakoutReviewV958:evaluateBreakoutReview({...args,liquidity:swing})}:{})};
    }
  }));
  const ordered=Object.fromEntries(Object.entries(records).sort(([a],[b])=>a.localeCompare(b)));
  const counts={swing:{PASS:0,FAIL:0,DATA:0},daytrade:{PASS:0,FAIL:0,DATA:0}};
  for(const r of Object.values(ordered)) for(const kind of ['swing','daytrade']) counts[kind][r[kind].status]++;
  const payload={schema:LIQUIDITY_V957.version,date,snapshotHash:contentSha256,
    historyManifestHash:sha(manifestBytes),policy:LIQUIDITY_V957,breakoutReviewPolicy:RISK_POLICY,universe:rows.length,
    counts,records:ordered};
  return {...payload,contentSha256:sha(JSON.stringify(payload))};
}
async function run(){
  const date=process.argv[2], root=resolve(process.argv[3]??'data'), target=resolve(process.argv[4]??'data/strategy-liquidity/latest.json');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date??'')) throw Error('指定已核驗完成交易日');
  const market=JSON.parse(await readFile(resolve(root,'market/latest.json')));
  const manifestBytes=await readFile(resolve(root,'research/manifest.json'));
  const result=await buildLiquidity({market,manifestBytes,load:p=>readFile(resolve(root,'research',p)),expectedDate:date});
  await mkdir(dirname(target),{recursive:true});
  const temp=target+'.'+process.pid;
  await writeFile(temp,JSON.stringify(result)+'\n');
  await rename(temp,target);
  console.log(date,result.counts);
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) await run();
