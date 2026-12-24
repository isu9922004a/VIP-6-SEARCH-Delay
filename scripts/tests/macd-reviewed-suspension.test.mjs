import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reviewedSuspension,reviewedDelisting} from '../collect-enhanced-macd-v923.mjs';
const {notices}=JSON.parse(await readFile(new URL('../../config/verified-stock-trading-suspensions.json',import.meta.url)));
test('reviewed exchange suspension only applies to the matching market, stock and dates and cannot override a published quote',()=>{
 const x={market:'TWSE',code:'2431',date:'2026-12-03'};
 assert.equal(reviewedSuspension(notices,x)?.notice,'臺證上一字第1150023254號');
 for(const patch of [{date:'2026-12-02'},{date:'2026-12-14'},{market:'TPEX'},{code:'2432'},{officialQuote:{}},{archivedBar:{close:7.91}}])
  assert.equal(reviewedSuspension(notices,{...x,...patch}),null);
 assert.equal(reviewedSuspension([...notices,...notices],x),null);
});

test('December capital-reduction suspensions preserve date and quote guards',()=>{
  for(const [code,resume] of [['6108','2026-12-18'],['6141','2026-12-21']]){
    const ctx={market:'TWSE',code,date:'2026-12-10'};
    assert.equal(reviewedSuspension(notices,ctx)?.resume,resume);
    assert.equal(reviewedSuspension(notices,{...ctx,date:'2026-12-09'}),null);
    assert.equal(reviewedSuspension(notices,{...ctx,date:resume}),null);
    assert.equal(reviewedSuspension(notices,{...ctx,market:'TPEX'}),null);
    assert.equal(reviewedSuspension(notices,{...ctx,officialQuote:{}}),null);
    assert.equal(reviewedSuspension(notices,{...ctx,archivedBar:{}}),null);
    const row=notices.find(r=>r.code===code);
    assert.equal(reviewedSuspension([row,row],ctx),null);
    assert.equal(reviewedSuspension([{...row,notice:'unverified'}],ctx),null);
  }
});

test('delisting only excludes exact officially verified retired security without a current quote',()=>{
  const x={market:'TWSE',code:'2314',date:'2026-12-21',snapshotHasQuote:false,company:{name:'台揚',listingDate:'2001-01-01'}};
  assert.equal(reviewedDelisting(notices,x)?.notice,'臺證上一字第1151804609號');
  for(const patch of [{date:'2026-12-18'},{code:'2315'},{market:'TPEX'},{officialQuote:{}},{archivedBar:{}},{snapshotHasQuote:true},{snapshotHasQuote:undefined},{company:{name:'台揚',listingDate:'2026-12-21'}},{company:{name:'不同公司',listingDate:'2001-01-01'}}])assert.equal(reviewedDelisting(notices,{...x,...patch}),null);
  assert.equal(reviewedDelisting([...notices,...notices],x),null);
  const row=notices.find(r=>r.kind==='DELISTED');assert.equal(reviewedDelisting([{...row,source:'https://example.com/notice'}],x),null);
});

test('official pre-delisting suspension is verified only from the announced stop date, never from missing quotes alone',()=>{
  const ctx={market:'TWSE',code:'6674',date:'2026-12-24',snapshotHasQuote:false,company:{name:'鋐寶科技',listingDate:'2018-11-28'}};
  const notice=notices.find(r=>r.code==='6674');
  assert.equal(reviewedDelisting(notices,ctx)?.notice,'臺證上一字第1151804703號');
  for(const date of ['2026-12-23','2026-12-31','2027-01-04'])assert.equal(reviewedDelisting(notices,{...ctx,date}),notice);
  for(const patch of [{date:'2026-12-22'},{market:'TPEX'},{code:'6675'},{snapshotHasQuote:true},{snapshotHasQuote:undefined},{officialQuote:{}},{archivedBar:{}},{company:{name:'不同公司',listingDate:'2018-11-28'}},{company:{name:'鋐寶科技',listingDate:'2026-12-23'}}])assert.equal(reviewedDelisting(notices,{...ctx,...patch}),null);
  for(const patch of [{suspendStart:'2026-12-31'},{suspendStart:'2026-11-29'},{suspendStart:'2026-02-30'},{suspendStart:undefined},{source:'https://example.com/notice'}])assert.equal(reviewedDelisting([{...notice,...patch}],ctx),null);
  assert.equal(reviewedDelisting([notice,notice],ctx),null);
});
