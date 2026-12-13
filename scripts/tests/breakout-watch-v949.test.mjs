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
  assert.ok(lesson.includes('防守價：'+line.toFixed(2)+' 元'));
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
