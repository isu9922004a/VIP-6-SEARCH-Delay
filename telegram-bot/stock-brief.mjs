// Presentation only. The five labels never change a strategy, score or candidate.
import {verifiedPriceRelease,stockConclusion,pendingConclusion} from '../price-window.mjs';
import {breakoutWatch} from '../breakout-watch-v949.mjs';
import {stockLifeModel} from './stock-lifeline-v934.mjs';

const site='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const tabs={tech:'📊 完整技術分析',chips:'🏦 法人籌碼',plan:'🎯 進場與停損',risk:'🔍 假突破檢查'};
const detail=/^\/detail (\d{4}) (tech|chips|plan|risk)$/;
const valid=n=>Number.isFinite(n)&&n>0;
const money=n=>n.toFixed(2);
const date=d=>d.slice(5).replace('-','/');
export function parseDetail(text){
 const m=typeof text==='string'&&text.match(detail);
 return m?{type:'stock',code:m[1],tab:m[2]}:null;
}
export function partialNotice(cmd,error){
 const code=error?.code?.match?.(/^STOCK_PARTIAL_UNVERIFIED:(\d{4})$/)?.[1];
 if(!code||!['stock','stock_name'].includes(cmd.type))return null;
 return '📌 '+code+'｜⚪ 資料不足\n當日行情與歷史資料未能完整核對，暫不判斷趨勢或進場。請稍後重新查詢。';
}
export function stockKeyboard(cmd,keyboard){
 if(cmd.type==='entry'&&/^\d{4}$/.test(cmd.code)&&Array.isArray(keyboard?.inline_keyboard))
  return {inline_keyboard:[[{text:'↩️ '+cmd.code+' 個股摘要',callback_data:'/stock '+cmd.code}],...keyboard.inline_keyboard]};
 const c=cmd.briefCode;
 if(!/^\d{4}$/.test(c))return keyboard;
 const btn=(text,callback_data)=>({text,callback_data});
 const tab=k=>btn(tabs[k],'/detail '+c+' '+k);
 const rows=[[tab('tech'),tab('chips')],[tab('plan'),tab('risk')],
  [btn('📈 隔日試算','/entry '+c),{text:'🌐 開啟網站',url:site+'?stock='+c}],
  [cmd.tab?btn('↩️ 個股摘要','/stock '+c):btn('🔄 重新查詢','/refresh '+c),btn('🏠 主選單','/start')]];
 return {inline_keyboard:rows};
}

// The first valid Taiwan ordinary-share price at or above +3%, in cents.
export function gapThreshold(close){
 if(!valid(close))return null;
 const cents=Math.ceil(Math.round(close*100)*103/100);
 const tick=cents<1000?1:cents<5000?5:cents<10000?10:cents<50000?50:cents<100000?100:500;
 return Math.ceil(cents/tick)*tick/100;
}
export function classify({verified,weak,blocked,caution,ready,confirmed}){
 if(!verified)return '⚪ 資料不足';
 if(weak)return '🔴 轉弱警戒';
 if(blocked||caution)return '🟠 暫不追價';
 if(!ready)return '⚪ 資料不足';
 return confirmed?'🟢 條件符合':'🟡 等待確認';
}

