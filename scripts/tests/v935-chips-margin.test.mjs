import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseOfficialMargin,fetchMarginProof,PendingOfficialMargin,marginForPublication} from '../v935-chips-margin.mjs';
import {creditSchema,creditSource,creditStockSummary,marginWarning,validateCreditAsset} from '../../chips-margin-v935.mjs';
const date='2026-12-04',base='2026-11-27';
const tw={stat:'OK',date:'20261204',tables:[{
 title:'115年12月04日 融資融券彙總 (全部)',
 groups:[{title:'股票',span:2},{title:'融資',span:6},{title:'融券',span:6}],
 fields:['代號','名稱','買進','賣出','現金償還','前日餘額','今日餘額','次一營業日限額','買進','賣出','現券償還','前日餘額','今日餘額','次一營業日限額','資券互抵','註記'],
 data:[['2330','台積電','7','6','1','1,001','1,101','10000','0','0','0','20','10','500','0','']]
}]};
const tp={stat:'ok',date:'20261204',tables:[{
 title:'上櫃股票融資融券餘額',date:'115/12/04',
 fields:['代號','名稱','前資餘額(張)','資買','資賣','現償','資餘額','資屬證金','資使用率(%)','資限額','前券餘額(張)','券賣','券買','券償','券餘額','券屬證金','券使用率(%)','券限額','資券相抵(張)','備註'],
 data:[['1240','樣本','11','0','0','0','11','0','0.0','100','0','0','0','0','0','0','0.0','121','0','']]
}]};
test('parse signatures of both official reports, no undated fallback or ambiguous balance columns',()=>{
 assert.deepEqual(parseOfficialMargin(tw,'TWSE',date).get('2330'),[1001,1101,20,10]);
 assert.deepEqual(parseOfficialMargin(tp,'TPEX',date).get('1240'),[11,11,0,0]);
 assert.throws(()=>parseOfficialMargin(tw,'TWSE',base),/日期不符/);
 const bad=structuredClone(tp);bad.tables[0].fields[6]='餘額';
 assert.throws(()=>parseOfficialMargin(bad,'TPEX',date),/欄位異動/);
});
const row=['2330','TWSE',1100,1200,1000,10,12,9];
test('an overheat alert needs a real base and negative or flat price and flows',()=>{
 assert.equal(marginWarning(row,{return5:-3,net:0}),true);
 assert.equal(marginWarning(row,{return5:.1,net:0}),false);
 assert.equal(marginWarning(row,{return5:0,net:.1}),false);
 const unknown=[...row];unknown[4]=null;
 assert.equal(marginWarning(unknown,{return5:0,net:0}),false);
 assert.match(creditStockSummary(row),/券資比 1%/);
});
test('overheat cannot cross source dates or accept altered flags',()=>{
 const credit={schema:creditSchema,tradeDate:date,baseDate:base,cohort:1,
  sources:['TWSE','TPEX'].flatMap(market=>[date,base].map(date=>({market,date,url:creditSource(market,date),sha256:'a'.repeat(64),count:1}))),
  rows:[row],alerts:[{code:'2330',name:'台積電',sector:'半導體',return5:0,net:-1}]};
 const parent={tradeDate:date,dates:[base,'2026-11-30','2026-12-01','2026-12-02','2026-12-03',date],cohort:1,credit};
 const health={chipsDate:date,latest:date};
 assert.equal(validateCreditAsset(parent,health).rows.get('2330'),row);
 assert.equal(validateCreditAsset(parent,{...health,latest:'2026-12-07'}),null);
 credit.alerts[0].return5=2;assert.equal(validateCreditAsset(parent,health),null);
});

test('official no-data reply and dated empty report are pending, not zero balances',async()=>{
 const r=obj=>async()=>Response.json(obj);
 await assert.rejects(fetchMarginProof(r({stat:'很抱歉，沒有符合條件的資料'}),date,'TWSE'),PendingOfficialMargin);
 const empty=structuredClone(tp); empty.tables[0].data=[];
 await assert.rejects(fetchMarginProof(r(empty),date,'TPEX'),PendingOfficialMargin);
 empty.tables[0].date='115/12/03';
 await assert.rejects(fetchMarginProof(r(empty),date,'TPEX'),{name:'AssertionError'});
 await assert.rejects(fetchMarginProof(r({...tw,date:'20261203'}),date,'TWSE'),/日期不符/);
});
test('production can omit pending credit, but strict mode and altered data remain blocked',async()=>{
 const calendarDates=[base,'2026-11-30','2026-12-01','2026-12-02','2026-12-03',date];
 const pending={stat:'很抱歉，沒有符合條件的資料'};
 const opts={calendarDates,inputs:[],stocks:{},
  fetcher:async()=>Response.json(pending)};
 assert.equal(await marginForPublication(opts,true),null);
 await assert.rejects(marginForPublication(opts),PendingOfficialMargin);
 await assert.rejects(marginForPublication({...opts,
  fetcher:async url=>Response.json(url.includes('tpex')?{...tp,date:'20261203'}:pending)},true),/日期不符/);
});

test('TPEx abbreviated heading retains exact schema, identity, both dates and uniqueness',()=>{
 const doc=structuredClone(tp),table=doc.tables[0];
 table.title='融資融券餘額';
 assert.deepEqual(parseOfficialMargin(doc,'TPEX',date).get('1240'),[11,11,0,0]);
 for(const patch of [{title:'融資融券餘額（估計）'},{date:'115/12/03'},
  {fields:table.fields.slice(1)},{data:[...table.data,...table.data]}])
  assert.throws(()=>parseOfficialMargin({...doc,tables:[{...table,...patch}]},'TPEX',date));
 assert.throws(()=>parseOfficialMargin(doc,'TWSE',date));
 assert.throws(()=>parseOfficialMargin(doc,'TPEX',base));
});
