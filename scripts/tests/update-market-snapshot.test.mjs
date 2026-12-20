import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOURCES,
  extractTpexDailyQuoteRows,
  buildTwseMarketCalendar,
  expectedCompletedDate,
  marketCalendarClosure,
  reconcileLatestTradeDate,
  verifySnapshotAdvancement,
  verifyMarketSnapshotCoverage
} from '../update-market-snapshot.mjs';

function twTime(day, hour='20:00') {return new Date(`${day}T${hour}:00+08:00`);}
function quoteRows(day) {return [{Code:'2330',Date:day}];}
const latest = date => ({rows:quoteRows(date)});
const calendar = buildTwseMarketCalendar([
  {Date:'20261026',Name:'臺灣光復暨金門古寧頭大捷紀念日補假'},
  {Date:'20261022',Name:'農曆春節前最後交易日'},
  {Date:'20260101',Name:'中華民國開國紀念日'}
]);

test('confirmed typhoon closure is loaded even though absent from annual holiday API',()=>{
  const c=marketCalendarClosure(calendar,'20261023');
  assert.match(c?.name||'',/颱風/);
  assert.ok(c.source.startsWith('https://'));
  assert.ok(calendar.closures.some(x=>x.date==='20261023'));
});

test('latest complete trading day over long typhoon holiday and Monday makeup holiday',()=>{
  const cases=[
    ['2026-10-22','20:00','20261022'],
    ['2026-10-23','20:00','20261022'],
    ['2026-10-24','20:00','20261022'],
    ['2026-10-25','20:00','20261022'],
    ['2026-10-26','20:00','20261022'],
    ['2026-10-27','10:00','20261022'],
    ['2026-10-27','18:00','20261027']
  ];
  for (const [date,time,expected] of cases) {
    assert.equal(expectedCompletedDate(calendar,twTime(date,time)),expected,`${date} ${time}`);
  }
});

test('on Oct 23 closure, same-dated latest feeds require no by-date fetch',async()=>{
  let calls=0;
  const rejectFetch=async()=>{ calls++; throw Error('by-date request must be skipped');};
  const outcome=await reconcileLatestTradeDate(latest('20261022'),latest('20261022'),{
    calendar,now:twTime('2026-10-23'),fetchTwseByDate:rejectFetch,fetchTpexByDate:rejectFetch
  });
  assert.equal(outcome.twseDate,'20261022');
  assert.equal(outcome.tpexDate,'20261022');
  assert.equal(calls,0);
});

test('on a real trading day, stale latest feeds still trigger verified by-date fetch',async()=>{
  let calls=[];
  const fetchTwseByDate=async date=>{calls.push(`twse:${date}`);return latest(date);};
  const fetchTpexByDate=async date=>{calls.push(`tpex:${date}`);return latest(date);};
  const outcome=await reconcileLatestTradeDate(latest('20261022'),latest('20261022'),{
    calendar,now:twTime('2026-10-27','20:00'),fetchTwseByDate,fetchTpexByDate
  });
  assert.deepEqual(calls,['twse:20261027','tpex:20261027']);
  assert.equal(outcome.twseDate,'20261027');
  assert.equal(outcome.tpexDate,'20261027');
});

test('closed-day expected snapshot passes, but stale snapshot fails on first active day',()=>{
  const snapshot={tradeDate:'20261022',marketCalendar:calendar};
  assert.equal(verifySnapshotAdvancement(snapshot,null,twTime('2026-10-23')).expectedTradeDate,'20261022');
  assert.equal(verifySnapshotAdvancement(snapshot,null,twTime('2026-10-26')).expectedTradeDate,'20261022');
  assert.throws(()=>verifySnapshotAdvancement(snapshot,null,twTime('2026-10-27','20:00')),/最近已完成交易日/);
  assert.throws(()=>verifySnapshotAdvancement({tradeDate:'20261027',marketCalendar:calendar},null,twTime('2026-10-23')),/晚於/);
});

test('previously persisted snapshot must have genuine matching stock dates and counts',()=>{
  const rows=[
    ...Array.from({length:800},(_,i)=>({code:String(1000+i),market:'TWSE',quoteDate:'20261022',industryCode:'24',industryName:'半導體業'})),
    ...Array.from({length:600},(_,i)=>({code:String(2000+i),market:'TPEX',quoteDate:'20261022',industryCode:'24',industryName:'半導體業'}))
  ];
  const snapshot={tradeDate:'20261022',marketCoverageReady:true,counts:{twseRows:800,tpexRows:600,totalRows:1400},rows};
  assert.equal(verifyMarketSnapshotCoverage(snapshot).tradeDate,'20261022');
  assert.throws(()=>verifyMarketSnapshotCoverage({...snapshot,rows:[...rows.slice(0,-1),{...rows.at(-1),quoteDate:'20261021'}]}),/date\/code invalid/);
  assert.throws(()=>verifyMarketSnapshotCoverage({...snapshot,counts:{twseRows:800,tpexRows:601,totalRows:1401}}),/incomplete/);
});

