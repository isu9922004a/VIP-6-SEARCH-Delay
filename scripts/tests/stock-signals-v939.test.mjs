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
