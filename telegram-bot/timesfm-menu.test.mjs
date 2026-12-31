import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,response,keyboardFor,commands,callbackCommand,help} from './core.mjs';
import {formatForecast} from './timesfm-menu.mjs';
import {readFile} from 'node:fs/promises';
// The integration test reads rolling official files. Match their session, not a fixed weekend.
const {closeDate}=JSON.parse(await readFile(new URL('../data/index/TAIEX.json',import.meta.url),'utf8'));
const now=new Date(closeDate+'T22:00:00+08:00');
test('optional route, command and single dedicated button',async()=>{
 assert.deepEqual(parse('/forecast'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('/forecast@some_bot ２３８５'),{type:'forecast',code:'2385'});
 assert.deepEqual(parse('/forecast TAIEX'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('/forecast 中磊'),{type:'forecast',name:'中磊'});
 assert.deepEqual(parse('雙AI預測 中磊'),{type:'forecast',name:'中磊'});
 assert.deepEqual(parse('双AI預測 中磊'),{type:'forecast',name:'中磊'});
 assert.deepEqual(parse('三 AI 走勢預測 中磊'),{type:'forecast',name:'中磊'});
 assert.deepEqual(parse('三AI預測'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('/forecast 台積電'),{type:'forecast',name:'台積電'});
 assert.deepEqual(parse('/forecast 大盤'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('/forecast ../../'),{type:'forecast_help'});
 assert.deepEqual(parse('雙 AI 走勢預測'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('2385'),{type:'stock',code:'2385'});
 assert.equal(commands.filter(c=>c.command==='forecast').length,1);
 const rows=keyboardFor(parse('/start')).inline_keyboard.filter(r=>r.some(b=>b.callback_data==='/forecast'));
 assert.deepEqual(rows,[[{text:'📈 三 AI 走勢預測',callback_data:'/forecast'}]]);
 assert.equal(callbackCommand('/forecast'),'/forecast');
 assert.equal(callbackCommand('/forecast 5388'),'/forecast 5388');
 assert.equal(callbackCommand('/forecast ../../'),null);
 assert.ok(keyboardFor({type:'stock',code:'5388',briefCode:'5388'}).inline_keyboard.flat().some(b=>b.text==='📈 三 AI 走勢預測'&&b.callback_data==='/forecast 5388'));
 assert.ok(keyboardFor({type:'stock_name',name:'中磊',briefCode:'5388'}).inline_keyboard.flat().some(b=>b.callback_data==='/forecast 5388'));
 assert.ok(!keyboardFor({type:'stock_name',name:'不存在'}).inline_keyboard.flat().some(b=>/^\/forecast \d{4}$/.test(b.callback_data||'')));
 assert.match(help,/\/forecast 2385/);
 assert.match(await response(parse('/forecast bad'),()=>{throw Error('unexpected fetch')},now),/\/forecast 2385/);
});
test('actual archived source, missing model not fabricated; only bounded command reads',async()=>{
 const paths=[];
 const fetcher=async url=>{
  const p=new URL(url).pathname.split('/VIP-6-SEARCH-Delay/')[1];paths.push(p);
  if(p.startsWith('data/timesfm/'))return new Response('',{status:404});
  try{return new Response(await readFile(new URL('../'+p,import.meta.url)));}catch{return new Response('',{status:404});}
 };
 const result=await response(parse('/forecast 2385'),fetcher,now);
 assert.match(result,/2385.*三 AI 走勢預測/);
 assert.match(result,/暫不列價|暫不預測/);
 assert.doesNotMatch(result,/中間值 [0-9]/);
 assert.ok(paths.includes('data/timesfm/receipts/2385.json'));
 assert.ok(paths.every(p=>!p.startsWith('data/kronos-future/')));
 assert.ok(paths.length<=8); // optional opening manifest and one bounded shard
 const named=await response(parse('/forecast 群光'),fetcher,now);
 assert.equal(named,result);
 const unmatched=await response(parse('/forecast 不存在的公司'),fetcher,now);
 assert.match(unmatched,/找不到唯一符合/);
 const previous=paths.length;
 await response(parse('/help'),fetcher,now);
 assert.equal(paths.length,previous);
});
test('old date cannot display second model, and does not fetch a receipt',async()=>{
 const paths=[];
 const fetcher=async url=>{
  const p=new URL(url).pathname.split('/VIP-6-SEARCH-Delay/')[1];paths.push(p);
  try{return new Response(await readFile(new URL('../'+p,import.meta.url)));}catch{return new Response('',{status:404});}
 };
 const result=await response(parse('/forecast'),fetcher,new Date('2026-12-28T08:00:00Z'));
 assert.match(result,/2026-12-28/); assert.match(result,/暫不列價/);
 assert.equal(paths.length,1);
});

test('beginner forecast explains direction, percentages and model verification without inventing prices',()=>{
 const horizons=[
  {horizon:1,date:'2026-12-28',p10:95.25,median:97.22,p90:99.48},
  {horizon:3,date:'2026-12-30',p10:94.38,median:97.52,p90:101.27},
  {horizon:5,date:'2027-01-04',p10:93.96,median:97.94,p90:103.26},
  {horizon:20,date:'2027-01-25',p10:95.64,median:102.43,p90:111.42}
 ];
 const opts={code:'2385',date:'2026-12-24',close:97,name:'群光'};
 const targetDates=Array.from({length:20},(_,i)=>new Date(Date.UTC(2026,11,28+i)).toISOString().slice(0,10));
 targetDates[0]=horizons[0].date;targetDates[2]=horizons[1].date;targetDates[4]=horizons[2].date;targetDates[19]=horizons[3].date;
 const source={state:'READY',lookback:131,horizons,currentClose:97,historySignature:'01234567',inputStart:'2026-06-12',inputEnd:'2026-12-24',artifactSha256:'a'.repeat(64),targetDates};
 const one=formatForecast(source,opts);
 assert.match(one,/AI 白話總結[\s\S]*下一個交易日：TimesFM 預估接近持平/);
 assert.match(one,/97\.22 元（\+0\.23%，接近持平）/);
 assert.match(one,/97\.52 元（\+0\.54%，小幅偏漲）/);
 assert.match(one,/102\.43 元（\+5\.60%，偏漲）/);
 assert.match(one,/1\/3 套/);assert.doesNotMatch(one,/・Kronos：/);assert.doesNotMatch(one,/・Chronos-3 Mini：/);
 const short=formatForecast({...source,lookback:60},opts);assert.match(short,/只有 60 個交易日，Kronos 至少需要63個/);
 const paired={...source,kronos:{sameWindow:true,lookback:131,horizons:horizons.map((h,i)=>({...h,median:i?98:94,p10:90,p90:104}))}};
 const dual=formatForecast(paired,opts);
 assert.match(dual,/下一個交易日：TimesFM 接近持平，Kronos 偏跌；兩套AI方向不一致/);
 assert.match(dual,/Kronos：94 元（-3\.09%，偏跌）/);
 assert.match(dual,/2\/3 套/);
 assert.match(dual,/AI 預估偏漲，不代表現在就可以買/);
 assert.match(dual,/區間不是保證行情、停損價或獲利目標/);
 assert.ok(dual.length<2000);
 const third={...source,state:'READY',sameWindow:true,timesfmSha256:source.artifactSha256,lookback:131,horizons:horizons.map((h,i)=>({...h,median:i?99:100,p10:90,p90:110}))};
 const triple=formatForecast(paired,opts,third);
 assert.match(triple,/3\/3 套/);assert.match(triple,/Chronos-3 Mini：100 元（\+3\.09%，偏漲）/);assert.match(triple,/三套AI方向不一致/);assert.ok(triple.length<2200);
 const two=formatForecast(source,opts,third);assert.match(two,/2\/3 套/);assert.match(two,/Chronos-3 Mini：100 元/);assert.doesNotMatch(two,/・Kronos：/);
 const stale=formatForecast(paired,opts,{...third,state:'PENDING'});assert.match(stale,/2\/3 套/);assert.doesNotMatch(stale,/・Chronos-3 Mini：/);
 const pending=formatForecast({state:'PENDING',reason:'EX_RIGHTS'},opts);
 assert.match(pending,/目前還不能提供已核對的預估收盤價/);
 assert.match(pending,/除權息/);assert.match(pending,/0\/3 套/);
 assert.doesNotMatch(pending,/97\.22/);
});
