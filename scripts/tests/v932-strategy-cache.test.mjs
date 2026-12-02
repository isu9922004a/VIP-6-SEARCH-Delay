import test from 'node:test';
import assert from 'node:assert/strict';
import {createStrategyScanCache} from '../../strategy-scan-cache-v932.mjs';

function storage() {
  const map=new Map();
  return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
}
const identity={date:'2026-11-27',strategy:1,ruleVersion:'test-v1',scope:'all',snapshotVersion:'snapshot-abc',params:{limit:10,settings:{b:true,a:2}}};
const good=(rows=[])=>({status:'complete',verified:true,result:{rows}});
test('all six strategy results survive reconstruction without cross-strategy contamination',()=>{
  const disk=storage();
  const first=createStrategyScanCache(disk);
  for(let strategy=1;strategy<=6;strategy++)assert.equal(first.write({...identity,strategy},good([{code:'233'+strategy}])),true);
  const reopened=createStrategyScanCache(disk);
  for(let strategy=1;strategy<=6;strategy++)assert.deepEqual(reopened.read({...identity,strategy}).result.rows,[{code:'233'+strategy}]);
  assert.equal(disk.map.size,6);
});
test('same-date key isolates scope, rule, snapshot and settings; canonicalizes objects',()=>{
  const c=createStrategyScanCache(storage());
  assert.equal(c.write(identity,good()),true);
  assert.ok(c.read({...identity,params:{settings:{a:2,b:true},limit:10}}));
  for(const change of [{date:'2026-11-30'},{ruleVersion:'test-v2'},{scope:'listed'},{snapshotVersion:'snapshot-def'},{params:{limit:11}}])assert.equal(c.read({...identity,...change}),null);
  assert.equal(c.read(identity,{force:true}),null);
  assert.ok(c.read(identity));
});
test('aborted and unverified scans cannot overwrite a good result',()=>{
  const c=createStrategyScanCache(storage());
  c.write(identity,good([{code:'2330'}]));
  for(const bad of [{status:'aborted',verified:true,result:{rows:[]}},{status:'error',verified:true,result:{rows:[]}},{status:'complete',verified:false,result:{rows:[]}}])assert.equal(c.write(identity,bad),false);
  assert.deepEqual(c.read(identity).result.rows,[{code:'2330'}]);
});
test('confirmed empty and finalized incomplete are distinguishable',()=>{
  const c=createStrategyScanCache(storage());
  assert.equal(c.write(identity,good()),true);
  assert.equal(c.read(identity).status,'complete');
  const partial={...identity,strategy:2};
  assert.equal(c.write(partial,{status:'partial-finalized',verified:true,result:{rows:[],unavailable:129}}),true);
  assert.equal(c.read(partial).status,'partial-finalized');
  assert.equal(c.read(partial).result.unavailable,129);
});
test('invalid identity, corrupt storage and disabled or full storage fail safely',()=>{
  const disk=storage(),c=createStrategyScanCache(disk);
  for(const change of [{date:'2026-02-31'},{strategy:7},{scope:''},{ruleVersion:''},{snapshotVersion:''}])assert.equal(c.write({...identity,...change},good()),false);
  c.write(identity,good());
  for(const k of disk.map.keys())disk.map.set(k,'not json');
  assert.equal(c.read(identity),null);
  const blocked=createStrategyScanCache({getItem(){throw Error('blocked');},setItem(){throw Error('quota');},removeItem(){throw Error('blocked');}});
  assert.equal(blocked.read(identity),null);
  assert.equal(blocked.write(identity,good()),false);
  assert.equal(blocked.remove(identity),false);
});
test('remove only deletes specified cache identity',()=>{
  const c=createStrategyScanCache(storage()),other={...identity,strategy:2};
  c.write(identity,good());c.write(other,good());
  assert.equal(c.remove(identity),true);
  assert.equal(c.read(identity),null);assert.ok(c.read(other));
});

// V9.31.1 is authoritative: legacy second-strategy results must never replay.
test('second strategy isolates legacy and next-day rule caches',()=>{
  const c=createStrategyScanCache(storage());
  const legacy={...identity,strategy:2,ruleVersion:'DAYTRADE-R43-V9.31'};
  const current={...legacy,ruleVersion:'nextday-daytrade-v1'};
  assert.equal(c.write(legacy,good([{code:'2330'}])),true);
  assert.equal(c.read(current),null);
  assert.equal(c.write(current,good([{code:'2317'}])),true);
  assert.deepEqual(c.read(current).result.rows,[{code:'2317'}]);
  assert.deepEqual(c.read(legacy).result.rows,[{code:'2330'}]);
});
