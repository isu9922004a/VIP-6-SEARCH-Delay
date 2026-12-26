import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {indicatorLine,institutionalLines,stockPostclose} from './stock-postclose.mjs';
import {stockLesson,keyLevels} from './stock-reply-v949.mjs';
import {formatSummary} from './stock-summary.mjs';
import {verifiedPattern} from '../stock-breakout-v951.mjs';

test('RSI5 thresholds include 30 and 70 in neutral; short history has no invented status',()=>{
 for(const [value,state] of [[29,'偏弱／接近超賣'],[30,'中性'],[50,'中性'],[70,'中性'],[71,'偏熱／注意過熱']]){
  // Five moves with gain=value and loss=100-value give the desired first RSI.
  const bars=[100,100+value,2*value,2*value,2*value,2*value].map(close=>({close}));
  assert.ok(indicatorLine(bars).includes('短線動能 RSI5 '+value+'.0（'+state+'）'));
  assert.equal(indicatorLine(bars.slice(1)),'');
 }
});

test('volume ratio uses exactly the prior twenty sessions and inclusive normal boundaries',()=>{
 for(const [volume,state] of [[69,'量能明顯縮減，對比前 20 個交易日'],[70,'量能接近近 20 天平均'],
   [100,'量能接近近 20 天平均'],[130,'量能接近近 20 天平均'],[131,'量能明顯放大，對比前 20 個交易日']]){
  const bars=Array.from({length:21},(_,i)=>({close:100+i,volume:i===20?volume:100}));
  assert.ok(indicatorLine(bars).includes('20 日量比 '+(volume/100).toFixed(2)+' 倍（'+state+'）'));
  assert.doesNotMatch(indicatorLine(bars.slice(1)),/量比|量能/);
 }
});

const day=i=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10);
function render({preparatory,rejected=false,close=100,stage='BEAR'}={}){
 const bars=Array.from({length:65},(_,i)=>{
  const c=i===64?close:i<59?100:100+(i-58)*3;
  return {date:day(i),open:c,high:i===64&&rejected?135:130-i/10,low:80,close:c,volume:1000};
 });
 const date=day(64),stock='9999',trident={pressure:121.5,support:94.5,preparatory};
 const raw={stock,close,closeDate:date,completed:true,isComplete:true,dailySeriesMeta:{onlyCompletedBars:true},
  officialArchiveEvidence:{date,stock},volumeUnit:'shares',priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC'},
  dailySeries:bars,canonicalBars:bars};
 const avg=n=>bars.slice(-n).reduce((v,b)=>v+b.close,0)/n;
 const report={date,close,ma5:avg(5),ma20:avg(20),change:close-115,pct:100*(close/115-1)};
 const before=structuredClone(raw);
 const extra={...stockPostclose(raw,date,null,null,trident),stage};
 const msg=stockLesson(raw,date,{name:'測試',report,trident,extra});
 assert.deepEqual(raw,before);
 const p=verifiedPattern(raw,date);
 assert.ok(msg.includes('型態 '+p.score+' 分'));
 return {msg,p};
}

test('weak close and intraday rejection warn without a red directional signal',()=>{
 const {msg,p}=render();
 assert.equal(p.momentum,2);
 assert.match(msg,/總評：[^\n]*(⚠️|🟠) 尚未突破，留意續跌/);
 assert.match(msg,/買盤力道偏弱，目前尚未看到止跌轉強跡象/);
 assert.doesNotMatch(msg,/🔴|從近期走勢看，上漲力道沒有繼續變強/);
 const failed=render({rejected:true}).msg;
 assert.match(failed,/總評：[^\n]*(⚠️|🟠) [^\n]*假突破高風險/);
 assert.doesNotMatch(failed,/🔴/);
 const rising=render({close:119,stage:'BULL_START'}).msg;
 assert.doesNotMatch(rising,/買盤力道偏弱，目前尚未看到止跌轉強跡象/);
});

