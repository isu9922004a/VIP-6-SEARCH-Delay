import test from 'node:test';
import assert from 'node:assert/strict';
import {parse, response, callbackCommand, keyboardFor} from './core.mjs';

const now = new Date('2026-12-24T12:00:00Z');
const date = '2026-12-24', hash = 'a'.repeat(64);
const fixtures = {
  'index/TAIEX':{symbol:'TAIEX',completed:true,closeDate:date,tradingCalendar:{coverageYear:2026,verified:true,dates:[date]}},
  'market/research-calendar':{verified:true,sourceSnapshotDate:date,sourceSnapshotHash:hash,dates:[date]}
};
const run=(cmd,report)=>response(parse(cmd),async url=>{
  const name = new URL(url).pathname.split('/data/')[1].replace(/\.json$/,'');
  return Response.json(fixtures[name] || {asOf:date,marketSha256:hash,...report});
},now);
test('manual query shortcuts, stock prompt and navigation are recognized callbacks',async()=>{
  for(const text of ['/s11','/bb@bot','/strategy 11','橫盤蓄勢']) assert.deepEqual(parse(text),{type:'strategy',number:11});
  for(const text of ['/s12','/flag','/strategy@bot 12','高檔旗形']) assert.deepEqual(parse(text),{type:'strategy',number:12});
  assert.equal(parse('/lowbase').number,5);
  assert.equal(parse('/stock 台積電').name,'台積電');
  assert.match(await response(parse('/stock')),/2330/);
  for(const cmd of ['/perf','/s11','/stock 2330','/daily']){
    const row=keyboardFor(parse(cmd)).inline_keyboard.at(-1);
    assert.deepEqual(row.map(b=>callbackCommand(b.callback_data)),['/start','/stock']);
  }
  assert.equal(callbackCommand('/stock ../../x'),null);
});

test('quant replies bind to the exact session, enforce counts and disclose partial markets',async()=>{
  const data={schema:'BOLLINGER_SQUEEZE_V1',universe:100,evaluated:90,complete:false,totalQualified:0,candidates:[]};
  assert.match(await run('/bb',data),/90\/100 檔｜部分市場/);
  for(const patch of [{asOf:'2026-12-23'},{marketSha256:'b'.repeat(64)},{totalQualified:1},{evaluated:0}])
    assert.match(await run('/bb',{...data,...patch}),/尚未核驗/);
  assert.match(await run('/flag',{...data,schema:'HIGH_FLAG_RELAY_V1'}),/12｜強勢休息/);
});
test('missing warning evidence never becomes an all-clear, and missing returns are not zeros',async()=>{
  const report={schema:'STRATEGY_CONSENSUS_V1',activeStrategies:[{},{}],redFlagCheckReady:false,
    totalMatches:1,candidates:[{code:'2330',name:'台積電',close:200,hitCount:2}]};
  const result=await run('/consensus',report);
  assert.match(result,/官方異常警示尚未核驗/);
  assert.doesNotMatch(result,/無異常/);
  const perf={schema:'STRATEGY_PERF_5D_V1',entryBasis:'NEXT_OPEN',strategies:[{name:'測試',horizons:{t5:{samples:3,winRate:0}}}]};
  assert.match(await run('/perf',perf),/0%（3） ／ 累積中 ／ 累積中/);
  assert.match(await run('/perf',{...perf,asOf:'2026-12-23'}),/尚未核驗/);
});
