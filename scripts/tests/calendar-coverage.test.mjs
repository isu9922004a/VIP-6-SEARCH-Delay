import life from '../../main-force-lifeline-core-v97.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarCovers,scannerCalendar} from '../../calendar-coverage.mjs';
import {expectedSession} from '../../telegram-bot/core.mjs';
import {expectedStatusDate} from '../../postclose-status-v965.mjs';
import {currentCompletedDate} from '../../stock-long-context-v956.mjs';
import {latestQuantSession} from '../../strategy-liquidity-v957.mjs';

const scan=(calendar,now)=>life.latestSession(scannerCalendar(calendar,now),now);
const extension={
  year:'2027', start:'2027-01-01', end:'2027-01-29', expectedFirst:'2027-01-04',
  twse:{source:'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule',sourceSha256:'a'.repeat(64)},
  tpex:{source:'https://dsp.tpex.org.tw/storage/eb_data/example.pdf',sourceSha256:'b'.repeat(64)}
};
const cal={verified:true,source:extension.twse.source,coverageYear:'2026',dates:['2026-12-31','2027-01-04','2027-01-05'],nextYearEvidence:extension};
const index={symbol:'TAIEX',completed:true,closeDate:'2026-12-31',tradingCalendar:cal};
test('status, stock query, stock context and quant board agree during New Year closure',()=>{
  for(const time of ['01T00:00:00','02T19:30:00','03T22:00:00','04T14:59:59']){
    const now=new Date('2027-01-'+time+'+08:00');
    assert.equal(scan(cal,now),index.closeDate);
    for(const reader of [expectedStatusDate,expectedSession,currentCompletedDate,latestQuantSession])
      assert.equal(reader(index,now),'2026-12-31');
  }
  // The legacy scanner retains its distinct 17:35 cutoff.
  assert.equal(scan(cal,new Date('2027-01-04T17:34:00+08:00')),index.closeDate);
  assert.equal(scan(cal,new Date('2027-01-04T17:35:00+08:00')),'2027-01-04');
  const close=new Date('2027-01-04T15:00:00+08:00');
  assert.equal(expectedStatusDate(index,close),'2027-01-04');
  assert.equal(expectedSession(index,close),'2027-01-04');
  for(const reader of [currentCompletedDate,latestQuantSession]){
    assert.equal(reader(index,close),null);
    assert.equal(reader({...index,closeDate:'2027-01-04'},close),'2027-01-04');
  }
});
test('next-year dates alone, unrelated sources and incomplete receipts do not extend coverage',()=>{
  const now=new Date('2027-01-01T00:00:00+08:00');
  for(const nextYearEvidence of [undefined, {...extension,twse:null}, {...extension,tpex:null},
    {...extension,tpex:{...extension.tpex,sourceSha256:''}},
    {...extension,twse:{...extension.twse,source:'https://example.com/'}},
    {...extension,expectedFirst:'2027-01-01'}, {...extension,end:'2027-01-04'}]){
    const fixture={...index,tradingCalendar:{...cal,nextYearEvidence}};
    assert.throws(()=>scan(fixture.tradingCalendar,now),/交易日曆/);
    assert.throws(()=>expectedSession(fixture,now),/CALENDAR_INVALID/);
    for(const reader of [expectedStatusDate,currentCompletedDate,latestQuantSession])
      assert.equal(reader(fixture,now),null);
  }
  assert.equal(calendarCovers(cal,'2027-01-06'),false);
  assert.equal(calendarCovers(cal,'2027-02-01'),false);
  assert.equal(calendarCovers({...cal,verified:false},'2027-01-01'),false);
  assert.equal(calendarCovers({...cal,dates:[...cal.dates,'2027-01-04']},'2027-01-01'),false);
});
