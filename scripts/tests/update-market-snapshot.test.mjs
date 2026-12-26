import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOURCES,
  extractTpexDailyQuoteRows,
  fetchTpexQuotesByDate,
  normalizeQuote,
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

test('official ISIN ten-cell industry parsing is exact and market-bound',async()=>{
 const {parseTwseIsinIndustryHtml,fetchOfficialIsinIndustry}=await import('../update-market-snapshot.mjs');
 const tr=(code,name,market,industry)=>'<tr>'+['1','KYG6S85T1040',code,name,market,'股票',industry,'2026/12/22','ESVUFR',''].map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const body='<table>'+tr('7874','禾碩康-KY','上市','其他業')+tr('2317','鴻海','上市','其他電子業')+'</table>';
 assert.equal(parseTwseIsinIndustryHtml(body,'7874','TWSE').industryCode,'20');
 assert.equal(parseTwseIsinIndustryHtml(body,'2317','TWSE').industryCode,'31');
 assert.equal(parseTwseIsinIndustryHtml(body,'7874','TPEX'),null);
 assert.equal(parseTwseIsinIndustryHtml(body,'7875','TWSE'),null);
 assert.equal(parseTwseIsinIndustryHtml(tr('7874','禾碩康-KY','上市','不明產業'),'7874','TWSE'),null);
 assert.equal(parseTwseIsinIndustryHtml(body+tr('7874','禾碩康-KY','上市','其他業'),'7874','TWSE'),null);
 const got=await fetchOfficialIsinIndustry('7874','TWSE',async url=>{
   assert.equal(new URL(url).searchParams.get('owncode'),'7874');
   assert.equal(new URL(url).searchParams.get('stockname'),'');
   return new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}});
 });
 assert.equal(got.industryCode,'20');assert.match(got.sourceSha256,/^[a-f0-9]{64}$/);
});

test('industry retry resolves only missing same-market rows via verified evidence',async()=>{
 const {buildSnapshotWithIndustryRecovery}=await import('../update-market-snapshot.mjs');
 const quotes=(first,n)=>Array.from({length:n},(_,i)=>({Date:'20261223',Code:String(first+i),Name:'測試',Open:10,High:11,Low:9,Close:10}));
 const company=quotes=>quotes.map(q=>({公司代號:q.Code,產業別:'24'}));
 const twse=quotes(1000,800),tpex=quotes(3000,600);
 const input={twseQuoteRows:twse,tpexQuoteRows:tpex,twseCompanyRows:company(twse.slice(1)),tpexCompanyRows:company(tpex)};
 const calls=[];
 const fallback={code:'1000',market:'TWSE',industryCode:'20',industryName:'其他',source:'https://isin.twse.com.tw/isin/single_main.jsp?owncode=1000&stockname='};
 const options={retryDelay:[0,0],wait:async()=>{},reloadCompany:async market=>{
   calls.push('reload:'+market);return {status:200,rows:company(twse.slice(1))};
 },resolveMissingIndustry:async(code,market)=>{calls.push('resolve:'+market+'/'+code);return fallback;}};
 const result=await buildSnapshotWithIndustryRecovery(input,options);
 assert.deepEqual(calls,['reload:TWSE','reload:TWSE','resolve:TWSE/1000']);
 assert.equal(result.rows.length,1400);
 assert.equal(result.rows.find(q=>q.code==='1000').industryCode,'20');
 assert.equal(result.rows.find(q=>q.code==='1001').industryCode,'24');
 assert.deepEqual(result.sourceMeta.industryFallbacks,[fallback]);
 await assert.rejects(buildSnapshotWithIndustryRecovery(input,{...options,retryDelay:[],resolveMissingIndustry:async()=>({...fallback,market:'TPEX'})}),/OFFICIAL_INDUSTRY_PENDING/);
});

test('different stale sessions request each market once for the actual target', async () => {
  const calls = [];
  const options = {
    calendar, now:twTime('2026-10-27'),
    fetchTwseByDate:async date => { calls.push('twse:'+date); return latest(date); },
    fetchTpexByDate:async date => { calls.push('tpex:'+date); return latest(date); }
  };
  await reconcileLatestTradeDate(latest('20261021'), latest('20261022'), options);
  assert.deepEqual(calls, ['twse:20261027','tpex:20261027']);
  calls.length = 0;
  await reconcileLatestTradeDate(latest('20261027'), latest('20261022'), options);
  assert.deepEqual(calls, ['tpex:20261027']);
});

test('cache nonce stays in requests and out of snapshot evidence', async t => {
  const {fetchJsonArray, fetchJsonValue} = await import('../update-market-snapshot.mjs');
  const base = 'https://example.test/quotes?date=20261224&type=ALL';
  t.mock.method(globalThis, 'fetch', async url => {
    assert.ok(new URL(url).searchParams.has('_shitou_update'));
    return {ok:true, status:200, headers:new Headers(), url, text:async ()=>'[]'};
  });
  for (const fetcher of [fetchJsonArray,fetchJsonValue]) {
    const result = await fetcher(base, 'test', 1);
    assert.equal(result.finalUrl, base);
  }
});

test('publish gate checks actual content, ISO date and unique codes', async () => {
  const {verifyPublishableSnapshot} = await import('../update-market-snapshot.mjs');
  const {readFile} = await import('node:fs/promises');
  const market = JSON.parse(await readFile(new URL('../../data/market/latest.json',import.meta.url)));
  assert.equal(verifyPublishableSnapshot(market).tradeDate, market.tradeDate);
  assert.throws(() => verifyPublishableSnapshot({...market, tradeDateIso:'2000-01-01'}), /ISO date/);
  market.rows[0].close = -1;
  assert.throws(() => verifyPublishableSnapshot(market), /digest mismatch/);
  market.rows[0].code = market.rows[1].code;
  assert.throws(() => verifyPublishableSnapshot(market), /Duplicated/);
});

test('TPEx dated recovery prefers the share-level history source and keeps the NTD field',async()=>{
 const date='20261224',fields=['代號','名稱','收盤','漲跌','開盤','最高','最低','均價','成交股數','成交金額(元)'];
 const data=Array.from({length:600},(_,i)=>[String(1200+i),'樣本','50','1','49','51','48','50','1,100,003','55,000,150']);
 const reply=(d,rows=data)=>({data:{stat:'ok',date:d,tables:[{fields,data:rows}]}});
 const seen=[];
 const best=await fetchTpexQuotesByDate(date,async url=>{seen.push(new URL(url).pathname);return reply(date);});
 assert.deepEqual(seen,['/www/zh-tw/afterTrading/dailyQuotes']);
 const q=normalizeQuote(best.rows[0],'TPEX',date);
 assert.equal(q.volume,1100003);assert.equal(q.officialTradeValue,55000150);
 assert.equal(q.tradeValueSource,'OFFICIAL_REPORTED');
 for(const bad of [reply('20261223'),reply(date,data.map(r=>r.slice(0,-1))),reply(date,[...data,data[0]])]){
   const fallback=await fetchTpexQuotesByDate(date,async url=>url.includes('/dailyQuotes')?bad:reply(date));
   assert.equal(fallback.source,'TPEX_OTC_BY_DATE');
 }
 await assert.rejects(fetchTpexQuotesByDate(date,async()=>reply('20261223')),/雙來源/);
});