test('five cards plus footer: consistent MA names, one support plan, no duplicated downside',()=>{
 for(const preparatory of [88,undefined,95]){
  const {msg}=render({preparatory});
  const cards=msg.split('\n\n━━━━━━━━━━━━━━\n\n');
  assert.deepEqual(cards.map(c=>c.split(' ')[0]),['📌','🧭','📖','⚠️','🏦','📝']);
  assert.match(cards[1],/📐 波段目標測算（N 字結構）：目前還沒形成完整波段（A／B／C），暫不預估目標價。/);
  for(const n of [5,10,20,60])assert.ok(msg.includes(n+' 天均價（MA'+n+'）'));
  assert.doesNotMatch(msg.replace(/(\d+) 天均價（MA\1）/g,''),/MA\d+|\d+ 天均價|\d+ 天平均價/);
  const [risk,next]=cards[3].split('📋 下一個交易日觀察');
  assert.match(risk,/突破狀態.*要小心續弱/s);
  assert.doesNotMatch(risk,/追高/);
  assert.ok(next.includes('▸ 轉強：看收盤能不能站回 20 天均價（MA20）102.25 元。'));
  assert.doesNotMatch(next,/中期防守/);
  assert.doesNotMatch(risk,/下檔|預備防線/);
  assert.doesNotMatch(msg,/元 +[\p{Script=Han}]|▸ 下檔防守/u);
  assert.equal(msg.match(/▸ 下檔：/g)?.length,1);
  if(preparatory===88)assert.match(next,/▸ 下檔：先守 94\.50 元（-5\.5(?:0)?%，三叉戟支撐）；若收盤跌破，再留意 88 元預備防線。/);
  else assert.match(next,/▸ 下檔：若收盤跌破 94\.50 元（-5\.5(?:0)?%），留意三叉戟支撐失守。/);
 }
});

test('ladder keeps price precision while sorting actual numbers',()=>{
 const text=keyLevels(3990,{pressure:5425.58,support:3880.5,preparatory:3700});
 assert.match(text,/5,425\.58 元.*3,990 元.*3,880\.50 元.*3,700 元/s);
 assert.doesNotMatch(text,/\.00 元/);
});

async function institutionalFixture(amounts,lots=[0,0,0,0]){
 const dates=Array.from({length:20},(_,i)=>day(i)),tradeDate=dates.at(-1);
 const raw={stock:'9999',name:'測試',market:'TWSE'},releaseId='a'.repeat(20);
 const s=dates.map(d=>[d,0,0,0,0]);s[19]=[tradeDate,...lots];
 const stock={n:raw.name,market:raw.market,s,...amounts};
 const common={tradeDate,releaseId,productionReady:true,sourceSnapshotHash:'b'.repeat(64)};
 const data={...common,schema:'V930_CHIPS_STOCKS_V1',scope:'FIXED_COMPLETE_20_SESSION_COMMON_STOCK_COHORT',
  dates,stocks:{[raw.stock]:stock}};
 const bytes=new TextEncoder().encode(JSON.stringify(data));
 const sha=b=>createHash('sha256').update(b).digest('hex');
 const manifest={...common,schema:'V930_CHIPS_MANIFEST_V1',verified:true,releaseApproved:true,historyDates:dates,
  files:{stocks:{path:'releases/'+releaseId+'/stocks-latest.json',sha256:sha(bytes)}}};
 const read=async path=>path==='data/chips/manifest.json'?{data:manifest}:{data,bytes};
 const text=await institutionalLines(raw,tradeDate,dates,read,sha,common.sourceSnapshotHash);
 assert.equal(JSON.stringify(data),new TextDecoder().decode(bytes));
 return text;
}

