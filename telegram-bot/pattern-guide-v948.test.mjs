import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {guideReport,note,stockLesson} from './pattern-guide-v948.mjs';
import {pattern} from '../scripts/pattern-v948.mjs';
const date='2026-12-11',raw=JSON.parse(readFileSync(new URL('../data/research/'+date+'/6161.json',import.meta.url)));
const p=pattern(raw.canonicalBars,date),data={version:948,revision:2,date,rows:{6161:p}};
const row='1. 6161 捷波｜50.6 元｜+3.27%';
test('same completed bars reproduce beginner card and conditional next-day observations',()=>{
 const text=stockLesson(raw,date);
 for(const s of ['型態 83 分（A 級）','9.96 倍','49.10 元','突破品質 10/15 分','假設','勝率','13.68%'])assert.ok(text.includes(s),s);
 for(const r of [{...raw,close:52},{...raw,completed:false},{...raw,priceAdjustment:null},{...raw,canonicalBars:raw.canonicalBars.slice(-22)}])assert.equal(stockLesson(r,date),'');
 assert.equal(stockLesson(raw,'2026-12-10'),'');
});
test('same day, price, and formal rank required for a new explanation',async()=>{
 assert.equal(note(row.replace('50.6','50.9'),data),row.replace('50.6','50.9'));
 const input='8｜糾結突破｜'+date+'\n'+row+'\n觀察名單（不列正式候選）\n'+row;
 const formatted=input.replace(row,row+'｜入選：均線靠攏後放量突破・5 日新高');
 for(const fixture of [{...data,date:'2026-12-10'},null,{...data,version:947},{...data,revision:1}]){
  assert.equal(await guideReport(input,date,async()=>Response.json(fixture)),formatted);
 }
 const msg=await guideReport(input,date,async()=>Response.json(data));
 assert.equal(msg.split('收盤突破 49.1 元').length,2);
 assert.equal(msg.split(row).length,3);
 assert.equal(await guideReport(input,date,async()=>{throw Error('pending')}),formatted);
});
test('only long observation groups are folded in daily edition, next strategy survives',async()=>{
 const head='4｜主力生命線成本｜'+date+'\n正式候選 1 檔｜資料不足 5 檔\n'+row+'\n觀察名單（不列正式候選）\n';
 const input=head+Array.from({length:6},(_,i)=>(i+1)+'. 111'+i+' 觀察股｜50 元').join('\n')+'\n\n5｜帶量突破20日均線｜'+date+'\n'+row;
 const f=async()=>Response.json(data);
 const daily=await guideReport(input,date,f,{daily:true});
 assert.match(daily,/共 6 檔，先列 3 檔/);assert.match(daily,/\/s4/);
 assert.equal((daily.match(/^1\. 6161 捷波（產業未核驗）$/gm)||[]).length,2);assert.match(daily,/^📌 5｜帶量突破20日均線｜2026-12-11 盤後$/m);assert.doesNotMatch(daily,/1115/);
 assert.match(await guideReport(input,date,f,{strategy:4}),/1115/);
});
test('S appears in both stock and formal ranking with no automatic buy signal',()=>{
 const h=JSON.parse(readFileSync(new URL('../data/research/'+date+'/6556.json',import.meta.url)));
 const q=pattern(h.canonicalBars,date),line='1. 6556 勝品｜64.5 元';
 const stock=stockLesson(h,date),ranking=note(line,{rows:{6556:q}});
 for(const text of [stock,ranking]){
  assert.match(text,/92 分.*S 級.*優先觀察/s);
 }
 assert.match(stock,/63\.80 元/);
 assert.match(ranking,/63\.8 元/);
 assert.equal(note(line,{rows:{6556:{...q,score:99}}}),line);
});
test('watch lists show same-day volume without a formal grade or trading guidance',async()=>{
 const input='1｜主動式主升｜'+date+'\n觀察名單（不列正式候選）\n'+row;
 const fetcher=async()=>Response.json({...data,rows:{6161:{...p,volumeShares:1054349}}});
 assert.equal(await guideReport(input,date,fetcher),input+'｜單日總成交量 1,054.349 張');
 const mismatch=input.replace('50.6','51.6');
 assert.equal(await guideReport(mismatch,date,fetcher),mismatch);
});
