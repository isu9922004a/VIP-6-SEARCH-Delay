import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pattern} from '../pattern-v948.mjs';
import {describe,gradePattern} from '../../pattern-guide-v948.mjs';
import {watchSummary} from '../../breakout-watch-v949.mjs';
import {stockLesson} from '../../telegram-bot/pattern-guide-v948.mjs';
const base=Array.from({length:60},()=>[100,101,99,100]);
const breakout=[103,104,99,125],retest=[102,103,100,105],below=[100,101,99,90];
function get(...extra){
 const b=base.concat(extra).map(([close,high,low,volume],i)=>({
  date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:low,close,high,low,volume
 }));
 return pattern(b,b.at(-1).date);
}
test('first day, close equality, recovered intraday dip, lower volume and two-day confirmation',()=>{
 const first=get(breakout);
 assert.equal(first.watch.age,0);
 assert.equal(watchSummary(first).level,'medium');
 const held=get(breakout,retest);
 assert.equal(held.watch.streak,2);
 assert.equal(held.watch.line,101);
 assert.equal(held.watch.retest,true);
 assert.equal(held.watch.failed,null);
 assert.equal(watchSummary({...held,hot:false,weakening:false,wick:false}).level,'low');
 assert.equal(watchSummary({...held,hot:true}).level,'medium');
 const tie=get(breakout,[101,103,99,80]);
 assert.equal(tie.watch.streak,0);
 assert.equal(tie.watch.failed,null);
 assert.equal(watchSummary(tie).level,'medium');
 assert.equal(get(breakout,[102,103,100,125]).watch.retest,false);
 assert.equal(get([103,104,99,124],retest).watch.volume,false);
 assert.equal(get(breakout,[103,104,102.02,60]).watch.retest,null);
});
test('fixed defense through three trading days, no lookahead, failure survives rebound, expires on day four',()=>{
 for(let age=1;age<=3;age++){
  const p=get(breakout,...Array(age-1).fill(retest),below);
  assert.equal(p.watch.line,101);
  assert.equal(p.watch.age,age);
  assert.equal(watchSummary(p).level,'high');
 }
 assert.match(watchSummary(get(breakout,below,retest)).detail,/突破失敗.*重新站上/);
 assert.equal(get(breakout,retest,retest,retest,below).watch,null);
 assert.equal(watchSummary(get([100,102,99,100])).level,'high');
 assert.equal(watchSummary(get()).level,'none');
 assert.equal(watchSummary({}).level,'pending');
});
test('website, direct Telegram and PNG guides use the same independent risk without changing S/A/B',()=>{
 for(const [code,grade,level,line] of [['6556','S','medium',63.8],['6161','A','medium',49.1],['8069','B','high',137]]){
  const raw=JSON.parse(readFileSync(new URL('../../data/research/2026-12-11/'+code+'.json',import.meta.url)));
  const p=pattern(raw.canonicalBars,raw.closeDate);
  const g=describe('custom-sara',p);
  assert.equal(g.grade,grade);
  assert.equal(g.watch.level,level);
  assert.equal(p.watch.line,line);
  assert.equal(gradePattern({...p,watch:null}).grade,grade);
  const lesson=stockLesson(raw,raw.closeDate);
  assert.ok(lesson.includes('假突破風險（'+(level==='high'?'高':'中')+'風險）'));
  assert.ok(lesson.includes('防守價：'+(Number.isInteger(line)?String(line):line.toFixed(2))+' 元'));
  if(level==='high')assert.ok(lesson.includes('這次突破失敗'));
  else assert.ok(lesson.includes('突破後觀察進度 '+p.watch.age+'/3 天'));
  assert.equal(describe('short',p).watch,null);
 }
});
test('60 long names keep the risk with its stock in the Telegram digest',async()=>{
 const {saraChunks,saraText}=await import('../../telegram-bot/sara-v949.mjs');
 const {htmlChunks}=await import('../../telegram-bot/transport-v930.mjs');
 const p=get(breakout,retest),date='2026-12-11';
 const groups=['S','A','B'].map((grade,k)=>({grade,total:30,rows:Array.from({length:20},(_,i)=>({
  name:'示範中文長名稱股份有限公司-A&B 特別股',code:String(1000+k*100+i),points:90-k*10,close:100.5,p
 }))}));
 const parts=saraChunks(saraText({groups,checked:100,total:120},date),htmlChunks);
 assert.equal(parts.length,3);
 for(const [i,text] of parts.entries()){
  assert.ok(text.length<=4096&&text.includes(groups[i].grade+' 級｜'));
  assert.equal(text.match(/假突破風險/g).length,20);
  assert.ok(!text.includes('A&B'));
 }
});

