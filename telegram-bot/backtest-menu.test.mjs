import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {TRI_PATH,SCHEMA,compareStrategies,tradeReturns} from '../tri-backtest.mjs';
import {parse,response,commands,help,keyboardFor,callbackCommand} from './core.mjs';
import {backtestCallback,backtestHelp,backtestKeyboard,backtestReply} from './backtest-menu.mjs';
import {htmlChunks} from './transport-v930.mjs';
import {authorizedUpdate} from './worker.mjs';

const now=new Date('2026-12-21T19:00:00+08:00');
const sessions=['2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-21','2026-12-22'];
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const payloadDate=sessions[4];
function fixture(empty=false){
 const calendar={verified:true,coverageYear:'2026',dates:sessions};
 const market={tradeDateIso:payloadDate,marketCoverageReady:true};
 const files={
  'data/index/TAIEX.json':{symbol:'TAIEX',closeDate:payloadDate,completed:true,tradingCalendar:calendar},
  'data/market/latest.json':{...market,generatedAt:payloadDate+'T16:00:00+08:00',contentSha256:sha(market)}
 };
 const rows=[];
 for(let i=0;i<4;i++){
  for(const code of ['2385','1234','3456','5678']){
   const exit=i===3?101.2:104;
   // The final day closes above the previous close but loses after costs.
   rows.push({date:sessions[i],nextDate:sessions[i+1],name:'測試<股>&甲',code,market:'TWSE',close:100,
    fundAsOf:sessions[0],revenueMonth:'2026-11',revenue3mYoYPct:9.8,quarter:'2026-Q3',operatingMarginPct:10.3,operatingMarginYoyPp:-2.41,
    foreignLots:100,trustLots:30,dealerLots:-20,totalLots:110,total5Lots:260,low:98.8,ma5:99,ma20:98,prevMa20:97,priorHigh:102,volumeRatio:0.8,
    state:'settled',open:101,high:104,exit,...tradeReturns(101,exit,100)});
  }
 }
 const {open,high,exit,grossPct,redChangePct,netPct,...base}=rows[0];
 const pending={...base,date:sessions[4],nextDate:sessions[5],state:'pending',reason:'等收盤'};
 const skipped={...base,code:'9898',state:'skipped',reason:'開高達 3%'};
 const groups=empty?{a:[],b:[],c:[]}:{a:[...rows,pending,skipped],b:[rows[0],pending],c:[]};
 const body={schema:SCHEMA,start:sessions[0],date:payloadDate,generatedAt:payloadDate+'T18:00:00+08:00',
  sources:sessions.slice(0,5).map(date=>({date,sha256:sha(date),snapshotHash:sha(market),settlementHash:sha(date)})),
  missing:[],snapshotHash:sha(market),splitDate:sessions[3],...compareStrategies(groups,sessions[3])};
 files[TRI_PATH]={...body,contentSha256:sha(body)};
 const reads=[];
 return {files,reads,readText:async p=>{reads.push(p);return JSON.stringify(files[p]);}};
}

test('backtest is a separate strict route with inline navigation and a stock-specific shortcut',async()=>{
 assert.deepEqual(parse('/backtest'),{type:'backtest',page:1});
 assert.deepEqual(parse('/backtest@StoneBot Ｂ 2'),{type:'backtest',strategy:'b',page:2});
 assert.deepEqual(parse('策略回測 ２３８５'),{type:'backtest',code:'2385',page:1});
 assert.deepEqual(parse('三面策略回測（多）'),{type:'backtest',page:1});
 assert.deepEqual(parse('/perf'),{type:'perf'});
 assert.equal(parse('/changes').type,'changes');
 assert.equal(commands.filter(c=>c.command==='backtest').length,1);
 assert.ok(help.includes(backtestHelp));
 assert.equal(keyboardFor(parse('/start')).inline_keyboard.flat().filter(b=>b.callback_data==='/backtest').length,1);
 assert.ok(keyboardFor(parse('/start')).inline_keyboard.flat().some(b=>b.text==='📊 三面策略回測（多）'));
 const stock={type:'stock',briefCode:'2385'},kb=keyboardFor(stock);
 assert.ok(kb.inline_keyboard.flat().some(b=>b.callback_data==='/backtest 2385'));
 assert.equal(backtestKeyboard(stock,kb),kb);
 for(const text of ['/backtest 2385 0','/backtest d','/backtest 12345','/backtest a 10000','/backtest ../abc','/backtest\n/subscribe']){
  assert.equal(parse(text).type,'backtest_help');
  assert.equal(callbackCommand(text),null);
 }
 assert.equal(backtestCallback('/backtest@StoneBot a'),false);
 let calls=0;
 assert.equal(await response(parse('/backtest x'),()=>{calls++},now),backtestHelp);
 assert.equal(calls,0);
 const cb={id:'test',from:{id:123},message:{chat:{id:123,type:'private'}},data:'/backtest c'};
 assert.equal(authorizedUpdate({update_id:1,callback_query:cb},{TELEGRAM_CHAT_IDS:'123'}).text,'/backtest c');
 assert.equal(authorizedUpdate({update_id:1,callback_query:{...cb,data:'/backtest c 0'}},{TELEGRAM_CHAT_IDS:'123'}),null);
});