test('verified institutional lines round signed lots, sub-lots and estimated amounts only for display',async()=>{
 const text=await institutionalFixture({f1Yi:1.2789,f5Yi:1.2,t1Yi:-0.126,d1Yi:0.01},[1234.6,-0.47,0.26,1234.39]);
 assert.match(text,/\+1,235 張｜估 \+1\.28 億元\n  └ 近 5 日 \+1,235 張｜5 日估 \+1\.20 億元/);
 assert.match(text,/-0\.5 張｜估 -0\.13 億元/);
 assert.match(text,/\+0\.3 張｜估 \+0\.01 億元/);
 assert.match(text,/※ 金額為各日收盤價估算，非實際成交金額。\n.*買超.*賣超.*\n.*僅供觀察，不影響評分/);
});

test('MA20 equality is defense; below the average remains a reclaim even when displayed prices coincide',()=>{
 for(const [close,label] of [[100.25,'中期防守：看收盤能不能守住'],[100.251,'中期防守：看收盤能不能守住'],[100.249,'轉強：看收盤能不能站回']]){
  const dailySeries=Array.from({length:65},(_,i)=>({date:day(i),close:i===64?close:100.25,low:90,high:110,open:100,volume:1000}));
  const {next}=stockPostclose({dailySeries,close},day(64),null,null,null);
  assert.equal(next[0],'▸ '+label+' 20 天均價（MA20）100.25 元。');
 }
});

test('estimates choose units on the raw amount, including signed sub-wan, zero and the exact cutoff',async()=>{
 const text=await institutionalFixture({f1Yi:0.01,f5Yi:-0.01,t1Yi:0.00999,t5Yi:-0.00015,
  d1Yi:0.000099,d5Yi:-0.000099,tot1Yi:0,tot5Yi:0.0001});
 assert.deepEqual(text.split('\n').filter(line=>/｜(?:5 日)?估 /.test(line)).map(line=>line.split('｜').at(-1)),[
  '估 +0.01 億元','5 日估 -0.01 億元','估 +100 萬元','5 日估 -2 萬元',
  '估 +< 1 萬元','5 日估 -< 1 萬元','估 0 元','5 日估 +1 萬元'
 ]);
 assert.doesNotMatch(text,/[+-]0\.00 億元/);
 const {htmlChunks,escapeHtml}=await import('./transport-v930.mjs');
 const {saraChunks}=await import('./sara-v949.mjs');
 const parts=saraChunks(text,htmlChunks);
 assert.deepEqual(parts,[escapeHtml(text)]);
 assert.match(parts[0],/\+&lt; 1 萬元.*-&lt; 1 萬元/s);
 assert.doesNotMatch(parts[0],/&amp;lt;|</);
});

test('only structural support strictly closer than one ATR gets the close-only reminder',()=>{
 const model={verified:true,ready:true,code:'2385',close:100,high:101,low:99,priorHigh:98,
  ma5:99,ma20:98,grade:'A',score:85,atr:{atr14:1,label:'平穩'},
  levels:[{id:'BREAKOUT',actionState:'CLOSE_CONDITIONS_MET',triggerPrice:98,stopPrice:94}]};
 const close=formatSummary({...model,supports:[99,99.2]});
 assert.match(close,/🟢 條件成熟｜85 分/);
 assert.match(close,/• 趨勢：.*日均波動 1\.00 元（平穩）/);
 assert.match(close,/已持有｜短線先守 99\.00～99\.20.*小於 1 日正常波幅，盤中易震盪洗出，務必看收盤.*月線 98\.00/);
 for(const supports of [[],[99],[98.5],[101]])assert.doesNotMatch(formatSummary({...model,supports}),/洗出/);
 assert.doesNotMatch(formatSummary({...model,close:97,supports:[96.4],atr:{atr14:.6,label:'平穩'}}),/洗出/);
 for(const atr of [null,undefined,{atr14:NaN},{atr14:0}]){
  assert.doesNotMatch(formatSummary({...model,supports:[99.2],atr}),/洗出|日均波動|undefined|NaN/);
 }
});