test('V9.51 no-event messages follow stage without changing the watch or score',async()=>{
 const {stockBreakout,downside}=await import('../../stock-breakout-v951.mjs');
 const p=get(),before=structuredClone(p);
 for(const [stage,expected] of [['BEAR','🔴 尚未突破，留意續跌'],['REBOUND','⚪ 尚未突破，等待止穩'],['BULL_CONTINUE','🔵 尚未突破，等待轉強']]){
  const result=stockBreakout(p,stage);
  assert.equal(result.title,expected);
  assert.match(result.detail,/近 4 個交易日都沒有收盤突破前高/);
  assert.doesNotMatch(result.title,/低風險|暫不評級/);
 }
 assert.match(stockBreakout({...p,gap:-2},'RANGE').title,/等待止穩/);
 assert.match(stockBreakout({...p,gap:2},'RANGE').title,/等待轉強/);
 assert.match(stockBreakout(null,'BEAR').title,/資料不足，無法判定/);
 assert.match(stockBreakout({...p,watch:{}},'BEAR').title,/資料不足，無法判定/);
 assert.equal(downside(100,{support:102}),'');
 assert.doesNotMatch(downside(100,{support:98,preparatory:98}),/預備防線/);
 assert.deepEqual(p,before);
});

test('V9.51 preserves active risk labels even when the longer trend is bearish',async()=>{
 const {stockBreakout}=await import('../../stock-breakout-v951.mjs');
 const title=p=>stockBreakout(p,'BEAR').title;
 assert.match(title(get(breakout)),/已突破，等待站穩/);
 assert.match(title({...get(breakout,retest),hot:false,weakening:false,wick:false}),/突破站穩，假突破低風險/);
 assert.match(title({...get(breakout,retest),hot:true}),/已連兩天站穩，假突破中風險/);
 assert.match(title(get(breakout,below)),/突破失守，假突破高風險/);
 assert.match(title(get([100,102,99,100])),/盤中突破未守住/);
});

test('3008 web and Telegram use matching verified prices and wording, no stale carry-over',async()=>{
 const {stockOutlook}=await import('../../stock-breakout-ui-v951.mjs');
 const {summarize,stockTrident}=await import('../../telegram-bot/core.mjs');
 const raw=JSON.parse(readFileSync(new URL('../../data/research/2026-12-11/3008.json',import.meta.url)));
 const report=summarize(raw,raw.closeDate,'3008'),trident=stockTrident(report.rows,report.close);
 const app={ShitouOfficialResearchHistory:{get:()=>raw},ShitouUnifiedAnalysis:(await import('../../unified-analysis-v1.js')).default,
  ShitouKlineLife03:(await import('../../kline-life-03-core-v1.js')).default,ShitouLifeVisual972:(await import('../../life-line-visual-v972.js')).default,
  tridentEngineV361:()=>({support:{value:trident.support},preparatory:{value:trident.preparatory}})};
 const web=await stockOutlook(app,'3008',raw.closeDate,raw.close,raw.market);
 const msg=stockLesson(raw,raw.closeDate,{name:raw.name,report,trident});
 assert.equal(web.title,'🔴 尚未突破，留意續跌');
 assert.ok(msg.includes(web.summary+'｜'+web.title.replace(/^🔴/,'⚠️')));
 assert.match(msg,/24 分（D 級）.*生命線目前偏弱/);
 assert.match(msg,/已跌破生命線 3,990 元，且低於 20 天均價（MA20） 8\.63%/);
 assert.match(msg,/▸ 下檔：先守 3,880 元（-0\.39%，三叉戟支撐）；若收盤跌破，再留意 3,795 元預備防線/);
 assert.doesNotMatch(msg,/暫不評級|追高/);
 assert.ok(msg.replaceAll('\n  ','').includes(web.notes[0]));
 assert.doesNotMatch(msg,/🔴|▸ 下檔防守/);
 for(const [code,date,close] of [['6161',raw.closeDate,raw.close],['3008','2026-12-10',raw.close],['3008',raw.closeDate,1]])
  assert.match((await stockOutlook(app,code,date,close)).title,/資料不足/);
});