test('overview compares net wins only, separates the later period and does not invent a winner',async()=>{
 const {readText,reads}=fixture();
 const cmd=parse('/backtest');
 const output=await response(cmd,()=>assert.fail('must prefer fresh reader'),now,async url=>Response.json(JSON.parse(await readText(new URL(url).pathname.split('/VIP-6-SEARCH-Delay/')[1]))));
 assert.equal(reads.length,3);
 assert.ok(keyboardFor(cmd).inline_keyboard.flat().some(b=>b.callback_data==='/backtest 1234'));
 assert.match(output,/前段暫領先｜A 順勢站穩（多）/);
 assert.match(output,/B 量縮回測（多）/);
 assert.match(output,/C 帶量突破（多）/);
 assert.ok(keyboardFor(cmd).inline_keyboard.flat().some(b=>b.text==='B 量縮回測（多）'));
 assert.match(output,/後段 0 勝／4 筆（0.0%）/);
 assert.match(output,/12 勝／16 筆（75.0%）/);
 assert.match(output,/手續費.*滑價/);
 assert.match(output,/樣本期短/);
 assert.match(output,/tri-backtest\.html$/);
 const empty=await backtestReply(parse('/backtest'),{...fixture(true),now});
 assert.match(empty,/暫不排名/);
 assert.doesNotMatch(empty,/前段暫領先|0.0%/);
});

test('strategy pages distinguish price gains from winning trades and paginate without losing pending rows',async()=>{
 const f=fixture(),cmd=parse('/backtest a');
 const text=await backtestReply(cmd,{...f,now});
 assert.match(text,/收紅率 100.0%/);
 assert.match(text,/12 勝／16 筆（75.0%）/);
 assert.match(text,/未進場 1 筆、未結算 1 筆/);
 assert.match(text,/淨報酬 -/);
 assert.match(text,/tri-backtest\.html\?strategy=a/);
 const buttons=keyboardFor(cmd).inline_keyboard.flat();
 assert.ok(buttons.some(b=>b.callback_data==='/backtest a 2'));
 assert.ok(buttons.some(b=>b.callback_data==='/backtest 2385'));
 assert.ok(buttons.every(b=>callbackCommand(b.callback_data)===b.callback_data&&Buffer.byteLength(b.callback_data)<=64));
 assert.match(await backtestReply(parse('/backtest a 999'),{...f,now}),/頁碼超出範圍/);
 assert.match(await backtestReply(parse('/backtest c'),{...f,now}),/沒有可列出的紀錄/);
});

test('stock pages include all three pillars, deduplicate overlapping days and use the existing HTML escaping transport',async()=>{
 const cmd=parse('/backtest 2385'),f=fixture();
 const text=await backtestReply(cmd,{...f,now});
 assert.match(text,/共 5 個訊號日/);
 assert.match(text,/A 順勢站穩（多）、B 量縮回測（多）/);
 assert.match(text,/營收年增 \+9.80%.*2026-11/);
 assert.match(text,/營益率 10.30%.*-2.41 個百分點/);
 assert.match(text,/法人當日 \+110 張，近 5 日 \+260 張/);
 assert.match(text,/外資 \+100、投信 \+30、自營 -20 張/);
 assert.match(text,/5 日線 99.00、20 日線 98.00/);
 assert.match(text,/未結算｜等收盤/);
 assert.match(text,/tri-backtest\.html\?code=2385/);
 assert.ok(keyboardFor(cmd).inline_keyboard.flat().some(b=>b.callback_data==='/backtest 2385 2'));
 const parts=htmlChunks(text);
 assert.equal(parts.length,1);assert.ok(parts[0].length<1500);assert.match(parts[0],/測試&lt;股&gt;&amp;甲/);
 assert.match(await backtestReply(parse('/backtest 9898'),{...f,now}),/未進場｜開高達 3%/);
 assert.match(await backtestReply(parse('/backtest 6666'),{...f,now}),/無法估計勝率/);
});

test('corrupt, unavailable and stale releases do not display returns or stale ranking',async()=>{
 const f=fixture();
 for(const args of [{...f,now:new Date('2026-12-22T20:00:00+08:00')},{readText:async()=>{throw Error('offline')},now}]){
  const text=await backtestReply(parse('/backtest'),args);
  assert.match(text,/暫不列勝率與排名/);assert.doesNotMatch(text,/\d%/);
 }
 f.files[TRI_PATH].strategies[0].stats.wins=123;
 assert.match(await backtestReply(parse('/backtest a'),{...f,now}),/暫不列勝率與排名/);
});