const {loadOfficialQuotePair}=await import('../update-market-snapshot.mjs');
test('latest source outage independently recovers only that market by expected completed date',async()=>{
 const calls=[];
 const pair=await loadOfficialQuotePair({calendar,now:twTime('2026-10-27'),
  fetchLatest:async(_,label)=>{if(label.startsWith('TPEx'))throw Error('HTTP 503');return latest('20261027');},
  fetchTpexByDate:async d=>{calls.push(d);return latest(d);},fetchTwseByDate:async()=>{throw Error('must not refetch TWSE');}});
 assert.deepEqual(calls,['20261027']);assert.equal(pair.tpex.recoveryFromLatestFailure,'HTTP 503');
 assert.equal(pair.twse.rows[0].Date,'20261027');
});
test('a dated recovery cannot relabel an old response as today',async()=>{
 await assert.rejects(loadOfficialQuotePair({calendar,now:twTime('2026-10-27'),fetchLatest:async()=>{throw Error('offline');},fetchTwseByDate:async()=>latest('20261022'),fetchTpexByDate:async()=>latest('20261027')}),/recovery mismatch/);
});
test('intraday fallback still requests the previous verified completed session',async()=>{
 const calls=[];const dated=async d=>{calls.push(d);return latest(d);};
 await loadOfficialQuotePair({calendar,now:twTime('2026-10-27','10:00'),fetchLatest:async()=>{throw Error('offline');},fetchTwseByDate:dated,fetchTpexByDate:dated});
 assert.deepEqual(calls,['20261022','20261022']);
});

test('V9.11 Monday closes advance from Friday only on matching official dates',async()=>{
  const monday=twTime('2026-11-16','21:00');
  assert.equal(expectedCompletedDate(calendar,monday),'20261116');
  const calls=[];
  const recovered=await reconcileLatestTradeDate(latest('20261113'),latest('20261113'),{
    calendar,now:monday,
    fetchTwseByDate:async d=>{calls.push('TWSE:'+d);return latest(d);},
    fetchTpexByDate:async d=>{calls.push('TPEX:'+d);return latest(d);}
  });
  assert.deepEqual(calls,['TWSE:20261116','TPEX:20261116']);
  assert.equal(recovered.twseDate,'20261116');
  assert.equal(recovered.tpexDate,'20261116');
  await assert.rejects(reconcileLatestTradeDate(latest('20261113'),latest('20261113'),{
    calendar,now:monday,
    fetchTwseByDate:async()=>latest('20261116'),
    fetchTpexByDate:async()=>latest('20261113')
  }),/未對齊/);
});

test('V9.11 TPEx date-specific primary and legacy sources plus ROC payload audit',()=>{
  assert.ok(SOURCES.tpexQuotesByDateBase.endsWith('/afterTrading/otc'));
  assert.ok(SOURCES.tpexQuotesByDateLegacyBase.endsWith('/afterTrading/dailyQuotes'));
  const fields=['代號','名稱','收盤','漲跌','開盤','最高','最低','成交股數'];
  const payload={date:'115/11/16',tables:[{fields,data:[['6488','測試','42','0.5','40','43','39','100,000']]}]};
  const rows=extractTpexDailyQuoteRows(payload,'20261116');
  assert.equal(rows.length,1);
  assert.equal(rows[0].Date,'20261116');
  assert.deepEqual(extractTpexDailyQuoteRows(payload,'20261113'),[]);
});

test('V9.11 watchdog independently retries after the Monday closing window',async()=>{
  const fs=await import('node:fs');
  const file=new URL('../../.github/workflows/v911-postclose-watchdog.yml',import.meta.url);
  const y=fs.readFileSync(file,'utf8');
  assert.ok(y.includes("cron: '17 10-14 * * 1-5'"));
  assert.ok(y.includes("cron: '47 10-14 * * 1'"));
  assert.ok(y.includes('uses: ./.github/workflows/update-market-snapshot.yml'));
});

test('late company feed is refetched in isolation, then permits the same pinned quote pair',async()=>{
 const {buildSnapshotWithIndustryRecovery}=await import('../update-market-snapshot.mjs');
 const quotes=(first,n)=>Array.from({length:n},(_,i)=>({Date:'20261218',Code:String(first+i),Name:'測試',Open:10,High:11,Low:9,Close:10}));
 const company=quotes=>quotes.map(q=>({公司代號:q.Code,產業別:'24'}));
 const twse=quotes(1000,800),tpex=quotes(3000,600);
 const input={twseQuoteRows:twse,tpexQuoteRows:tpex,twseCompanyRows:company(twse.slice(1)),tpexCompanyRows:company(tpex)};
 const called=[];
 const options={wait:async()=>{},reloadCompany:async market=>{called.push(market);return {status:200,rows:company(twse),attempt:1,finalUrl:'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'};}};
 const snapshot=await buildSnapshotWithIndustryRecovery(input,options);
 assert.deepEqual(called,['TWSE']);assert.equal(snapshot.tradeDate,'20261218');
 assert.equal(snapshot.rows.find(q=>q.code==='1000').industryCode,'24');
 assert.equal(snapshot.rows.length,1400);
 await assert.rejects(buildSnapshotWithIndustryRecovery({...input,twseCompanyRows:company(twse),tpexCompanyRows:company(tpex.slice(1))},
  {retryDelay:[0],wait:async()=>{},reloadCompany:async market=>{assert.equal(market,'TPEX');return {status:200,rows:company(tpex.slice(1))};}}),
  /OFFICIAL_INDUSTRY_PENDING: TPEX\/3000/);
});
