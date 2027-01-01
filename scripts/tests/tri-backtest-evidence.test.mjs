import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {loadTriEvidence} from '../tri-backtest-evidence.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sessions = ['03','04','07','08','09','10','11','14','15','16','17','18','21','22','23','24','28','29','30','31'].map(d=>'2026-12-'+d);
const date = sessions.at(-1), nextDate='2027-01-04', snapshotHash=hash('verified market');
const now = new Date('2027-01-04T09:00:00+08:00');
const officialEvidence = sessions.flatMap(d=>['TWSE','TPEX'].map(market=>({
  date:d,market,sha256:hash(market+d),retrievedAt:d+'T15:00:00+08:00',
  url:market==='TWSE'?'https://www.twse.com.tw/rwd/zh/fund/T86?date='+d.replaceAll('-','')+'&selectType=ALL&response=json':
    'https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date='+encodeURIComponent(d.replaceAll('-','/'))+'&id=&response=json'
})));
const stock={n:'甲公司',market:'TWSE',s:sessions.map(d=>[d,1.125,-0.25,0.125,1,0]),f1:1.125,t1:-0.25,d1:0.125,tot1:1,
  f5:5.625,t5:-1.25,d5:0.625,tot5:5};
const fund={market:'TWSE',quarterBasis:'SINGLE',quarter:'2026-Q3',operatingMarginPct:0,operatingMarginYoyPp:-1,
  revenueMonth:'2026-11',revenue3mYoYPct:2.3};

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(),'tri-evidence-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  async function put(file,value) {
    const dest=join(root,'data',file);
    await mkdir(dirname(dest),{recursive:true});
    await writeFile(dest,typeof value==='string'?value:JSON.stringify(value));
  }
  const read=overrides=>loadTriEvidence({root,date,nextDate,sessions,snapshotHash,now,...overrides});
  const writeFund=(day,rows,patch={})=>put('fundamental-check/archive/'+day+'.json',
    {schema:'FUNDAMENTAL_CHECK_V953',asOf:day,rows,...patch});
  const prior='2026-12-24';
  await put('fundamental-check/archive-index.json',{schema:'FUNDAMENTAL_CHECK_ARCHIVE_V1',dates:[prior,nextDate]});
  await writeFund(prior,{1101:fund});
  await writeFund(nextDate,{1101:{...fund,revenue3mYoYPct:199}});
  async function writeChips({id='a',generatedAt=date+'T18:00:00+08:00',stocks={1101:stock},receipt={},body={}}={}) {
    const releaseId=id.repeat(20),path='releases/'+releaseId+'/stocks-latest.json';
    const base={tradeDate:date,sourceSnapshotHash:snapshotHash,releaseId,productionReady:true};
    const raw=JSON.stringify({...base,schema:'V930_CHIPS_STOCKS_V1',dates:sessions,completeCohortCount:Object.keys(stocks).length,stocks,...body});
    await put('chips/'+path,raw);
    await put('chips/archive/'+date+'/'+releaseId+'.json',{...base,schema:'V930_CHIPS_MANIFEST_V1',verified:true,releaseApproved:true,
      complete20DayCohort:Object.keys(stocks).length,generatedAt,officialEvidence,historyDates:sessions,sourceDates:sessions,
      files:{stocks:{path,sha256:hash(raw),bytes:Buffer.byteLength(raw)}},...receipt});
    return path;
  }
  return {read,put,writeFund,writeChips,prior};
}

test('selects the last verified release before 08:30, including holidays, without using later fundamentals',async t=>{
  const {read,writeChips,prior}=await fixture(t);
  await writeChips();
  await writeChips({id:'b',generatedAt:nextDate+'T08:29:59+08:00'});
  await writeChips({id:'c',generatedAt:nextDate+'T08:30:00+08:00'});
  const x=await read();
  assert.equal(x.ok,true);
  assert.equal(x.chipId,'b'.repeat(20));
  assert.equal(x.fundAsOf,prior);
  assert.equal(x.records['1101'].revenue3mYoYPct,2.3);
  assert.equal(x.records['1101'].operatingMarginPct,0);
  assert.equal(x.records['1101'].foreignLots,1.125);
  assert.equal(x.records['1101'].total5Lots,5);
  assert.equal((await read({now:new Date(date+'T19:00:00+08:00')})).chipId,'a'.repeat(20));
  for(const key of ['chipSha256','chipManifestSha256','fundSha256']) assert.match(x[key],/^[a-f0-9]{64}$/);
});

test('late-only data, missing archives and incomplete trading calendars never become observations',async t=>{
  const {read,writeChips}=await fixture(t);
  assert.match((await read()).reason,/缺少當日法人/);
  await writeChips({generatedAt:nextDate+'T08:30:00+08:00'});
  assert.match((await read()).reason,/08:30/);
  for(const args of [{sessions:sessions.slice(1)},{sessions:[...sessions,date]},{nextDate:date},{now:new Date('bad')},{snapshotHash:'abc'}])
    assert.equal((await read(args)).ok,false);
});

test('cross-checks archive hash, exchange receipts, coverage and public payload identity',async t=>{
  const {writeChips,read,put}=await fixture(t);
  const rawPath=await writeChips();
  await put('chips/'+rawPath,'{}');
  assert.match((await read()).reason,/指紋/);
  for(const override of [
    {receipt:{verified:false}}, {receipt:{sourceSnapshotHash:hash('other day')}},
    {body:{tradeDate:'2026-12-30'}},{body:{releaseId:'e'.repeat(20)}},
    {body:{completeCohortCount:2}}, {body:{dates:sessions.slice(1)}},
    {receipt:{officialEvidence:officialEvidence.with(-1,officialEvidence.at(-2))}},
    {receipt:{officialEvidence:officialEvidence.with(-1,{...officialEvidence.at(-1),url:'https://example.org'})}},
    {receipt:{officialEvidence:officialEvidence.with(-1,{...officialEvidence.at(-1),retrievedAt:nextDate+'T11:00:00Z'})}},
  ]){
    await writeChips(override);
    assert.equal((await read()).ok,false);
  }
});

test('incomplete records are excluded individually without inferring missing values or using a rolling fallback',async t=>{
  const {read,writeChips,writeFund,prior}=await fixture(t);
  await writeChips({stocks:{1101:stock,1102:{...stock,tot5:0},1103:stock,1104:stock,1105:stock,1106:stock,1107:stock}});
  await writeFund(prior,{1101:fund,1102:fund,1103:{...fund,quarterBasis:'YTD'},1104:{...fund,market:'TPEX'},
    1105:{...fund,quarter:'2026-Q4'},1106:{...fund,operatingMarginYoyPp:null},1107:{...fund,revenueMonth:'2026-12'}});
  assert.deepEqual(Object.keys((await read()).records),['1101']);
  await writeFund(prior,{1101:fund},{asOf:nextDate});
  assert.equal((await read()).ok,false);
});
