import test from 'node:test';
import assert from 'node:assert/strict';
import {flowLines,advancedFlow} from './stock-brief-flow.mjs';

const chips=`🏦 三大法人｜2026-12-24
▸ 外資（連 7 日買）
  ├ +418 張｜估 +0.41 億元
  └ 近 5 日 +2,577 張｜5 日估 +2.48 億元
▸ 投信（連 5 日賣）
  ├ -130 張｜估 -0.13 億元
  └ 近 5 日 -506 張｜5 日估 -0.49 億元
▸ 自營商（連 10 日買）
  ├ +38 張｜估 +0.04 億元
  └ 近 5 日 +279 張｜5 日估 +0.27 億元
▸ 合計（連 7 日買）
  ├ +326 張｜估 +0.32 億元
  └ 近 5 日 +2,350 張｜5 日估 +2.26 億元

※ 金額為各日收盤價估算，非實際成交金額。
近10日法人合計 +3,790.267 張｜買超 9 日、賣超 1 日
前5日 +1,439.778 張 → 最近5日 +2,350.489 張｜最近5日合計買超（僅供觀察，不影響評分）`;
const facts=['🏢 本業確認卡','・近 3 月營收年增 -23.57%（截至 2026-11）',
 '・2026 Q3 單季營益率 6.36%，年變動 -3.15 個百分點','・資料核對日：2026-12-24'];

test('2385 summary uses published rounded lots and signed changes',()=>{
 const expected=['• 籌碼 🟢：三大法人連 7 買（今 +326／近 5 日 +2,350 張）；外資連 7 買、投信連 5 賣（土洋對作）。',
  '• 本業 🔴：近 3 月營收年減 23.57%，Q3 營益率 6.36%（年減 3.15 個百分點），基本面偏弱。'];
 assert.deepEqual(flowLines(chips,facts),expected);
 assert.deepEqual(flowLines(chips,facts.join('\n')),expected);
});

test('opposition needs both five-day signs, independent of current streaks',()=>{
 for(const amount of ['+100','0','']){
  assert.doesNotMatch(flowLines(chips.replace('-506',amount))[0],/土洋對作/);
 }
 const reversed=chips.replace('連 5 日賣','連 1 日買').replace('-130','+130');
 assert.match(flowLines(reversed)[0],/投信近 5 日賣超（土洋對作）/);
});

test('round small lots for display only, retaining direction, streak bounds and cumulative basis',()=>{
 const sell=chips.replace('合計（連 7 日買','合計（連 20 日以上賣').replace('+326','-不到 0.1').replace('+2,350','-0.3');
 const [flow,fund]=flowLines(sell,['近 3 月營收年增 +1.50%','2026 Q3 累計營益率 1.00%，年變動待核對']);
 assert.match(flow,/🔴.*連 20 日以上賣（今 0／近 5 日 0 張）/);
 assert.match(flowLines(sell.replace('-不到 0.1','-0.5').replace('-0.3','-0.9'))[0],/今 -1／近 5 日 -1 張/);
 assert.match(flowLines(chips.replace('+2,577','+0.3').replace('-506','-不到 0.1'))[0],/土洋對作/);
 assert.ok(advancedFlow(sell,facts).includes(sell));
 assert.match(fund,/年增 1.50%，Q3 累計營益率 1.00%。$/);
 assert.doesNotMatch(fund,/偏強|偏弱|待核對/);
});

test('mixed or flat disclosed changes do not imply strength or weakness',()=>{
 const flat=facts.join('\n').replace('-23.57','0.00').replace('-3.15','0.00');
 assert.match(flowLines(null,flat)[1],/🟡.*基本面持平。$/);
 assert.match(flowLines(null,facts.join('\n').replace('-3.15','+3.15'))[1],/🟡.*基本面強弱互見。$/);
});

test('historical-only and missing facts stay neutral',()=>{
 const historical=chips.replace('2026-12-24','2026-12-24（歷史參考，不代表基準日）');
 for(const input of [undefined,null,historical,'🏦 三大法人：同日資料尚未核驗。']){
  for(const line of flowLines(input,['・本業資料待核對'])){
   assert.match(line,/⚪/);
   assert.doesNotMatch(line,/undefined|待核對|暫不作判斷|今 |土洋對作|偏強|偏弱/);
  }
 }
 assert.ok(advancedFlow(historical,facts).includes(historical));
});

test('advanced flow preserves the original verified text and any ten-day estimate',()=>{
 for(const card of [chips,chips.replace('5 日估 +2.26 億元','5 日估 +2.26 億元｜10 日估 +3.60 億元')]){
  assert.equal(advancedFlow(card,facts),card+'\n\n'+facts.join('\n'));
 }
 assert.doesNotMatch(advancedFlow('法人資料待核對。',['🏢 本業確認卡','・本業資料待核對']),/待核對|undefined/);
});
