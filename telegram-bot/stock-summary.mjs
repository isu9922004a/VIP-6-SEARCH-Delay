// Only formats facts and decisions supplied by the existing post-close reports.
// The transport escapes the completed plain text exactly once, before sending as HTML.
import {industryLabel} from './industry-label.mjs';
import {flowLines} from './stock-brief-flow.mjs';
import {reboundLine} from '../rebound-v966.mjs';

export const disclaimer='※ 盤後研究參考，非即時買賣訊號；部分指標為未還原股價試算。';
const valid=n=>Number.isFinite(n)&&n>0;
const money=n=>n.toFixed(2);
const signed=(n,d)=>((n>0?'+':'')+n.toFixed(d)+'%');
const pct=(n,close)=>signed((n/close-1)*100,1);
const marked=(n,close)=>money(n)+'（'+pct(n,close)+'）';
const clean=(text,limit=40)=>typeof text==='string'?text.replace(/[\r\n\t]+/g,' ').trim().slice(0,limit):'';
const listed=x=>Number.isFinite(x)&&x>=0;

// First valid ordinary-share tick at or above +3%. Work in integer cents.
export function gapThreshold(close){
 if(!valid(close))return null;
 const cents=Math.ceil(Math.round(close*100)*103/100);
 const tick=cents<1000?1:cents<5000?5:cents<10000?10:cents<50000?50:cents<100000?100:500;
 return Math.ceil(cents/tick)*tick/100;
}

// Bound the whole group to <0.5%, without chaining distant endpoints.
// Keep support and resistance on their own sides. Never move a strategy trigger.
export function levelZone(anchor,others,close){
 if(!valid(anchor)||!valid(close))return '';
 let lo=anchor,hi=anchor;
 for(const n of (others??[]).filter(valid).sort((a,b)=>Math.abs(a-anchor)-Math.abs(b-anchor))){
  if((n-close)*(anchor-close)<0)continue;
  const a=Math.min(lo,n),b=Math.max(hi,n);
  if(Math.round(b*100)*200<Math.round(a*100)*201){lo=a;hi=b;}
 }
 return money(lo)===money(hi)?marked(lo,close):
  money(lo)+'～'+money(hi)+'（'+pct(lo,close)+'～'+pct(hi,close)+'）';
}

function paired(r){
 return valid(r?.triggerPrice)&&valid(r?.stopPrice)&&r.triggerPrice>r.stopPrice;
}
const distance=(entry,stop)=>signed((stop/entry-1)*100,1).replace(/\.0%$/,'%');
const waveName=r=>r.id==='RETEST'?'波段回測':'波段突破';
function waveHit(r){
 const condition=r.id==='RETEST'?'拉回守穩、收盤高於':'收盤高於';
 const volume=r.confirmationText?.match(/平均的 (\d+(?:\.\d+)?) 倍/)?.[1];
 return waveName(r)+'已達標（'+condition+' '+money(r.triggerPrice)+(volume?'、量達 5 日均量 '+volume+' 倍':'')+
  '，停損 '+money(r.stopPrice)+'，距觸發價 '+distance(r.triggerPrice,r.stopPrice)+'）';
}
function intradayText(card){
 if(card?.status==='未列入正式候選')return '';
 const short=card?.title==='當沖做空';
 if(!['當沖做多','當沖做空'].includes(card?.title))return '';
 if(card.status==='已列入候選，待盤中確認')return card.title+'候選，等盤中確認';
 if(card.status!=='待盤中確認'||!valid(card.entry)||!valid(card.stop)||
   (short?card.stop<=card.entry:card.stop>=card.entry))return '';
 return card.title+'候選（盤中'+(short?'放空':'買進')+'觸發 '+money(card.entry)+'，停損 '+money(card.stop)+
  '，距觸發價 '+distance(card.entry,card.stop)+'）';
}

