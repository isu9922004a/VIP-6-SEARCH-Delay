import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse,response,keyboardFor,callbackCommand} from './core.mjs';
import {authorizedUpdate} from './worker.mjs';
import {ScreenScan} from '../ai-screen-v942-model.mjs';

const data=JSON.parse(await readFile(new URL('../data/ai-screen/latest.json',import.meta.url),'utf8'));
const calendar={schema:'TW_RESEARCH_SESSIONS_V1',verified:true,sourceSnapshotDate:data.date,sourceSnapshotHash:data.snapshotHash,dates:data.sessions};
const index={symbol:'TAIEX',market:'TWSE_INDEX',completed:true,closeDate:data.date,tradingCalendar:{verified:true,coverageYear:data.date.slice(0,4),dates:data.sessions}};
const now=new Date(data.date+'T09:00:00Z');
const read=({p=data,c=calendar,i=index}={})=>async url=>{
 if(url.endsWith('/TAIEX.json'))return Response.json(i);
 if(url.endsWith('/research-calendar.json'))return Response.json(c);
 if(url.endsWith('/ai-screen/latest.json'))return Response.json(p);
 throw Error('Unexpected '+url);
};
test('Telegram AI calls the same dated screen engine, with the same funnel and ranked codes',async()=>{
 const task=new ScreenScan(data);while(!task.next()){}
 const result=task.result(), summary=await response(parse('AI 篩選'),read(),now);
 assert.ok(summary.includes(data.date)&&summary.includes(result.funnel.map(n=>n.toLocaleString('zh-TW')).join(' → ')));
 for(const r of result.candidates)assert.ok(summary.includes('?stock='+r.code)&&summary.includes(r.score+' 分'));
 assert.equal((summary.match(/\?stock=/g)||[]).length,result.candidates.length);
 assert.ok(summary.length<3800);
});
test('missing, stale, wrong hash and incomplete market archives never render stock candidates',async()=>{
 for(const f of [read({p:{...data,date:'2022-01-01'}}),read({c:{...calendar,sourceSnapshotHash:'b'.repeat(64)}}),
   read({i:{...index,completed:false}}),read({p:{...data,items:[['2330']]}})]){
  const summary=await response(parse('/ai'),f,now);
  assert.match(summary,/最新完成交易日資料尚未核驗/);assert.doesNotMatch(summary,/\?stock=/);
 }
 const summary=await response(parse('/ai'),read({c:{...calendar,verified:false}}),now,read());
 assert.ok(summary.includes(data.date));
});
test('new buttons and aliases retain the private callback gate and real report URLs',async()=>{
 assert.equal(parse('/ai@Bot').type,'ai');assert.equal(parse('AI篩選').type,'ai');
 assert.equal(parse('/ai extra').type,'help');
 const q={id:'1',from:{id:123},message:{chat:{id:123,type:'private'}},data:'/ai'};
 assert.equal(callbackCommand('/market_reports'),'/market_reports');
 assert.equal(authorizedUpdate({update_id:1,callback_query:q},{TELEGRAM_CHAT_IDS:'123'}).text,'/ai');
 assert.equal(authorizedUpdate({update_id:1,callback_query:q},{TELEGRAM_CHAT_IDS:'456'}),null);
 assert.match(await response(parse('大盤圖片'),()=>assert.fail('must not fetch'),now),/模型情境/);
 const buttons=keyboardFor(parse('/market')).inline_keyboard.flat();
 assert.deepEqual(buttons.map(b=>new URL(b.url).hash),['#waveMarketCleanButton','#futureMarketCleanButton']);
 assert.ok(buttons.every(b=>new URL(b.url).pathname.endsWith('/market-outlook.html')));
});
