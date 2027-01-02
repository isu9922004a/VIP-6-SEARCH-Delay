// Presentation only. The five labels never change a strategy, score or candidate.
import {verifiedPriceRelease,pendingConclusion} from '../price-window.mjs';
import {verifiedWindowAtr} from '../atr-risk.mjs';
import {buildDirectionCheck,loadDirectionFlow} from '../stock-direction-v963.mjs';
import {createStockRebound,reboundLine} from '../rebound-v966.mjs';
import {loadLongHistory,longHistoryLines,longHistoryCompact,verifiedLongHistoryRecord} from '../stock-long-history-v964.mjs';
import {breakoutWatch} from '../breakout-watch-v949.mjs';
import {checkedLifePriceView,lifeLineSignal,loadLifeLineSignal} from '../stock-lifeline-signal-v1.mjs';
import {formatSummary,verdict,gapThreshold,disclaimer} from './stock-summary.mjs';
import {advancedFlow} from './stock-brief-flow.mjs';
export {gapThreshold};
import {stockLifeModel} from './stock-lifeline-v934.mjs';

const stockRebound=createStockRebound(verifiedLongHistoryRecord);
const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const tabs={tech:'📊 進階技術/N字/SNR',chips:'🏦 法人完整明細',plan:'🎯 進場與停損',risk:'🔍 假突破檢查'};
const detail=/^\/detail (\d{4}) (tech|chips|plan|risk)$/;
const valid=n=>Number.isFinite(n)&&n>0;
const money=n=>n.toFixed(2);
export function parseDetail(text){
 const m=typeof text==='string'&&text.match(detail);
 return m?{type:'stock',code:m[1],tab:m[2]}:null;
}
export function partialNotice(cmd,error){
 const code=error?.code?.match?.(/^STOCK_PARTIAL_UNVERIFIED:(\d{4})$/)?.[1];
 if(!code||!['stock','stock_name'].includes(cmd.type))return null;
 return '📌 '+code+'｜⚪ 資料不足\n當日行情與歷史資料不一致，請稍後再查。\n'+disclaimer;
}
export function stockKeyboard(cmd,keyboard){
 if(cmd.type==='opening'&&/^\d{4}$/.test(cmd.code))return {inline_keyboard:[
  [{text:'↩️ 個股摘要',callback_data:'/stock '+cmd.code},{text:'📈 隔日試算',callback_data:'/entry '+cmd.code}],
  [{text:'🏠 主選單',callback_data:'/start'}]]};
 if(cmd.type==='entry'&&/^\d{4}$/.test(cmd.code)&&Array.isArray(keyboard?.inline_keyboard))
  return {inline_keyboard:[[{text:'↩️ '+cmd.code+' 個股摘要',callback_data:'/stock '+cmd.code}],...keyboard.inline_keyboard]};
 const c=cmd.briefCode;
 if(!/^\d{4}$/.test(c))return keyboard;
 const btn=(text,callback_data)=>({text,callback_data});
 const tab=k=>btn(tabs[k],'/detail '+c+' '+k);
 const rows=[[tab('tech'),tab('chips')],[tab('plan'),tab('risk')],
  [btn('📈 隔日試算','/entry '+c),{text:'🌐 開啟網站',url:site+'?stock='+c}],
  [btn('📈 三 AI 走勢預測','/forecast '+c)],
  [btn('🔮 明日開盤作戰卡','/opening '+c)],
  [cmd.tab?btn('↩️ 個股摘要','/stock '+c):btn('🔄 重新查詢','/refresh '+c),btn('🏠 主選單','/start')]];
 return {inline_keyboard:rows};
}

