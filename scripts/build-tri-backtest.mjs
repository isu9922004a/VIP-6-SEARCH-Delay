// Read-only research. Signals are frozen separately from following-session prices.
// A normal CI checkout needs no git history; --seed reconstructs the original
// research manifests once from the exact archived commits, never from today's list.
import {readFileSync,existsSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import history from '../research-official-history-v1.js';
import {checkedQuotes,checkWindow,sameShareCounts} from './build-price-check.mjs';
import {overlayTpexAmount} from './ai-screen-tpex-v942.mjs';
import {verifiedEducationBars} from '../stock-education-v961.mjs';
import {queryExRightsWindow} from './v935-chips-ex-rights.mjs';
import {evaluateStrategyLiquidity} from '../strategy-liquidity-v957.mjs';
import {evaluateBreakoutReview} from '../strategy-breakout-review-v958.mjs';
import {entryFromBars,openingCheck} from '../entry-guard.mjs';
import {loadTriEvidence} from './tri-backtest-evidence.mjs';
import {selectGroups,SCHEMA,TRI_PATH,compareStrategies,tradeReturns,loadTriBacktest} from '../tri-backtest.mjs';
import {expectedStatusDate} from '../postclose-status-v965.mjs';
export {selectGroups};
const sha=s=>createHash('sha256').update(s).digest('hex');
const hash=x=>sha(JSON.stringify(x));
const seal=x=>({...x,contentSha256:hash(x)});
const valid=x=>{const {contentSha256,...body}=x;return hash(body)===contentSha256;};
const save=(p,data)=>{
  mkdirSync(dirname(p),{recursive:true});
  writeFileSync(p+'.tmp',JSON.stringify(data)+'\n');renameSync(p+'.tmp',p);
};
const snapshots={
 '2026-11-13':'3f8ca9db10','2026-11-16':'7b3d8a3446','2026-11-17':'9d807d894d','2026-11-18':'6cb321f596'
};
const manifests={
 '2026-12-18':'67e11bc833','2026-12-21':'01079cc56a','2026-12-22':'8d3de0681b','2026-12-24':'b4fd221e10',
 '2026-12-28':'cdb61e4738','2026-12-29':'1816422e6b','2026-12-30':'ab1e6f523d','2026-12-31':'7e209075e5'
};
const mean=bars=>bars.reduce((a,b)=>a+b.close,0)/bars.length;
const positive=n=>Number.isFinite(n)&&n>0;
const roll=n=>Math.round(n*1e4)/1e4;
export function settleSignal(signal,quote,asOf,rights){
  const {ids,...r}=signal;
  const skip=reason=>({...r,state:'skipped',reason});
  if(r.nextDate>asOf)return {...r,state:'pending',reason:'等下一交易日收盤'};
  if(!quote||quote.code!==r.code||quote.market!==r.market||quote.name!==r.name||
    quote.quoteDate!==r.nextDate.replaceAll('-','')||![quote.open,quote.high,quote.low,quote.close,quote.volume].every(positive)||
    quote.high<Math.max(quote.open,quote.close)||quote.low>Math.min(quote.open,quote.close))return skip('次日行情或個股身分未核對');
  if(rights!==false||!Number.isFinite(quote.change)||roll(quote.close-quote.change)!==roll(r.close))
    return skip('除權息或價格基準無法連續比較');
  const check=openingCheck({watch:false,reasons:[],close:r.close,priorHigh:r.priorHigh,breakout:r.close>r.priorHigh},quote.open);
  if(!check||check.watch)return skip(check?.reasons.join('、')||'開盤價未通過檢查');
  if(quote.high===quote.low)return skip('全日單一價位，無法核對成交');
  return {...r,state:'settled',reason:'',open:quote.open,high:quote.high,exit:quote.close,...tradeReturns(quote.open,quote.close,r.close)};
}

export async function buildTri({root='.',out=root,seed=false,now=new Date(),write=true}={}){
  const read=p=>readFileSync(resolve(root,p),'utf8'),json=p=>JSON.parse(read(p));
  const fromGit=(commit,path)=>execFileSync('git',['show',commit+':'+path],{cwd:root,maxBuffer:6e6,encoding:'utf8'});
  const index=json('data/index/TAIEX.json'),today=json('data/market/latest.json'),date=expectedStatusDate(index,now);
  const cal=json('data/market/research-calendar.json');
  assert(date&&date===today.tradeDateIso&&index.completed===true&&index.closeDate===date&&cal.verified&&
    cal.sourceSnapshotDate===date&&cal.sourceSnapshotHash===today.contentSha256&&cal.dates.at(-1)===date,'等待同日行情及交易日曆');
  const dates=cal.dates.filter(d=>d>='2026-12-17');
  assert.deepEqual(dates,index.tradingCalendar.dates.filter(d=>d>=dates[0]&&d<=date));
  const markets=new Map(),quotes=new Map(),supplements=new Map();
  const getMarket=d=>{
    if(!markets.has(d)){
      const raw=seed&&snapshots[d]?JSON.parse(fromGit(snapshots[d],'data/market/latest.json')):json('data/market/archive/'+d+'.json');
      quotes.set(d,checkedQuotes(raw,d));markets.set(d,raw);
    }
    return markets.get(d);
  };
  assert.equal(getMarket(date).contentSha256,today.contentSha256);
  const coverage=['price-check','long-history'].map(folder=>json('data/'+folder+'/latest.json'))
    .filter(x=>x.date===date&&x.snapshotHash===today.contentSha256&&valid(x));
  assert(coverage.length,'等待除權息來源核對');
  const rightsAt=(board,d)=>coverage.map(x=>x.sources?.[board]?.filter(s=>s.start<=d&&s.end>=d))
    .find(matches=>matches?.length===1)?.[0];
  const groups={a:[],b:[],c:[]},missing=[],sources=[];
  for(const d of dates){
    const sessions=cal.dates.slice(0,cal.dates.indexOf(d)+1),window=sessions.slice(-26);
    const nextDate=index.tradingCalendar.dates[index.tradingCalendar.dates.indexOf(d)+1];
    assert(nextDate>d,'等待下一交易日證明');
    const cutoff=Date.parse(nextDate+'T08:30:00+08:00');
    const market=getMarket(d),snapshotHash=market.contentSha256;
    const path='data/tri-backtest/signals/'+d+'.json';
    let ledger;
    if(!seed&&existsSync(resolve(root,path))){
      ledger=json(path);
      assert(valid(ledger)&&ledger.date===d&&ledger.schema===SCHEMA&&ledger.nextDate===nextDate&&ledger.snapshotHash===snapshotHash,'封存來源變動 '+d);
    }else{
      const omit=reason=>missing.push({date:d,reason});
      if(!(Date.parse(market.generatedAt)<cutoff&&Date.parse(market.generatedAt)<=+now)){omit('行情封存晚於下一交易日 08:30');continue;}
      if(d!==date&&!(seed&&manifests[d])){omit('當日缺少可核對的訊號封存');continue;}
      const evidence=await loadTriEvidence({root,date:d,nextDate,snapshotHash,sessions,now});
      if(!evidence.ok){omit(evidence.reason);continue;}
      const {records,ok,...proof}=evidence;
      const manifestText=seed&&manifests[d]?fromGit(manifests[d],'data/research/manifest.json'):read('data/research/manifest.json');
      const manifest=history.inspectManifest(JSON.parse(manifestText),d);
      assert(manifest.snapshotContentSha256===snapshotHash&&manifest.universe===market.rows.length);
      assert.deepEqual(manifest.researchSessions.slice(-26),window);
      if(!(Date.parse(manifest.generatedAt)<cutoff&&Date.parse(manifest.generatedAt)<=+now)){
        omit('官方歷史超出盤前時間或尚未備妥');continue;
      }
      const limits=market.exclusionStatus;
      if(!limits?.ready||limits.date!==d){omit('交易限制資料未齊');continue;}
      const blocked=new Set(['twseCodes','tpexCodes','specialCodes'].flatMap(k=>limits[k].map(String)));
      for(const t of window){
        const snap=getMarket(t);
        if(!(Date.parse(snap.generatedAt)<cutoff))throw Error('歷史行情發布逾期 '+t);
        if(snap.sourceMeta?.tpexQuotes?.source!=='TPEX_OTC_BY_DATE'||supplements.has(t))continue;
        const rows=new Map(quotes.get(t));
        const meta=await overlayTpexAmount(rows,snap,resolve(root,'data/ai-screen/tpex/'+t+'.json'));
        if(meta)supplements.set(t,{rows,meta});
      }
      // Pick one continuous set of official ex-rights receipts per board.
      const ex={};
      for(const board of ['TWSE','TPEX']){
        ex[board]=coverage.map(x=>x.sources?.[board]).find(receipts=>window.every(t=>receipts?.filter(s=>s.start<=t&&s.end>=t).length===1));
      }
      if(!ex.TWSE||!ex.TPEX){omit('26 日除權息資料未齊');continue;}
      const signals=[],counts={market:market.rows.length,withEvidence:0,threeFactors:0,clear:0};
      for(const q of market.rows){
        const {code,market:board}=q,obs=records[code],item=manifest.stocks[code];
        if(!obs||obs.market!==board||obs.name!==q.name)continue;
        counts.withEvidence++;
        if(!(obs.revenue3mYoYPct>0&&obs.operatingMarginPct>0&&obs.total5Lots>0))continue;
        counts.threeFactors++;
        if(!item?.ready||item.code!==code||item.market!==board||item.path!==d+'/'+code+'.json'||item.name!==q.name)continue;
        const bytes=read('data/research/'+item.path);
        assert.equal(sha(bytes),item.sha256,'個股歷史指紋不符 '+code);
        const report=history.inspectReport(JSON.parse(bytes),manifest,code);
        const liquidity=evaluateStrategyLiquidity({date:d,code,market:board,quote:q,report,sessions,daytrade:true,verified:true});
        if(!liquidity.pass)continue;
        const bars=verifiedEducationBars(report);
        if(checkWindow({bars,dates:window,code,market:board,quotes,receipts:ex[board]})!=='ALIGNED'||
           !sameShareCounts(bars,report,quotes,supplements))continue;
        const review=evaluateBreakoutReview({date:d,quote:q,report,sessions,liquidity});
        const guard=entryFromBars(bars,{redFlag:blocked.has(code),skipAtr:true});
        if(review.status!=='CLEAR'||guard.watch)continue;
        counts.clear++;
        const facts={...obs,code,date:d,nextDate,fundAsOf:proof.fundAsOf,close:q.close,low:q.low,
          ma5:mean(bars.slice(-5)),ma20:mean(bars.slice(-20)),prevMa20:mean(bars.slice(-21,-1)),
          priorHigh:guard.priorHigh,volumeRatio:review.metrics.volumeRatio};
        const ids=selectGroups(facts);
        if(ids.length)signals.push({...facts,ids});
      }
      assert(counts.withEvidence>0,'三面資料無交集');
      ledger=seal({schema:SCHEMA,date:d,nextDate,snapshotHash,historyManifestHash:sha(manifestText),...proof,counts,
        references:window.map(t=>[t,getMarket(t).contentSha256]),exRights:Object.fromEntries(['TWSE','TPEX'].map(b=>[b,ex[b].map(x=>x.sha256)])),signals});
      if(write)save(resolve(out,path),ledger);
    }
    // Seal settlement separately. A rolling 26-day window must never erase
    // historical returns when older ex-rights receipts roll off the feed.
    const source={date:d,sha256:ledger.contentSha256,snapshotHash,counts:ledger.counts};
    sources.push(source);
    let results;
    if(nextDate<=date){
      const exitHash=getMarket(nextDate).contentSha256;
      const path='data/tri-backtest/settlements/'+d+'.json';
      let settlement;
      if(!seed&&existsSync(resolve(root,path))){
        settlement=json(path);
        assert(valid(settlement)&&settlement.schema===SCHEMA&&settlement.date===d&&settlement.nextDate===nextDate&&
          settlement.signalHash===source.sha256&&settlement.exitHash===exitHash,'已結算來源變動 '+d);
      }else{
        const outcomes=ledger.signals.map(signal=>{
          const receipt=rightsAt(signal.market,nextDate);
          const event=queryExRightsWindow(receipt,{market:signal.market,code:signal.code,dates:[nextDate]});
          assert(event,'等待結算日除權息證明 '+nextDate);
          const row=settleSignal(signal,quotes.get(nextDate)?.get(signal.code),date,event.dates.length>0);
          const result=Object.fromEntries(Object.entries(row).filter(([k])=>!(k in signal)));
          return {code:signal.code,exRightsHash:event.sha256,result};
        });
        settlement=seal({schema:SCHEMA,date:d,nextDate,signalHash:source.sha256,exitHash,outcomes});
        if(write)save(resolve(out,path),settlement);
      }
      source.settlementHash=settlement.contentSha256;
      results=settlement.outcomes;
      assert.equal(results.length,ledger.signals.length);
    }
    for(const [i,signal] of ledger.signals.entries()){
      const {ids,...facts}=signal;
      assert.deepEqual(ids,selectGroups(facts));
      assert(facts.date===d&&facts.nextDate===nextDate);
      if(results)assert.equal(results[i].code,signal.code);
      const row=results?{...facts,...results[i].result}:settleSignal(signal,null,date);
      for(const id of ids)groups[id].push(row);
    }
  }
  // Split verified signal dates in chronological halves, independently of returns.
  const splitDate=sources[Math.floor(sources.length/2)].date;
  const body={schema:SCHEMA,date,start:dates[0],splitDate,snapshotHash:today.contentSha256,sources,missing,...compareStrategies(groups,splitDate)};
  const last=existsSync(resolve(root,TRI_PATH))?json(TRI_PATH):null;
  let generatedAt=now.toISOString();
  if(last){
    assert(valid(last),'上次回測指紋不符');
    for(const prev of last.sources){
      const current=sources.find(x=>x.date===prev.date);
      assert(current?.sha256===prev.sha256&&(!prev.settlementHash||prev.settlementHash===current.settlementHash),'舊紀錄不可變動 '+prev.date);
    }
    assert(last.date<=date,'不可回退日期');
    const {generatedAt:stamp,contentSha256,...prior}=last;
    if(hash(prior)===hash(body))generatedAt=stamp;
  }
  const result=seal({...body,generatedAt});
  assert(await loadTriBacktest(async p=>p===TRI_PATH?JSON.stringify(result):read(p),now),'讀取器檢核未通過');
  if(write)save(resolve(out,TRI_PATH),result);
  return result;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=await buildTri({seed:process.argv.includes('--seed')});
  console.log('TRI_BACKTEST',result.date,result.leaderId,result.missing, result.strategies.map(s=>[s.id,s.stats.n,s.stats.winPct,s.stats.meanPct,s.train.n,s.test.n]));
}