// An observation can be too far from its stop before a signal exists.
// Use the original decision, never infer confirmation from the price alone.
export function waveSetups(m){
 const levels=Array.isArray(m.levels)?m.levels.filter(Boolean):[];
 const hits=m.ready?levels.filter(r=>paired(r)&&r.actionState==='CLOSE_CONDITIONS_MET'&&r.triggerPrice<m.close):[];
 const next=levels.filter(r=>paired(r)&&['NO_ENTRY','WAIT_CLOSE'].includes(r.actionState))
  .sort((a,b)=>Math.abs(a.triggerPrice-m.close)-Math.abs(b.triggerPrice-m.close))[0];
 return {hits,next};
}
function strategy(m){
 const {hits,next}=waveSetups(m);
 const day=(Array.isArray(m.dayCards)?m.dayCards:[]).map(intradayText).filter(Boolean);
 const lines=[...hits.map(waveHit),...day];
 if(lines.length)return {text:lines.join('；'),passed:!!hits.length,day:!!day.length};
 const tooFar=next?.actionState==='NO_ENTRY'&&(next.stopTooFar??next.statusText?.includes('太遠'));
 const name=next?.id==='RETEST'?'回測':'突破';
 const phase=next?.signalStatus;
 const progress=phase==='WAIT_TRIGGER'?'未觸發':phase==='PENDING_CONFIRMATION'?'待確認':
  phase==='CONFIRMED'?'已確認':'';
 const farReason=progress?'波段'+name+progress+(phase==='CONFIRMED'?'，停損過遠':''):'停損距離過遠';
 let why=m.blocked?'交易限制或成交量未過關':!m.ready?'尚無符合條件的計畫':'仍缺收盤確認';
 if(m.ready&&next){
  why=name+'觀察價 '+money(next.triggerPrice);
  if(tooFar){
   const cap=valid(next.maxStopPct)?'，超過 '+next.maxStopPct+'% 上限':'';
   why+=' 到停損 '+money(next.stopPrice)+' 約 '+distance(next.triggerPrice,next.stopPrice)+' 太遠'+cap;
  }else if(next.actionState==='NO_ENTRY'){
   why=(phase==='CONFIRMED'?name+'條件已達，不代表風險通過':name+progress)+'，觀察價 '+money(next.triggerPrice)+'，風險條件未過';
  }else why+='，仍需量價確認';
 }
 return {text:'當沖／波段／回測皆觀望（'+why+'）',far:!!tooFar,farReason};
}

// Map existing flags only. No rescoring, signal changes or invented grade thresholds.
// Red: broken active life line / BEAR. Orange: high risk, D, excessive stop,
// restriction or a verified risk hold. Yellow: not confirmed, warm or unstable.
// Green requires an actual confirmed long setup and all existing evidence gates.
// An intraday candidate alone is never a confirmed trade. White = missing evidence.
export function verdict(m={},s=strategy(m)){
 const label=(light,reason)=>({light,reason});
 if(!m.verified||!valid(m.close))return label('⚪ 資料不足','先觀察');
 if(m.lifeBroken||m.stage==='BEAR')return label('🔴 轉弱警戒',m.lifeBroken?'跌破生命線':'空頭排列');
 if(m.previous?.failed||m.rating?.risk==='high'||m.rejected||m.grade==='D'||s.far||m.blocked||m.majorRisk){
  const why=m.previous?.failed?'前次突破失守':m.rejected?'前高未守穩':m.rating?.risk==='high'?'假突破風險高':
   m.blocked?'交易或量能受限':s.far?(s.farReason||'停損距離過遠'):m.grade==='D'?'型態偏弱':'追價風險高';
  return label('🟠 暫不追價',why);
 }
 if(!m.ready||!m.grade)return label('⚪ 資料不足','先觀察');
 if(m.hot||m.watch||m.rating?.risk==='medium'||!s.passed)
  return label('🟡 等待確認',m.hot?'短線偏熱':s.day?'等盤中確認':'等待站穩');
 return label('🟢 條件符合','收盤條件通過');
}

