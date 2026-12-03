import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifiedManualFacts934,augmentManualMarket934,rankStatus934} from './manual-postclose-v934.mjs';
const date='2026-12-03',now=new Date(date+'T22:00:00+08:00'),seal='a'.repeat(64);
const index={symbol:'TAIEX',market:'TWSE_INDEX',completed:true,closeDate:date,close:42043.09,sourceReceipt:{sha256:seal},volumeUnit:'shares',
 dailySeriesMeta:{onlyCompletedBars:true,volumeSource:'TWSE Official FMTQIK'},
 dailySeries:['2026-11-26','2026-11-27','2026-11-30','2026-12-01','2026-12-02',date].map((date,n)=>({date,volume:(n+1)*1e9}))};
const archive={schema:'TELEGRAM_TWSE_MARKET_FACTS_V1',date,scope:'TWSE_STOCKS',close:index.close,indexReceiptSha256:seal,fmtqikSha256:seal,miIndexSha256:seal,
 publishedAt:date+'T20:00:00+08:00',turnover:783412230305,breadth:{up:907,down:111,flat:64}};
test('market archive must match date, receipt and official scope',()=>{
 assert.ok(verifiedManualFacts934(archive,index,date,now));
 for(const x of [{date:'2026-12-02'},{scope:'ALL'},{indexReceiptSha256:'b'.repeat(64)},{publishedAt:date+'T23:00:00+08:00'}])
  assert.equal(verifiedManualFacts934({...archive,...x},index,date,now),null);
});
test('manual addition leaves existing life-line, trident, verified values and report link untouched',()=>{
 const original=date+' 盤後\n生命線 41,930.03\n🔱 大盤三叉戟\n上市廣度：當日完整資料尚未核驗。\n上市成交金額：7,800 億元（證交所）\nhttps://example.com/market-outlook.html';
 const result=augmentManualMarket934(original,{index,date,now,archive});
 assert.match(result,/生命線 41,930[.]03/);
 assert.match(result,/大盤三叉戟/);
 assert.match(result,/上市成交金額：7,800 億元（證交所）/);
 assert.match(result,/上市廣度：907 漲／111 跌／64 平/);
 assert.match(result,/前 5 日均量 2[.]00 倍/);
 assert.ok(result.endsWith('https://example.com/market-outlook.html'));
 assert.equal(augmentManualMarket934(result,{index,date,now,archive}),result);
});
test('partial rank cannot inflate complete count or appear as zero candidates',()=>{
 const {status,lines}=rankStatus934(date,[
  {strategy:1,name:'主升',ready:true,complete:false,formal:0,unavailable:1},{strategy:2,name:'當沖',ready:true,complete:true,formal:0},
  {strategy:3,name:'強勢',ready:false}
 ]);
 assert.match(status,/1\/6 套完整核驗｜1 套部分核驗/);
 assert.match(lines[0],/1 檔待核對/);
 assert.doesNotMatch(lines[0],/零檔/);
 assert.match(lines[1],/當日零檔/);
 assert.match(lines[2],/不使用舊榜單/);
});

test('risk panel labels input scope and does not invent missing market evidence',async()=>{
 const {riskText934}=await import('./manual-postclose-v934.mjs');
 assert.match(riskText934({date:'2026-12-02',close:1},date),/尚未核驗/);
 const info=riskText934({date,close:42043.09,ma20:40521.55,ma60:44817.15,hv20Pct:64.4,
  breadth:{scope:'TWSE_TPEX_STOCKS',up:1613,down:244,flat:93,nearLimitUp:104,nearLimitDown:4,denominator:1950,percent:82.72},
  turnover:{scope:'TWSE_TPEX',amount:894400000000},risk:{label:'高波動警戒'}},date);
 assert.match(info,/64[.]40%/);
 assert.match(info,/上市＋上櫃股票.*1613 漲／244 跌.*82[.]72%（母體 1950）/);
 assert.match(info,/上 104／下 4（漲跌幅達 ±9[.]5%，非官方鎖停）/);
 assert.match(info,/三大法人：同日資料尚未核驗/);
 assert.doesNotMatch(info,/建議買|持倉|停損/);
});

test('V9.34 accepts only its explicitly compatible V9.33 archive version',async()=>{
 const {archiveVersion934,riskText934}=await import('./manual-postclose-v934.mjs');
 assert.equal(archiveVersion934('V9.34','V9.33'),'V9.33');
 assert.equal(archiveVersion934('V9.34','V9.34'),'V9.34');
 assert.equal(archiveVersion934('V9.34','V9.32'),'V9.34');
 assert.match(riskText934({date,close:42043.09},date,()=>[['三大法人（上市＋上櫃）','+588.34 億元']]),/三大法人（上市＋上櫃）：[+]588[.]34 億元/);
});
