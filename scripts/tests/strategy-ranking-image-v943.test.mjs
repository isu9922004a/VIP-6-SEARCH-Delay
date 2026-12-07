import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {rankingModels} from '../../strategy-ranking-image-v943.mjs';
const date='2026-12-04';
const sample=[{code:'3706',name:'神達',close:59.4,score:70.59,grade:'B',distancePct:.34},{code:'2330',name:'台積電',close:200,score:78,grade:'A',distancePct:1}];
test('all six strategies, the short list and AI use original verified candidates; archived rank order is untouched',()=>{
 for(const key of [1,2,3,4,5,6,'short','ai']){
  const model=rankingModels(key,{date,complete:false,observations:[{code:'9999',name:'不得列入',close:999}],rows:sample},{archive:true})[0];
  assert.deepEqual(model.rows.map(x=>x.code),['3706','2330']);
  assert.equal(model.rows[0].cells.length,4);assert.equal(model.complete,false);
 }
});
test('invalid identity, zero unverified, and not-yet-ranked MACD cannot become an official export',()=>{
 assert.deepEqual(rankingModels(1,{date,rows:[],complete:false},{archive:true}),[]);
 assert.equal(rankingModels(2,{date,rows:[],complete:true},{archive:true})[0].rows.length,0);
 assert.deepEqual(rankingModels(3,{date,rows:[{...sample[0],date:'2026-12-03'}],complete:true},{archive:true}),[]);
 assert.deepEqual(rankingModels(6,{date,top:sample,complete:false}),[]);
});
test('original fourth strategy comparator and full sixth list, and does not fabricate a missing K3 or volume',()=>{
 const life=rankingModels(4,{date,completed:true,records:sample,candidates:sample.map(x=>({...x,formalCandidate:true}))})[0];
 assert.deepEqual(life.rows.map(x=>x.code),['2330','3706']);assert.equal(life.rows[0].cells[3][1],'—');
 const macd=rankingModels(6,{tradeDate:date,complete:true,all:sample,top:sample.slice(0,1)})[0];
 assert.equal(macd.rows.length,2);assert.equal(macd.rows[0].cells[1][1],'—');
});
test('actual Dec 4 archive rows, including zero days and formatting',()=>{
 for(let key=1;key<=6;key++){
  const a=JSON.parse(fs.readFileSync(new URL('../../data/web-strategy-ranks/2026-12-04/strategy-'+key+'.json',import.meta.url)));
  const out=rankingModels(key,a,{archive:true});
  if(a.rows?.length||a.complete){assert.equal(out.length,1,key);assert.equal(out[0].rows.length,a.rows.length,key);}
 }
});