function lifeLine(raw){
 try{
  const model=stockLifeModel(raw);
  if(model&&!model.referenceOnly&&model.close===raw.close&&model.currentRole==='SUPPORT'&&
    model.lifecycleState!=='SUPPORT_BROKEN'&&valid(model.line)&&model.line<raw.close&&
    raw.canonicalBars.slice(-26).some(b=>b.date===model.event?.k3Date))return model.line;
 }catch{}
 return null;
}
function section(body,start,stop){
 const idx=body.indexOf(start);
 if(idx<0)return '';
 const s=body.slice(idx);
 const end=s.search(stop);
 return (end<0?s:s.slice(0,end)).trim();
}
// Extract only already published descriptions. No text drives a signal or level.
function context(fundamental,institution){
 const f=fundamental.join('\n');
 const growth=f.match(/近 3 月營收年增 ([+\-]?\d+(?:\.\d+)?)%/)?.[1];
 const margin=f.match(/營益率 [^\n]*?年變動 ([+\-]?[\d.]+) 個百分點/)?.[1];
 const net=institution.match(/最近5日 ([+\-]?[\d,.]+) 張/)?.[1];
 const n=net===undefined?NaN:Number(net.replaceAll(',',''));
 const delta=(value,up,down)=>Number(value)===0?'持平':(Number(value)>0?up:down)+value.replace(/^[+-]/,'');
 return [(growth?'近 3 月營收'+delta(growth,'年增 ','年減 ')+(Number(growth)?'%':'')+
  (margin?'，營益率'+delta(margin,'年增 ','年減 ')+(Number(margin)?' 個百分點':''):''):'本業資料待核對'),
  Number.isFinite(n)?'法人近 5 日'+(n===0?'買賣相抵':(n>0?'買超':'賣超')+'約 '+Math.abs(n).toLocaleString('zh-TW',{maximumFractionDigits:1})+' 張'):'法人近 5 日資料待核對'];
}
function verifiedView(raw,proof,release){
 try{return stockConclusion(raw,proof,release);}catch{return pendingConclusion();}
}
export async function stockBrief({cmd,body,raw,proof,report,trident={},extra={},fundamental=[],readText,snapshotHash,gate,limits}){
 const code=proof.code,day=proof.date;
 if(!cmd||!/^\d{4}$/.test(code))return body;
 cmd.briefCode=code; // Request-local, including lookups by exact company name.
 const head='📌 '+code+' '+raw.name+'｜'+day+' 盤後';
 const chips=section(body,'🏦 三大法人',/\n━|\n📝/ )||extra.institution||'法人資料待核對。';
 const facts=fundamental.length?fundamental.join('\n'):section(body,'🏢 本業確認卡',/\n━|\n🧭/);
 if(cmd.tab==='chips')return [head,chips,facts].filter(Boolean).join('\n\n');
 const release=proof.ready&&/^[a-f0-9]{64}$/.test(snapshotHash)?
  await verifiedPriceRelease(readText,{date:day,snapshotHash}):null;
 const view=verifiedView(raw,proof,release);
 const title=valid(report?.close)?head+'\n收盤 '+money(report.close)+' 元'+
  (Number.isFinite(report.pct)?'（'+(report.pct>0?'+':'')+report.pct.toFixed(2)+'%）':''):[head,body.match(/^• 收盤.+$/m)?.[0]].filter(Boolean).join('\n');
 if(view.state!=='RESEARCH_ONLY'){
  const note=proof.ready?view.lines[0]:Number.isInteger(proof.bars)&&proof.bars<63?'連續日線只有 '+proof.bars+' 天，完整趨勢需要 63 天。':'日線或成交股數尚未完成核對。';
  const b=raw.canonicalBars?.at(-1);
  const prices=cmd.tab==='tech'&&b?.date===day&&[b.open,b.high,b.low,b.close].every(valid)?
   '當日開盤 '+money(b.open)+' 元｜最高 '+money(b.high)+' 元｜最低 '+money(b.low)+' 元':'';
  return [title,'⚪ 資料不足｜暫不判斷進場',note,prices,'可另查法人籌碼與本業資料。'].filter(Boolean).join('\n');
 }
 const receipt=release.records[code],bars=raw.canonicalBars.slice(-26),last=bars.at(-1);
 const close=last.close,high=Math.max(...bars.slice(-6,-1).map(b=>b.high));
 const mean=n=>bars.slice(-n).reduce((sum,b)=>sum+b.close,0)/n;
 const ma5=mean(5),ma20=mean(20),previous=breakoutWatch(bars);
 const failed=previous?.failed,below=failed&&close<previous.line;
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
 const levels=extra.entryLevels??[];
 const confirmed=levels.find(r=>r.actionState==='CLOSE_CONDITIONS_MET'&&
  valid(r.stopPrice)&&valid(r.triggerPrice)&&r.stopPrice<close&&r.triggerPrice<close);
 const weak=below||close<ma20&&close<ma5;
 const caution=!!failed||rejected||guardOK&&g.watch||review?.status==='WAIT';
 const blocked=restricted||swing?.status==='FAIL';
 const color=classify({verified:true,weak,blocked,caution,ready,confirmed:!!confirmed});
 const trend=close>ma5&&close>ma20?'站上 5 日和 20 日均線，短線偏強':
  close<ma5&&close<ma20?'收在 5 日和 20 日均線下方，短線偏弱':'收盤在均線附近，方向待確認';
 const defense=failed?'前次突破防守 '+money(previous.line)+' 元在 '+date(failed)+' 失守。'+
  (close>previous.line?'雖已站回，原突破仍算失敗。':'目前仍未站回。'):'';
 const key=money(high)+' 元';
 const test=breakout?'收盤站上前 5 日高點 '+key+'，仍要看回測能否守住。':
  rejected?'盤中最高 '+money(last.high)+' 元，收盤沒站上前 5 日高點 '+key+'。':'還沒收過前 5 日高點 '+key+'。';
 const warning=restricted?'交易限制名單內，先核對交易規則。':swing?.status==='FAIL'?'成交量未達原策略門檻。':
   !shares?'成交股數待核對。':!restrictions?'交易限制名單待核對。':!ready?'流動性或防追高資料待核對。':'';
 const alerts=guardOK?g.reasons.filter(x=>!['觸及前高，收盤未站上','近期突破後曾失守','交易限制名單'].includes(x)).join('、'):'';
 const reviewAlert=review?.status==='WAIT'&&!alerts&&!failed&&!rejected?review.reasons?.[0]:'';
 const life=lifeLine(raw);
 const supports=shares?[life,trident.support,trident.preparatory].filter(n=>valid(n)&&n<close&&
  bars.some(x=>x.low<=n&&x.high>=n)).sort((a,b)=>b-a):[];
 const top=supports[0],bottom=supports.filter(x=>top/x<=1.015).at(-1);
 const zone=top?(top===bottom?money(top):money(bottom)+'～'+money(top))+' 元':'';
 const check=breakout?'回測 '+key+'時，等收盤守穩。':'等帶量收過 '+key+'再觀察，不追盤中突破。';
 const holder=zone?'看 '+zone+'附近能否守住，收盤跌破 '+money(bottom)+' 元要重新評估。':
  '觀察 20 日均價 '+money(ma20)+' 元，'+(close<ma20?'目前收盤已低於均價。':'留意能否守穩。');
 const gap='若開在 '+money(gapThreshold(close))+' 元以上（開高至少 3%），先等拉回。';
 const status=weak?(below?'仍低於原突破防守價':'收盤低於兩條均線'):blocked?'交易或流動性受限':caution?
  (failed?'前次突破失敗':rejected?'前高沒守住':alerts||'追高風險偏高'):
  !ready?'先等資料核對':confirmed?confirmed.label+'收盤條件已達成':'波段條件尚未確認';
 const headline=color+'｜'+status;
 if(cmd.tab==='risk'){
  return [title,headline,'🔍 假突破檢查',...view.lines.filter(x=>!x.startsWith('隔日觀察')),volume,alerts,reviewAlert,warning,gap,
   '已核對近 26 個交易日的價格，超出期間的除權息另待核對。'].filter(Boolean).join('\n');
 }
 if(cmd.tab==='plan'){
  const plan=section(body,'📋 當沖',/\n🏢|\n━|\n🧭/)||
   section(body,'🎯 ',/\n🏢|\n━|\n🧭/);
  return [title,headline,'短線前高 '+key+'。下方波段價位另按原策略計算。',warning,gap,
   shares&&swing?.pass?plan||'波段計畫待核對。':'成交量或流動性未通過核對，暫不列進場價。'].filter(Boolean).join('\n\n');
 }
 if(cmd.tab==='tech'){
  const levelsText=section(body,'🧭 關鍵價位',/\n━|\n📖/);
  const grade=body.match(/^🏆 .+$/m)?.[0];
  const quality=body.match(/^▸ SNR [^（\n]+/m)?.[0];
  const metrics=(extra.market||'').split('\n').filter(x=>!x.includes('走勢階段')&&(!x.includes('量比')||shares));
  return [title,headline,grade,'5 日均價 '+money(ma5)+' 元｜20 日均價 '+money(ma20)+' 元',test,volume,
   shares?levelsText:'成交股數待核對，暫不列量價支撐。',metrics.join('\n'),quality,
   '近 26 日已核對價格。更長週期沿用未還原日線，除權息仍可能影響比較。'].filter(Boolean).join('\n\n');
 }
 const next=weak?'先觀察能否收復失守價位，等轉強再評估。':blocked?'先等交易限制解除或成交量達標。':!ready?'待核對完成再評估。':
   confirmed&&!caution?'收盤條件符合，隔日仍要確認支撐，勿直接追價。':check;
 return [title,headline,'',trend+'。',test,...[defense,volume,alerts,reviewAlert,warning].filter(Boolean),'',
   '📋 下一個交易日','還沒買｜'+next,'已持有｜'+holder,gap,'',
   ...context(fundamental,chips),'※ 盤後觀察，非即時買賣訊號。'].filter(x=>x!==undefined&&x!==null).join('\n').replace(/\n{3,}/g,'\n\n');
}
