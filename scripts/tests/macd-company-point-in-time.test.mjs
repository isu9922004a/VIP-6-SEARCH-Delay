import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {validateCompanyPointInTime,captureCompanyPointInTime,withinCollectionWindow} from '../collect-enhanced-macd-v923.mjs';
import {SOURCES} from '../update-market-snapshot.mjs';

const date='2026-12-18';
const opts={
  date,snapshot:{tradeDateIso:date,marketCoverageReady:true,contentSha256:'a'.repeat(64),
     rows:[{market:'TWSE',code:'1000'},{market:'TPEX',code:'3000'}]}
};
const makeBody=(market,report='1151218',mutate=value=>value)=>Buffer.from(JSON.stringify(
  Array.from({length:market==='TWSE'?800:600},(_,i)=>mutate(market==='TWSE'?{
    公司代號:String(1000+i),公司簡稱:'上市測試',出表日期:report,上市日期:'1100105',實收資本額:'100000000',產業別:'21'
  }:{
    SecuritiesCompanyCode:String(3000+i),CompanyAbbreviation:'上櫃測試',Date:report,DateOfListing:'1100105',
    'Paidin.Capital.NTDollars':'100000000',SecuritiesIndustryCode:'21'
  },i))
));
const put=(entry,bytes)=>{
  entry.body=bytes.toString('base64');
  entry.receipt.sha256=createHash('sha256').update(bytes).digest('hex');
};
function fixture() {
  return {date,schema:'MACD_COMPANY_POINT_IN_TIME_V1',feeds:['TWSE','TPEX'].map(market=>{
    const entry={market,receipt:{source:market==='TWSE'?SOURCES.twseCompanies:SOURCES.tpexCompanies,
      status:200,retrievedAt:date+'T10:35:00.000Z'}};
    put(entry,makeBody(market));return entry;
  })};
}
test('restores raw, same-day company metadata for the complete official quote scope',()=>{
  const data=validateCompanyPointInTime(fixture(),opts);
  assert.equal(data.TWSE.companies.size,800);
  assert.equal(data.TPEX.companies.size,600);
  assert.equal(data.TPEX.companies.get('3000').capital,100000000);
  assert.equal(data.TWSE.receipt.replay.type,'same-session-official-body');
  assert.equal(data.TWSE.companies.get('1000').firstSessionVerified,undefined);
});
test('rejects broken raw digest, missing/foreign receipt and wrong timestamp',()=>{
  for(const mutate of [
    x=>x.feeds[0].body='W10=',
    x=>x.feeds[0].receipt.source='https://example.com',
    x=>x.feeds.pop(),
    x=>x.feeds[0].receipt.retrievedAt='2026-12-19T01:00:00Z',
    x=>x.feeds[0].receipt.retrievedAt='2026-12-18T09:34:59Z',
  ]){
    const invalid=fixture();mutate(invalid);
    assert.throws(()=>validateCompanyPointInTime(invalid,opts),/交易日或快照無效|來源收據無效|指紋不符/);
  }
});
test('rejects newer official company reports even with a correct raw digest',()=>{
  const invalid=fixture();put(invalid.feeds[1],makeBody('TPEX','1151219'));
  assert.throws(()=>validateCompanyPointInTime(invalid,opts),/出表日期/);
});
test('rejects bad company fields, duplicate codes, future listing in the current universe and missing coverage',()=>{
  for(const patches of [
    {實收資本額:''},{上市日期:'1151219'},{公司代號:'1001'}
  ]){
    const invalid=fixture();put(invalid.feeds[0],makeBody('TWSE','1151218',(v,i)=>i===0?{...v,...patches}:v));
    assert.throws(()=>validateCompanyPointInTime(invalid,opts),/封存欄位|缺同日涵蓋|重複/);
  }
  assert.throws(()=>validateCompanyPointInTime(fixture(),{...opts,
    snapshot:{...opts.snapshot,rows:[{market:'TWSE',code:'9942'}]}}),/缺同日涵蓋/);
});
test('never captures on a nontrading day or before completed-session window',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'macd-company-test-'));
  const marketCalendar={ready:true,source:SOURCES.twseHolidaySchedule,closures:[],specialTradingDates:[]};
  try {
    const dir=path.join(root,'data/market');
    await mkdir(dir,{recursive:true});
    await writeFile(path.join(dir,'latest.json'),JSON.stringify({...opts.snapshot,marketCalendar}));
    const never=()=>{assert.fail('official requests must not run before the window or on a closed day');};
    assert.equal(await captureCompanyPointInTime(root,path.join(root,'company.json'),never,new Date(date+'T09:00:00Z')),false);
    assert.equal(await captureCompanyPointInTime(root,path.join(root,'company.json'),never,new Date('2026-12-19T10:35:00Z')),false);
    assert.equal(withinCollectionWindow(date,new Date('2026-12-21T02:00:00Z'),marketCalendar),false);
    assert.equal(withinCollectionWindow(date,new Date('2026-12-23T01:00:00Z'),marketCalendar),false);
  } finally {await rm(root,{recursive:true,force:true});}
});