// Build a compact, release-bound index. The renderer's verdict is the only light decision.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadEntryBoard} from '../entry-board.mjs';
import {readNextDayResult} from '../nextday-daytrade-result-v1.mjs';
import {readNextDayShort} from '../nextday-short-v940.mjs';
import {verifyCurrentArchive} from '../verified-current-daytrade-market.mjs';
import {daytradeCardsForStock} from '../stock-daytrade-pricecards-ui.mjs';
import {verifiedPattern} from '../stock-breakout-v951.mjs';
import {describe} from '../pattern-guide-v948.mjs';
import {stockEntryLevels} from '../stock-entry-levels.mjs';
import {stockStage,indicatorLine} from '../telegram-bot/stock-postclose.mjs';
import {summarize} from '../telegram-bot/core.mjs';
import {stockEntryModel} from '../telegram-bot/stock-brief.mjs';
import {verdict,waveSetups} from '../telegram-bot/stock-summary.mjs';

const digest=text=>createHash('sha256').update(text).digest('hex');
const rank=(a,b)=>b.score-a.score||a.code.localeCompare(b.code);

const valid=Number.isFinite;
const price=n=>valid(n)?n.toFixed(2):'';

// Explain the same nearest paired plan that appears in the individual report.
// These comparisons only describe failures in the existing scenario; they never grant entry.
function waveReasons(research,next){
 const s=research.scenarios.find(s=>s.id===next?.id),p=research.parameters;
 const unmet=[],risks=[],costs=[];
 if(!s){
  const type=research.scenarios.find(s=>s.id==='BREAKOUT')?.signalStatus;
  unmet.push(type==='FAILED_BREAKOUT'?'波段突破未守住':type==='INVALIDATED'?'原突破失效':'尚無可確認的波段計畫');
 }else{
  const q=s.quality??{},limits=research.structureContext?.parameters??{};
  if(s.signalStatus!=='CONFIRMED'){
   if(s.id==='RETEST')unmet.push(s.signalStatus==='WAIT_TRIGGER'?'等回測守穩':'回測後仍待轉強');
   if(q.priceStatus!=='CLOSE_ABOVE')unmet.push('收盤需高於 '+price(next.triggerPrice));
   if(valid(q.volumeRatio5)&&q.volumeRatio5<p.volume)unmet.push('量比 '+q.volumeRatio5.toFixed(2)+' 倍未達 '+p.volume+' 倍');
   if(valid(q.closeLocation)&&q.closeLocation<limits.closeLocation)unmet.push('收盤偏弱');
   if(valid(q.upperWickRatio)&&q.upperWickRatio>=limits.wickMax)unmet.push('上影線過長');
   if(!unmet.length)unmet.push('等波段量價確認');
  }
  if(next.stopTooFar)risks.push('觸發價到停損超過 '+next.maxStopPct+'%');
  const rr=s.riskReward??{};
  if(rr.status==='KNOWN'){
   if(valid(rr.stopPct)&&rr.stopPct>p.maxStopPct)costs.push('按收盤算停損距離 '+rr.stopPct.toFixed(1)+'% 過遠');
   if(valid(rr.rr)&&rr.rr<p.minRR)costs.push('報酬風險比 '+rr.rr.toFixed(2)+' 未達 '+p.minRR);
   if(valid(rr.spacePct)&&rr.spacePct<p.minSpacePct)risks.push('上方空間不足 '+p.minSpacePct+'%');
  }else costs.push(rr.status==='BLOCKED'?'扣成本後預估空間不足':'風險報酬尚未確認');
 }
 for(const {code,evidence,severity} of research.risks){
  if(severity!=='HIGH')continue;
  if(code==='EXTENDED')risks.push(valid(evidence?.support)?'離支撐 '+price(evidence.support)+' 太遠':'離結構支撐太遠');
  if(code==='GAP')risks.push(valid(evidence?.gapPct)?'開高 '+evidence.gapPct.toFixed(1)+'%':'跳空過大');
  if(code==='NEAR_RESISTANCE'&&!risks.some(r=>r.startsWith('上方空間')))risks.push(valid(evidence?.nextResistance)?'壓力 '+price(evidence.nextResistance)+' 太近':'上方壓力太近');
  if(code==='SUPPORT_BROKEN')risks.push('跌破結構支撐');
  if(code==='VOLUME_UPPER_WICK')risks.push('放量長上影');
  if(code==='FAILED_BREAKOUT'&&s)risks.push('突破未守住');
 }
 if(s?.riskDecision==='BLOCKED'&&!risks.length&&!costs.length)risks.push('波段風險未過關');
 return [unmet.join('、'),risks.join('、'),costs.join('、')];
}

function pendingReasons({model:m,review,g},research,pattern,hits,next){
 const reasons=hits.length?[]:waveReasons(research,next);
 const watch=pattern?.watch;
 if(m.hot)reasons.push(m.rsiTone==='偏熱／注意過熱'&&valid(m.rsi5)?'RSI5 '+m.rsi5.toFixed(1)+' 偏熱':'短線過熱');
 if(m.rating.risk==='medium'){
  const why=[];
  if(watch?.streak<2)why.push('未連兩日站穩 '+price(watch.line));
  if(watch?.volume===false)why.push('突破日量不足');
  if(watch?.retest===null)why.push('尚待回測');
  if(watch?.retest===false)why.push('回測未量縮');
  if(pattern?.weakening)why.push('力道減弱');
  if(pattern?.wick)why.push('放量後回落');
  if(pattern?.hot&&!m.hot)why.push('短線過熱');
  if(why.length||!m.hot)reasons.push(why.join('、')||'突破風險仍為中等');
 }
 if(m.watch){
  const flags=(g?.reasons||[]).filter(x=>x!=='短線過熱'&&!(x==='突破收盤偏弱'&&reasons[0]?.includes('收盤偏弱')));
  if(review?.status==='WAIT')flags.push(...review.reasons);
  if(flags.length)reasons.push([...new Set(flags)].join('、'));
 }
 const detail=reasons.filter(Boolean);
 if(!detail.length||detail.length>6||detail.some(s=>s.length>80))throw Error('LIGHTS_REASON '+research.code);
 return detail;
}

