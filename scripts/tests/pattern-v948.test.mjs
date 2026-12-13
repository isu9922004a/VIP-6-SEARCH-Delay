import test from 'node:test';
import assert from 'node:assert/strict';
import {pattern} from '../pattern-v948.mjs';
import {describe,enrich,gradePattern,validPattern,scoreText} from '../../pattern-guide-v948.mjs';
import {explainPlan} from '../../nextday-daytrade-v1.mjs';
import {rankingModels,renderRankingPage} from '../../strategy-ranking-image-v943.mjs';
const bars=Array.from({length:80},(_,i)=>({
 date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:100,close:100,low:99,high:101,volume:1200000
}));
const date=bars.at(-1).date;
function sample(fields){
 const b=structuredClone(bars);Object.assign(b.at(-1),fields);return b;
}
test('reject incomplete dates, nonpositive volume and invalid OHLC',()=>{
 assert.equal(pattern(bars.slice(-59),date),null);
 assert.equal(pattern(bars,bars.at(-2).date),null);
 for(const fields of [{high:98},{volume:0},{date:bars[0].date},{close:NaN}]){
  assert.equal(pattern(sample(fields),date),null);
 }
});
test('touch, failed break and confirmed close are distinct; post-close scores stay bounded',()=>{
 const touch=pattern(sample({high:101,close:101}),date);
 assert.ok(!touch.failed&&!touch.through);
 const reject=pattern(sample({high:105,close:100,volume:3500000}),date);
 assert.ok(reject.failed&&reject.wick&&!reject.through);
 const b=sample({high:105,close:104,volume:3500000});
 const p=pattern(b,date);
 assert.ok(p.through&&p.expands&&!p.cross&&p.score>reject.score&&p.score<=100);
 const cross=sample({close:101});cross.at(-5).close=99;assert.equal(pattern(cross,date).cross,true);
 assert.equal(p.room,null);
 assert.equal(p.parts[6],10);
 assert.equal(p.newHigh,true);
 assert.equal(touch.newHigh,false);
 assert.equal(touch.parts[6],0);
 assert.equal(reject.newHigh,false);
 assert.equal(pattern(sample({close:104,high:105}),date).parts[6],5);
 assert.equal(p.parts.reduce((a,b)=>a+b)-p.penalty,p.score);
 assert.equal(describe('short',p).score,undefined);
 assert.match(describe(5,p).next,/101 元/);
 assert.match(explainPlan(b),/前十天/);
 assert.match(explainPlan(sample({low:90,close:100.5,high:104})),/1.5%/);
 assert.match(explainPlan(sample({high:100})),/沒有出現/);
});
test('stale day and mismatching quote cannot appear as current guidance',async t=>{
 const row={code:'2330',name:'台積電',close:101};
 const model=rankingModels(3,{date,rows:[row],complete:true},{archive:true})[0];
 const p=pattern(bars,date);
 let d=bars.at(-2).date;
 t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({version:948,revision:2,date:d,rows:{2330:p},blocked:{}})}));
 await enrich(model);
 assert.equal(model.rows[0].guide,undefined);
 d=date;await enrich(model);assert.equal(model.rows[0].guide,undefined);
 assert.deepEqual(row,{code:'2330',name:'台積電',close:101});
});
test('zero day shows observation reason without adding rank, grade or candidates',()=>{
 const watchlist=[{code:'4105',name:'東洋',reason:'無符合成本及停損條件的近端計畫'}];
 const model=rankingModels(2,{date,rows:[],watchlist,complete:true},{archive:true})[0];
 model.watch[0].block='前十天找不到更高的價位當目標';
 const text=[],ctx={fillRect(){},measureText:s=>({width:s.length}),fillText:s=>text.push(s)};
 const canvas={dataset:{},getContext:()=>ctx};
 renderRankingPage({createElement:()=>canvas},model);
 assert.deepEqual(JSON.parse(canvas.dataset.rankingAudit).codes,[]);
 assert.ok(text.includes(model.watch[0].block));
 assert.equal(watchlist[0].block,undefined);
});
test('grade boundaries, quality gates, image copy and short-side separation',async()=>{
 const {readFileSync}=await import('node:fs');
 const h=JSON.parse(readFileSync(new URL('../../data/research/2026-12-11/6556.json',import.meta.url)));
 const p=pattern(h.canonicalBars,h.closeDate);
 assert.ok(validPattern(p,h.close));
 assert.equal(p.parts[6],15);
 assert.equal(p.score,92);
 assert.equal(gradePattern(p).grade,'S');
 assert.equal(describe('short',p).grade,'');
 assert.match(scoreText(describe(3,p)),/S 級 優先觀察/);
 assert.match(describe(3,p).next,/63.8 元/);
 for(const [score,grade] of [[54,'D'],[55,'C'],[69,'C'],[70,'B'],[79,'B'],[80,'A'],[89,'A'],[90,'S'],[100,'S']])
  assert.equal(gradePattern({...p,score}).grade,grade);
 for(const patch of [{hot:true},{wick:true},{failed:true},{expands:false},{momentum:2},{through:false,heldBreak:false,retest:false},
  {newHigh:false,room:2.99},...[[2,10],[3,11],[4,4],[6,10]].map(([i,v])=>({parts:p.parts.with(i,v)}))]){
  const g=gradePattern({...p,...patch});assert.equal(g.grade,'A');assert.ok(g.block);
 }
 assert.equal(gradePattern({...p,newHigh:false,room:3}).grade,'S');
 assert.ok(!validPattern({...p,score:100},p.close));
 assert.ok(!validPattern({...p,newHigh:false},p.close));
 const model=rankingModels(3,{date:h.closeDate,rows:[{code:h.stock,name:h.name,close:h.close}],complete:true},{archive:true})[0];
 model.rows[0].guide=describe(3,p);
 const labels=[],ctx={fillRect(){},measureText:s=>({width:s.length}),fillText:s=>labels.push(s)};
 renderRankingPage({createElement:()=>({dataset:{},getContext:()=>ctx})},{...model,single:true,rank:1});
 assert.match(labels.join(' '),/S 級 優先觀察/);
});
test('a five-day breakout below a nearby 20-day high keeps its original space budget',()=>{
 const b=sample({high:104,close:103,volume:2400000});
 b.at(-21).high=105;
 const p=pattern(b,date);
 assert.ok(p.through&&!p.newHigh);assert.equal(p.parts[6],5);
 b.at(-21).high=103;
 assert.equal(pattern(b,date).parts[6],0);
});
