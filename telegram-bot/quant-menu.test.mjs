import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {LIQUIDITY_V957} from '../strategy-liquidity-v957.mjs';
import {parse, response, callbackCommand, keyboardFor} from './core.mjs';

const now = new Date('2026-12-24T12:00:00Z');
const date='2026-12-24', sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const rows=['2330','6488'].map((code,i)=>({code,market:i?'TPEX':'TWSE',name:'測試',quoteDate:'20261224',close:200,open:199,high:201,low:198,volume:2000000,volumeUnit:'shares',tradeValueSource:'OFFICIAL_REPORTED',officialTradeValue:300000000}));
const core={tradeDate:'20261224',tradeDateIso:date,marketCoverageReady:true,rows,counts:{totalRows:2}},hash=sha(core);
const market={...core,contentSha256:hash,exclusionStatus:{ready:false,date}};
const manifest={verified:true,date,snapshotContentSha256:hash,universe:2};
const pass={status:'PASS',pass:true,policy:LIQUIDITY_V957.version,reasons:[],metrics:{todayLots:2000,prior5AverageLots:1500,turnoverNTD:300000000}};
const payload={schema:LIQUIDITY_V957.version,date,snapshotHash:hash,historyManifestHash:sha(manifest),policy:LIQUIDITY_V957,breakoutReviewPolicy:'POSTCLOSE_BREAKOUT_REVIEW_V958',universe:2,
  counts:{swing:{PASS:2,FAIL:0,DATA:0},daytrade:{PASS:2,FAIL:0,DATA:0}},
  records:Object.fromEntries(rows.map(q=>[q.code,{code:q.code,market:q.market,swing:pass,daytrade:pass,historySha256:'a'.repeat(64),breakoutReviewV958:{policy:'POSTCLOSE_BREAKOUT_REVIEW_V958',status:'CLEAR',reasons:[],warnings:[]}}]))};
const fixtures = {
  'index/TAIEX':{symbol:'TAIEX',completed:true,closeDate:date,tradingCalendar:{coverageYear:2026,verified:true,dates:[date]}},
  'market/research-calendar':{verified:true,sourceSnapshotDate:date,sourceSnapshotHash:hash,dates:[date]},
  'market/latest':market,'research/manifest':manifest,'strategy-liquidity/latest':{...payload,contentSha256:sha(payload)}
};
const run=(cmd,report)=>response(parse(cmd),async url=>{
  const name = new URL(url).pathname.split('/data/')[1].replace(/\.json$/,'');
  return Response.json(fixtures[name] || {asOf:date,marketSha256:hash,...report});
},now);
test('manual query shortcuts, stock prompt and navigation are recognized callbacks',async()=>{
  for(const text of ['/s11','/bb@bot','/strategy 11','橫盤蓄勢']) assert.deepEqual(parse(text),{type:'strategy',number:11});
  for(const text of ['/s12','/flag','/strategy@bot 12','高檔旗形']) assert.deepEqual(parse(text),{type:'strategy',number:12});
  assert.equal(parse('/lowbase').number,5);
 const main=keyboardFor(parse('/start')).inline_keyboard.flat();
 assert.ok(main.some(b=>b.callback_data==='/s5'&&b.text.includes('（多-起漲）')));
 assert.ok(main.some(b=>b.callback_data==='/bb'&&b.text.includes('（多-起漲）')));
  assert.equal(parse('/stock 台積電').name,'台積電');
  assert.match(await response(parse('/stock')),/2330/);
  for(const cmd of ['/perf','/s11','/stock 2330','/daily']){
    const row=keyboardFor(parse(cmd)).inline_keyboard.at(-1);
    assert.deepEqual(row.map(b=>callbackCommand(b.callback_data)),['/start','/stock']);
  }
  assert.equal(callbackCommand('/stock ../../x'),null);
});

test('quant replies bind to the exact session, enforce counts and disclose partial markets',async()=>{
  const data={schema:'BOLLINGER_SQUEEZE_V1',universe:2,evaluated:1,complete:false,totalQualified:0,candidates:[]};
  assert.match(await run('/bb',data),/1\/2 檔｜部分市場/);
  assert.match(await run('/bb',data),/橫盤蓄勢（多-起漲）/);
  for(const patch of [{asOf:'2026-12-23'},{marketSha256:'b'.repeat(64)},{totalQualified:1},{evaluated:0}])
    assert.match(await run('/bb',{...data,...patch}),/尚未核驗/);
  assert.match(await run('/flag',{...data,schema:'HIGH_FLAG_RELAY_V1'}),/12｜強勢休息/);
});
test('missing warning evidence never becomes an all-clear, and missing returns are not zeros',async()=>{
  const report={schema:'STRATEGY_CONSENSUS_V1',activeStrategies:[{name:'3｜強勢飆股'},{name:'12｜高檔旗形'}],redFlagCheckReady:false,
    totalMatches:1,candidates:[{code:'2330',name:'台積電',market:'TWSE',close:200,hitCount:2,strategies:['3｜強勢飆股','12｜高檔旗形']}]};
  const result=await run('/consensus',report);
  assert.match(result,/官方異常警示尚未核驗/);
  assert.match(result,/資料待核 1/);
  assert.doesNotMatch(result,/無異常/);
  const perf={schema:'STRATEGY_PERF_5D_V1',entryBasis:'NEXT_OPEN',strategies:[{name:'測試',horizons:{t5:{samples:3,winRate:0}}}]};
  assert.match(await run('/perf',perf),/0%（3） ／ 累積中 ／ 累積中/);
  assert.match(await run('/perf',{...perf,asOf:'2026-12-23'}),/尚未核驗/);
});