export function lightRow(code,evidence,research,pattern){
 const {model}=evidence;
 const {light}=verdict(model);
 const {score,grade}=model;
 if(light==='🟢 條件符合'){
  const {hits}=waveSetups(model);
  return {code,score,grade,plans:hits.map(({id,triggerPrice,stopPrice})=>({id,triggerPrice,stopPrice}))};
 }
 if(light==='🟡 等待確認'){
  const {hits,next}=waveSetups(model);
  return {code,score,grade,reasons:pendingReasons(evidence,research,pattern,hits,next)};
 }
 return null;
}

export async function build(root){
 // Parse the same bytes the shared release validators checked, even if files are replaced mid-build.
 const read=path=>readFileSync(resolve(root,path),'utf8'),receipts=new Map();
 const readText=path=>{
  if(!receipts.has(path))receipts.set(path,read(path));
  return receipts.get(path);
 };
 const json=path=>JSON.parse(readText(path));
 const market=json('data/market/latest.json'),date=market.tradeDateIso,snapshotHash=market.contentSha256;
 const release=json('data/price-check/latest.json'),gate=json('data/strategy-liquidity/latest.json');
 const manifest=json('data/research/manifest.json'),limits=market.exclusionStatus;
 // Replaying a published session also works for offline rebuilds. The Bot checks freshness on every request.
 const board=await loadEntryBoard(readText,new Date(date+'T11:00:00Z'));
 if(!board.totals.checked||!board.restrictionReady||!['twseCodes','tpexCodes','specialCodes'].every(k=>Array.isArray(limits[k]))||
    manifest.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1')throw Error('LIGHTS_RELEASE');
 const evidence=await verifyCurrentArchive(market,date,{readText});
 const shared={market,date,verifyMarket:()=>evidence,readText};
 const [long,short]=await Promise.all([
  readNextDayResult({...shared,release:json('data/nextday-daytrade/latest.json')}),
  readNextDayShort({...shared,release:json('data/nextday-short/latest.json')})
 ]);
 const green=[],near=[];
 for(const row of board.rows){
  if(!row.guard)continue;
  const {code}=row,e=manifest.stocks[code];
  if(!e||e.code!==code||e.market!==row.market||e.name!==row.name||e.path!==date+'/'+code+'.json'||
     e.sha256!==release.records[code].sha256)throw Error('LIGHTS_MANIFEST '+code);
  const bytes=read('data/research/'+e.path);
  if(digest(bytes)!==e.sha256)throw Error('LIGHTS_HASH '+code);
  const raw=JSON.parse(bytes);
  if(raw.stock!==code||raw.name!==row.name||raw.market!==row.market||raw.close!==row.close||
     raw.officialArchiveEvidence?.date!==date||raw.officialArchiveEvidence?.stock!==code||
     raw.isComplete!==true||raw.canonicalBars?.length!==e.bars)throw Error('LIGHTS_STOCK '+code);
  // Short histories only receive a partial quote in /stock, never an entry light.
  if(e.ready===false)continue;
  const pattern=verifiedPattern(raw,date);
  if(!e.ready||!Array.isArray(raw.dailySeries)||raw.dailySeries.length<63||!pattern)throw Error('LIGHTS_STOCK '+code);
  const guide=describe('stock',pattern),rating={score:pattern.score,grade:guide.grade,risk:guide.watch?.level};
  const research=stockStage(raw,date),display={};
  indicatorLine(summarize(raw,date,code).rows,display);
  const extra={stage:research?.stage,entryLevels:stockEntryLevels(research),display};
  const dayCards=daytradeCardsForStock(raw,market,{long,short},false,gate);
  const facts=stockEntryModel({raw,proof:{...e,date},release,gate,limits,extra,rating,dayCards,snapshotHash});
  if(!facts.model?.verified||!facts.guardOK||!research||!guide.grade)throw Error('LIGHTS_UNVERIFIED '+code);
  // A checked quote can still be white, e.g. a review explicitly marked DATA.
  if(!facts.ready&&facts.review?.status!=='DATA')throw Error('LIGHTS_REVIEW '+code);
  const result=lightRow(code,facts,research,pattern);
  if(result)(result.plans?green:near).push(result);
 }
 const core={schema:'TG_LIGHTS_V1',date,snapshotHash,historyManifestHash:gate.historyManifestHash,
  restrictionHash:digest(JSON.stringify(limits)),priceHash:release.contentSha256,liquidityHash:gate.contentSha256,checked:board.totals.checked,
  green:green.sort(rank),near:near.sort(rank)};
 return {...core,contentSha256:digest(JSON.stringify(core))};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [root,out]=process.argv.slice(2);
 if(!root||!out)throw Error('Use node scripts/build-telegram-lights.mjs ROOT OUTPUT');
 const lists=await build(root);
 mkdirSync(dirname(out),{recursive:true});
 writeFileSync(out,JSON.stringify(lists)+'\n');
}
