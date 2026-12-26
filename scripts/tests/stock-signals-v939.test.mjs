import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stockSignalLabels} from '../../stock-signals-v939.mjs';

test('only the queried code and date in supplied official strategy rankings are shown',()=>{
 assert.deepEqual(stockSignalLabels({code:'6614',date:'2026-12-04',ranks:[
  {strategy:1,date:'2026-12-03',codes:['6614']},
  {strategy:3,date:'2026-12-04',codes:['6614']},
  {strategy:5,date:'2026-12-04',codes:['2330']},
  {strategy:6,date:'2026-12-04',codes:['6614']},
 ]}),['強勢飆股','MACD+']);
});
test('uses already-validated official chips in lots, never stale or unpublished chips',()=>{
 const read=name=>JSON.parse(readFileSync(new URL('../../data/chips/'+name,import.meta.url),'utf8'));
 const manifest=read('manifest.json'),stocks=read(manifest.files.stocks.path),date=stocks.tradeDate;
 const real=stocks.stocks['6614'];assert.ok(real);
 const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:3,signDisplay:'exceptZero'});
 const render=doc=>stockSignalLabels({date,code:'6614',stocks:doc});
 assert.match(render({...stocks,stale:false})[0],new RegExp('三大法人'));
 assert.ok(render({...stocks,stale:false})[0].includes('近 5 日 '+fmt.format(real.tot5)+' 張'));
 assert.match(render({...stocks,stale:false})[0],/當日/);
 assert.match(render({...stocks,stale:false})[1],/不代表持股已增加/);
 assert.deepEqual(render({...stocks,stale:true}),[]);
 assert.deepEqual(render({...stocks,stale:false,productionReady:false}),[]);
 assert.deepEqual(render({...stocks,stale:false,tradeDate:'2000-01-03'}),[]);
});
test('verified ten-session institutional flow distinguishes reversals and rejects missing daily rows',async()=>{
 const {institutionalTenDay}=await import('../../stock-signals-v939.mjs');
 const m=JSON.parse(readFileSync(new URL('../../data/chips/manifest.json',import.meta.url)));
 const stocks=JSON.parse(readFileSync(new URL('../../data/chips/'+m.files.stocks.path,import.meta.url)));
 const s=stocks.stocks['6614'],date=stocks.tradeDate, result=institutionalTenDay(s.s,stocks.dates,date);
 assert.ok(result);assert.equal(result.tape.split('｜').length,10);
 assert.equal(institutionalTenDay(s.s.slice(1),stocks.dates,date),null);
 assert.equal(institutionalTenDay(s.s,stocks.dates,'2000-01-03'),null);
 const rows=stocks.dates.map((d,i)=>[d,i<15?10:-20,0,0,i<15?10:-20]);
 assert.match(institutionalTenDay(rows,stocks.dates,date).change,/轉賣超/);
});