function trend(m){
 const {close,ma5,ma20,ma60,rsi5,high,low,priorHigh}=m;
 const lines=[[5,ma5],[20,ma20],[60,ma60]].filter(([,n])=>valid(n));
 const group=cmp=>lines.filter(([,v])=>cmp(close,v)).map(([n])=>n).join('/');
 const above=group((a,b)=>a>b),below=group((a,b)=>a<b),flat=group((a,b)=>a===b);
 const side=[above&&'站上 '+above,below&&'低於 '+below,flat&&'貼近 '+flat].filter(Boolean).join('、');
 const bias=close>ma5&&close>ma20?'短線偏強':close<ma5&&close<ma20?'短線偏弱':'短線震盪';
 const heat=m.hot?(bias==='短線偏強'?'但偏熱':'，短線偏熱'):'';
 const rsi=listed(rsi5)?'（RSI5 '+rsi5.toFixed(1)+'）':'';
 const range=valid(low)&&valid(high)?'今日 '+money(low)+'～'+money(high):'';
 const result=close>priorHigh?'收盤突破前 5 日高點':high>=priorHigh?'收盤沒站上前 5 日高點':'收盤仍低於前 5 日高點';
 const volatility=valid(m.atr?.atr14)?'日均波動 '+money(m.atr.atr14)+' 元（'+m.atr.label+'）':'';
 return [side&&side+' 日均線，'+bias+heat+rsi,[range,valid(priorHigh)&&result].filter(Boolean).join('，'),volatility].filter(Boolean).join('；');
}
function risk(m){
 const w=m.previous;
 if(w?.failed&&valid(w.line)){
  const day=w.failed.slice(5).replace('-','/');
  return day+' 收盤跌破防守 '+money(w.line)+'，'+(m.close>w.line?'雖已站回，原突破仍失效':'尚未站回')+'（假突破高風險）';
 }
 if(m.lifeBroken)return '原支撐已失效，留意反彈能否收復';
 if(m.blocked)return '交易限制或流動性未過關，先觀察';
 if(m.rating?.risk==='high'||m.rejected)return '假突破風險高，買盤未能守到收盤';
 if(m.wick)return '放量留下長上影，留意上方賣壓';
 if(m.majorRisk)return '突破後買盤轉弱，等回測守穩';
 if(m.rating?.risk==='low')return '突破後已站穩，留意回測是否守住';
 if(m.rating?.risk==='medium')return '突破後能否站穩仍待確認，留意能否連續守穩';
 if(m.watch)return '量價確認尚未完成，留意拉回';
 return m.close>m.priorHigh?'新突破仍需回測確認':'目前沒有新的收盤突破';
}
function nextSession(m,v,s){
 const {close,priorHigh,pressure,ma20}=m;
 const resistance=levelZone(priorHigh,priorHigh>=close&&pressure>=close?[pressure]:[],close);
 const confirm=priorHigh<close?'等回測 '+resistance+'、收盤守穩再觀察':
  '等帶量「收盤」過 '+resistance+'再觀察（成交量也要跟上，盤中碰到不算）';
 const open=gapThreshold(close);
 const values=(m.supports||[]).filter(n=>valid(n)&&n<close);
 const nearest=values.length?Math.max(...values):null;
 const support=levelZone(nearest,values,close);
 // Allow for decimal roundoff at exactly one ATR.
 const tight=support&&valid(m.atr?.atr14)&&m.atr.atr14-(close-nearest)>Number.EPSILON*close;
 const caution=tight?'（小於 1 日正常波幅，盤中易震盪洗出，務必看收盤）':'';
 const short=support?'短線先守 '+support+'，收盤跌破轉弱'+caution:'短線尚無明確防守區';
 const mid=valid(ma20)?(close<ma20?'已低於月線，留意能否站回 ':'中期底線看月線 ')+marked(ma20,close):'';
 const current=v.light.startsWith('🟢')?'原收盤條件符合，隔日仍須核對':v.light.startsWith('🔴')?'現在先不要買（走勢已轉弱）':v.light.startsWith('🟠')?(s.far?'現在先不要買（原計畫停損太遠）':'現在先不要買（原風險條件未過）'):
  v.light.startsWith('⚪')?'現在先不要買（資料不足）':m.hot?'現在先不要買（短線漲太快）':s.day?'現在先不要買（當沖候選仍需盤中確認）':'現在先不要買（還在等確認）';
 const invalid=priorHigh<close?'收盤未守穩先不買':'收盤未過前高先不買';
 return ['• 還沒買｜'+current+'。'+(resistance?confirm:'等收盤確認強度')+'；開高 '+money(open)+' 以上（+3% 警戒）先等拉回。'+invalid+'，仍須原風險條件通過。',
  '• 已持有｜'+[short,mid].filter(Boolean).join('；')+'。'];
}
export function formatSummary(input={}){
 const m=input??{},code=clean(m.code,6),name=clean(m.name,32),day=clean(m.date,10);
 const industry=industryLabel(m.industry).replace('（產業未核驗）','');
 const head='📌 '+[code,name+industry].filter(Boolean).join(' ')+(day?'｜'+day+' 盤後':'');
 const amount=valid(m.close)?'收盤 '+money(m.close)+' 元'+(Number.isFinite(m.pct)?'（'+signed(m.pct,2)+'）':''):'';
 const vol=listed(m.volume)?'量約 '+Math.round(m.volume/1000).toLocaleString('zh-TW')+' 張'+
  (valid(m.ratio)?'（5 日均量 '+m.ratio.toFixed(2)+' 倍）':''):'';
 const quote=[amount,vol].filter(Boolean);
 const full=m.verified&&[m.close,m.ma5,m.ma20,m.priorHigh,m.high,m.low].every(valid);
 const score=full&&listed(m.score)&&/^[SABCD]$/.test(m.grade)?m.score+' 分（'+m.grade+' 級）':'';
 const s=full?strategy(m):{},v=verdict(full?m:{},s);
 const direction=Array.isArray(m.direction?.lines)&&m.direction.lines.length===4&&m.direction.lines.every(x=>typeof x==='string')?m.direction.lines.map((x,i)=>'• '+x+(i===1&&valid(m.atr?.atr14)?' 日均波動 '+money(m.atr.atr14)+' 元（'+m.atr.label+'）。':'')):null;
 const life=m.lifeSignal;
 const markerColor={LONG:'🔴',WAIT:'🟡',SHORT:'🟢',NONE:'⚪',PENDING:'⚪'};
 const lifeLine=life&&markerColor[life.state]&&life.date===day&&life.code===code&&life.close===m.close&&
  (full||life.state==='PENDING')&&typeof life.label==='string'&&typeof life.reason==='string'?
  '• 生命線｜'+markerColor[life.state]+' '+life.label+'：'+life.reason:'';
 const rebound=m.rebound&&m.rebound.date===day&&(m.rebound.state==='PENDING'||full&&m.rebound.close===m.close)?'• 真假反彈｜'+reboundLine(m.rebound):'';
 const sections=[[head,quote.length?'💰 '+quote.join('｜'):'',[v.light,score,v.reason].filter(Boolean).join('｜')].filter(Boolean)];
 if(full){
  sections.push(['🔎 現況重點',...(rebound?[rebound]:[]),...(direction||['• 趨勢：'+trend(m)+'。']),...(typeof m.longContext==='string'&&m.longContext?['• 長期觀察｜'+m.longContext]:[]),...(lifeLine?[lifeLine]:[]),'• 風險：'+risk(m)+'。','• 策略：'+s.text+'。'],
   ['📋 下一個交易日',...nextSession(m,v,s)]);
 }else sections.push([m.note||'目前資料不足，先不列進場與防守價。',...(direction?['🔎 現況重點',...(rebound?[rebound]:[]),...direction]:[]),...(lifeLine?[lifeLine]:[])]);
 const flow=flowLines(m.chips,m.fundamental);
 sections.push(direction?['📊 本業',flow[1]]:['📊 籌碼與本業',...flow]);
 const exit=[];
 if(/^\d{4}$/.test(code)&&valid(m.close))exit.push('👉 隔日試算 /entry '+code+' '+Number(m.close.toFixed(2)));
 if(typeof m.url==='string'&&m.url.length<=256&&/^https:\/\/[^\s<>]+$/.test(m.url))exit.push('🔗 完整圖表報告：'+m.url);
 sections.push([...exit,disclaimer]);
 return sections.map(x=>x.join('\n')).join('\n\n');
}