// Keep only fields consumed by the shared signal helper. The complete visual
// model also embeds the original study and all historical indicator arrays;
// do not retain those across the optional long-history and chips reads.
export function stockLifeProjection(model){
 if(!model)return null;
 const {code,date,close,line,lifecycleState,referenceOnly,eventId,event}=model;
 const {side,dataAsOf,signalDate,lifeLinePrice,k3Date,k2Date,k1Date,k0Date,lastTransition}=event||{};
 const projectedEvent=event?{side,dataAsOf,signalDate,lifeLinePrice,k3Date,k2Date,k1Date,k0Date,
  eventId:event.eventId,lifecycleState:event.lifecycleState,referenceOnly:event.referenceOnly,
  lastTransition:lastTransition?{transitionDate:lastTransition.transitionDate,currentState:lastTransition.currentState}:null}:null;
 const bars=Array.isArray(model.bars)?model.bars.slice(-26).map(({date,open,high,low,close,volume})=>({date,open,high,low,close,volume})):null;
 return {code,date,close,line,lifecycleState,referenceOnly,eventId,event:projectedEvent,bars};
}
function lifeLine(raw){
 try{
  const model=stockLifeModel(raw);
  if(!model)return {};
  const life=stockLifeProjection(model);
  if(model.referenceOnly||model.close!==raw.close||!valid(model.line)||
    !raw.canonicalBars.slice(-26).some(b=>b.date===model.event?.k3Date))return {life};
  const broken=model.lifecycleState==='SUPPORT_BROKEN';
  return {life,broken,line:!broken&&model.currentRole==='SUPPORT'&&model.line<raw.close?model.line:null};
 }catch{return {};}
}
function section(body,start,stop){
 const idx=body.indexOf(start);
 if(idx<0)return '';
 const s=body.slice(idx);
 const end=s.search(stop);
 return (end<0?s:s.slice(0,end)).trim();
}
// Expose only existing checked conditions; this helper is presentation only.
export function conditionDiagnostic({breakout,rejected,swing,restrictions,restricted,guardOK,g,review}={}){
 const price=breakout===true?'收盤已過前5日高點':rejected===true?'盤中碰到前高、收盤未過':breakout===false?'收盤未過前5日高點':'前高待核對';
 const liquid=swing?.pass===true?'波段流動性通過':swing?.status==='FAIL'?'波段流動性未通過':'流動性待核對';
 const limit=restrictions?(restricted?'列在官方限制名單':'未見官方限制名單'):'官方限制名單待核對';
 const guard=!guardOK?'防追高待核對':g.watch||review?.status==='WAIT'?'防追高仍待確認':review?.status==='CLEAR'?'原防追高條件通過':'防追高待核對';
 return '原條件檢查｜'+[price,liquid,limit,guard].join('；')+'。仍須依上方燈號及原策略，並非新增買點。';
}
// The published green receipt itself is built from stockEntryModel and the
// unchanged verdict. A local non-green result can never be promoted by this
// overlay, so avoid an extra request/hash on that already-blocked path.
export async function stockLifeSummarySignal(readText,args,model){
 const first=lifeLineSignal(args);
 if(!first.requiresLight)return first;
 if(verdict(model).light!=='🟢 條件符合')return {...first,requiresLight:false};
 return loadLifeLineSignal(readText,args);
}
function verifiedView(raw,proof,release){
 try{return checkedLifePriceView(raw,proof,release);}catch{return pendingConclusion();}
}
// Both interactive reports and the daily lists use the same verified evidence and risk flags.
export function stockEntryModel({raw,proof,release,gate,limits,extra={},rating,dayCards=[],trident={},base={},snapshotHash}){
 const {code,date:day}=proof;
 const view=verifiedView(raw,proof,release);
 if(view.state!=='RESEARCH_ONLY')return {view};
 const receipt=release.records[code],bars=raw.canonicalBars.slice(-26),last=bars.at(-1);
 const atr=verifiedWindowAtr(bars,receipt);
 const close=last.close,high=Math.max(...bars.slice(-6,-1).map(b=>b.high));
 const mean=n=>bars.slice(-n).reduce((sum,b)=>sum+b.close,0)/n;
 const ma5=mean(5),ma20=mean(20),previous=breakoutWatch(bars);
 const breakout=close>high,rejected=!breakout&&last.high>=high;
 const g=receipt.entryGuard,shares=receipt.sameVolume===true;
 const vol=bars.slice(-6,-1).reduce((sum,b)=>sum+b.volume,0)/5;
 const ratio=shares&&vol>0?last.volume/vol:null;
 const volume=ratio===null?'成交股數尚未對齊，暫不判斷量能。':
  '成交量是前 5 日平均的 '+ratio.toFixed(2)+' 倍，'+(ratio>=1.2?'明顯放大。':ratio<.8?'量縮。':'接近平均。');
 const stock=gate?.records?.[code];
 const swing=stock?.historySha256===receipt.sha256&&gate?.date===day&&gate.snapshotHash===snapshotHash&&
  gate.historyManifestHash===release.historyManifestHash?stock.swing:null;
 const restrictions=limits?.ready===true&&limits.date===day&&
  ['twseCodes','tpexCodes','specialCodes'].every(k=>Array.isArray(limits[k]));
 const restricted=restrictions&&[...limits.twseCodes,...limits.tpexCodes,...limits.specialCodes].some(x=>String(x)===code);
 const guardOK=!!g&&g.close===close&&g.high===last.high&&g.priorHigh===high&&g.breakout===breakout&&
  typeof g.watch==='boolean'&&Array.isArray(g.reasons)&&g.watch===(g.reasons.length>0);
 const review=swing?.pass?stock.breakoutReviewV958:null;
 const ready=guardOK&&restrictions&&swing?.pass===true&&valid(ratio)&&['CLEAR','WAIT'].includes(review?.status);
 const life=lifeLine(raw);
 const supports=shares?[life.line,trident.support,trident.preparatory].filter(n=>valid(n)&&n<close&&
  bars.some(x=>x.low<=n&&x.high>=n)):[];
 const hot=extra.display?.rsiTone==='偏熱／注意過熱'||guardOK&&g.hot;
 const watch=guardOK&&g.watch||review?.status==='WAIT';
 const wick=guardOK&&g.reasons.includes('放量長上影');
 const model={...base,...extra.display,atr,verified:true,ready,blocked:restricted||swing?.status==='FAIL',
  rating,score:rating?.score,grade:rating?.grade,stage:extra.stage,lifeBroken:life.broken,
  previous,ma5,ma20,close,ratio,volume:shares?last.volume:null,high:last.high,low:last.low,priorHigh:high,
  levels:extra.entryLevels,dayCards,pressure:trident.pressure,supports,hot,watch,wick,rejected,
  majorRisk:wick||guardOK&&g.redFlag||review?.status==='WAIT'&&!hot};
 return {view,model,volume,restricted,swing,shares,restrictions,ready,guardOK,g,review,breakout,life:life.life};
}
export async function stockBrief({cmd,body='',raw={},proof={},report,trident={},extra={},rating,dayCards=[],fundamental=[],readText,snapshotHash,gate,limits}={}){
 const code=proof?.code,day=proof?.date;
 if(!cmd||!/^\d{4}$/.test(code))return body;
 cmd.briefCode=code; // Request-local, including lookups by exact company name.
 const head='📌 '+code+' '+raw.name+'｜'+day+' 盤後';
 const chips=section(body,'🏦 三大法人',/\n━|\n📝/ )||extra.institution||'法人資料待核對。';
 const facts=Array.isArray(fundamental)&&fundamental.length?fundamental.join('\n'):section(body,'🏢 本業確認卡',/\n━|\n🧭/);
 if(cmd.tab==='chips')return head+'\n\n'+advancedFlow(chips,facts);
 const base={code,name:raw.name,date:day,close:report?.close,pct:report?.pct,industry:extra.industry,
  url:site+'?stock='+code,chips,fundamental:facts};
 const release=proof.ready&&/^[a-f0-9]{64}$/.test(snapshotHash)?
  await verifiedPriceRelease(readText,{date:day,snapshotHash}):null;
 const {view,model,volume,restricted,swing,shares,restrictions,ready,guardOK,g,review,breakout,life}=
  stockEntryModel({raw,proof,release,gate,limits,extra,rating,dayCards,trident,base,snapshotHash});
 // The existing verified conclusion is already known. For an insufficient
 // view, pass identifiers only to the pure shared helper (no repeated scan).
 // Resolve the compact life signal before loading optional heavier assets.
 const lifeSignal=!cmd.tab?(view.state==='RESEARCH_ONLY'?
  await stockLifeSummarySignal(readText,{raw,proof,release,life,snapshotHash,view},model):
  lifeLineSignal({raw:{stock:raw.stock,market:raw.market,closeDate:raw.closeDate,close:raw.close}})):null;
 // Optional V9.64 context must never block or change the existing price/strategy evidence.
 const wantsDirection=!cmd.tab||cmd.tab==='tech';
 const [longHistory,flow]=wantsDirection?await Promise.all([
  view.state==='RESEARCH_ONLY'?loadLongHistory(readText,{raw,proof,snapshotHash,historyManifestHash:release.historyManifestHash,preferShard:true}):null,
  !cmd.tab?loadDirectionFlow(readText,{raw,proof,snapshotHash}):null
 ]):[null,null];
 const direction=wantsDirection?buildDirectionCheck({raw,proof,release,snapshotHash,flow,longHistory}):null;
 const rebound=wantsDirection?stockRebound({raw,proof,release,longHistory,snapshotHash,view}):null;
 const title=valid(report?.close)?head+'\n收盤 '+money(report.close)+' 元'+
  (Number.isFinite(report.pct)?'（'+(report.pct>0?'+':'')+report.pct.toFixed(2)+'%）':''):[head,body.match(/^• 收盤.+$/m)?.[0]].filter(Boolean).join('\n');
 if(view.state!=='RESEARCH_ONLY'){
  const note=Number.isInteger(proof.bars)&&proof.bars<63?'連續日線只有 '+proof.bars+' 天，完整趨勢需要 63 天。':
   release?.records?.[code]?.state==='EX_RIGHTS'?'近 26 日有除權息，先不跨日比較價格。':'缺少完整可比的日線，先不列進場或防守價。';
  if(!cmd.tab)return formatSummary({...base,note,direction,lifeSignal,rebound,close:report?.close??(body.includes('• 收盤')?raw.close:null)});
  const b=raw.canonicalBars?.at(-1);
  const prices=cmd.tab==='tech'&&b?.date===day&&[b.open,b.high,b.low,b.close].every(valid)?
   '當日開盤 '+money(b.open)+' 元｜最高 '+money(b.high)+' 元｜最低 '+money(b.low)+' 元':'';
  return [title,'⚪ 資料不足｜暫不判斷進場',note,prices,'可另查法人籌碼與本業資料。'].filter(Boolean).join('\n');
 }
 const {previous,rejected,close,atr,ma5,ma20,priorHigh:high}=model;
 const last=raw.canonicalBars.at(-1);
 if(!cmd.tab)return formatSummary({...model,direction,longContext:longHistoryCompact(longHistory),lifeSignal,rebound});

 // Progressive disclosure uses the same evidence as the summary.
 const {light,reason}=verdict(model);
 const headline=light+'｜'+reason;
 const key=money(high)+' 元';
 const test=breakout?'收盤站上前 5 日高點 '+key+'，仍要看回測能否守住。':
  rejected?'盤中最高 '+money(last.high)+' 元，收盤沒站上前 5 日高點 '+key+'。':'還沒收過前 5 日高點 '+key+'。';
 const warning=restricted?'交易限制名單內，先核對交易規則。':swing?.status==='FAIL'?'成交量未達原策略門檻。':
   !shares?'成交股數待核對。':!restrictions?'交易限制名單待核對。':!ready?'流動性或防追高資料待核對。':'';
 const alerts=guardOK?g.reasons.filter(x=>!['觸及前高，收盤未站上','近期突破後曾失守','交易限制名單'].includes(x)).join('、'):'';
 const reviewAlert=review?.status==='WAIT'&&!alerts&&!previous?.failed&&!rejected?review.reasons?.[0]:'';
 const gap='若開在 '+money(gapThreshold(close))+' 元以上（開高至少 3%），先等拉回。';
 if(cmd.tab==='risk'){
  return [title,headline,'🔍 假突破檢查',...view.lines.filter(x=>!x.startsWith('隔日觀察')),volume,alerts,reviewAlert,warning,gap,
   '已核對近 26 個交易日的價格，超出期間的除權息另待核對。'].filter(Boolean).join('\n');
 }
 if(cmd.tab==='plan'){
  const plan=section(body,'📋 當沖',/\n🏢|\n━|\n🧭/)||
   section(body,'🎯 ',/\n🏢|\n━|\n🧭/);
  const volatility=atr?['ATR(14) 約 '+money(atr.atr14)+' 元',
   valid(atr.stop2x)&&'2×ATR 波段參考 '+money(atr.stop2x)+' 元',
   valid(atr.stop3x)&&'3×ATR 寬鬆波動參考（非移動線） '+money(atr.stop3x)+' 元'
  ].filter(Boolean).join('｜')+'（僅作波動參照，不取代原結構防守）':'';
  // Display the original verified plan, never create an entry price or change the verdict.
  const pairs=shares&&swing?.pass&&ready?model.levels?.filter(x=>['BREAKOUT','RETEST'].includes(x?.id)&&['WAIT_CLOSE','CLOSE_CONDITIONS_MET','NO_ENTRY'].includes(x.actionState)&&valid(x.triggerPrice)&&valid(x.stopPrice)&&x.triggerPrice>x.stopPrice)??[]:[];
  const card=['📌 買進時機確認卡｜盤後參考',
   light==='🟢 條件符合'?'現在：原收盤條件符合，下個交易日還要重新確認。':'現在：先不要買（'+reason+'）。',
   !ready||restricted?'等什麼：先等成交量、交易限制及風控核對，價位不能當買點。':
    breakout?'等什麼：已收盤突破前高 '+key+'；等拉回附近、收盤守穩再觀察。':
    '等什麼：等收盤高於 '+key+'，成交量也要跟上，盤中碰到不算。',
   '不追高：'+gap,
   ...(pairs.length?pairs.map(x=>{
    const name=x.id==='RETEST'?'拉回再轉強':'突破';
    const actionable=light==='🟢 條件符合'||light==='🟡 等待確認';
    return name+'原計畫｜'+(actionable&&['WAIT_CLOSE','CLOSE_CONDITIONS_MET'].includes(x.actionState)?'等收盤確認價：':'僅觀察價：')+money(x.triggerPrice)+' 元；原防守參考：'+money(x.stopPrice)+' 元，收盤跌破就取消這個計畫。';
   }):['原防守價：目前沒有已核對且成對的計畫，先不自行猜價。']),
   '原風險條件沒過就不買；碰到價位不是買點。'].join('\n');
  return [title,headline,card,'短線前高 '+key+'。下方波段價位另按原策略計算。',warning,
   shares&&swing?.pass?plan||'波段計畫待核對。':'成交量或流動性未通過核對，暫不列進場價。',volatility,
   '👉 試算買幾股：/size '+code+' '+close+' <停損價> <願賠金額>'].filter(Boolean).join('\n\n');
 }
 if(cmd.tab==='tech'){
  const levelsText=section(body,'🧭 關鍵價位',/\n━|\n📖/);
  const grade=body.match(/^🏆 .+$/m)?.[0];
  const quality=body.match(/^(?:▸ )?SNR [\d.]+／TNR [\d.]+/m)?.[0];
  const metrics=(extra.market||'').split('\n').filter(x=>!x.includes('走勢階段')&&!x.includes('60 天均價（MA60）')&&(!x.includes('量比')||shares));
  return [title,headline,grade,'真假反彈｜'+reboundLine(rebound),...(rebound?.details??[]),direction?.lines?.[0],direction?.lines?.[1],...longHistoryLines(longHistory),conditionDiagnostic({breakout,rejected,swing,restrictions,restricted,guardOK,g,review}),test,volume,
   atr&&'ATR(14) 日均波動：'+money(atr.atr14)+' 元（'+atr.atrPct.toFixed(1)+'%・'+atr.label+'），只量波動，不猜漲跌。',
   shares?levelsText:'成交股數待核對，暫不列量價支撐。',metrics.join('\n'),quality,
   '近26日 RSI 以26個已核對交易日起算；若舊指標採較長未還原日線，數值可能略有差異，除權息仍可能影響比較。'].filter(Boolean).join('\n\n');
 }
 return formatSummary({...model,direction});
}
