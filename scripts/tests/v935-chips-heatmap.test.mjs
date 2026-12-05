import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assembleChipPeriods} from '../../chips-periodic-v935.mjs';
import {makeHeatmap,heatmapTone,heatmapRun} from '../../chips-heatmap-v935.mjs';
const get=p=>JSON.parse(readFileSync(new URL('../../data/chips/'+p,import.meta.url),'utf8'));
const release=get('manifest.json').releaseId;
test('20 real trading dates, 34 sectors, same fixed membership, verified 1/5/20 totals',()=>{
  const source=get('releases/'+release+'/sector-flow.json');
  const assembled=assembleChipPeriods(source,get('releases/'+release+'/stocks-latest.json'));
  const result=makeHeatmap(assembled);
  assert.equal(result.rows.length,34);
  assert.equal(result.dates.length,20);
  assert.equal(result.date,source.tradeDate);
  assert.equal(result.cohort,source.completeCohortCount);
  for(const row of result.rows){
    const ref=source.sectors.find(x=>x.name===row.name);
    assert.equal(row.members,ref.stockCount);
    assert.equal(row.cells.length,20);
    assert.ok(Math.abs(row.cells.at(-1)-ref.net1dYi)<1e-6);
    assert.ok(Math.abs(row.net5-ref.net5dYi)<1e-6);
    assert.ok(Math.abs(row.cells.reduce((a,b)=>a+b,0)-ref.net20dYi)<1e-6);
  }
});
test('no missing cell or zero-member row masquerades as zero',()=>{
  const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
  const flows=Array(20).fill(0);flows[17]=null;flows[18]=-2;flows[19]=3;
  const source={dates,date:dates.at(-1),cohort:1,buckets:[{name:'已有樣本',members:1,flows},{name:'缺漏',members:0,flows}]};
  const r=makeHeatmap(source);
  assert.equal(r.rows[0].cells[0],0);
  assert.equal(r.rows[0].cells[17],null);
  assert.equal(r.rows[0].net5,null);
  assert.ok(r.rows[1].cells.every(v=>v===null));
  assert.equal(r.rows[1].run.sign,null);
  assert.equal(r.strong,3);
  assert.throws(()=>makeHeatmap({...source,dates:[...dates].reverse()}));
});
test('sign change is adjacent only and missing or neutral ends a streak',()=>{
  assert.deepEqual(heatmapRun([-2,3],1),{sign:1,n:1,capped:false,turn:'負轉正'});
  assert.deepEqual(heatmapRun([2,0,-3],2),{sign:-1,n:1,capped:false,turn:null});
  assert.deepEqual(heatmapRun([4,null,-2,-3],3),{sign:-1,n:2,capped:true,turn:null});
  assert.deepEqual(heatmapRun([4,-1],1),{sign:-1,n:1,capped:false,turn:'正轉負'});
  assert.deepEqual(heatmapRun([4,3],1),{sign:1,n:2,capped:true,turn:null});
  assert.deepEqual(heatmapRun([4,null],1),{sign:null,n:0,capped:false,turn:null});
});
test('balanced, missing, and positive and negative magnitudes each have explicit classes',()=>{
  assert.deepEqual([null,0,.09,.2,2,-.2,-2].map(v=>heatmapTone(v,1)),['missing','neutral','neutral','in','in-strong','out','out-strong']);
});
