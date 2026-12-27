import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CHANGE_NAMES,DAILY_CHANGES_SCHEMA,EVENT_LABELS,compareCandidates,sealChanges,validateDailyChanges,loadDailyChanges,dailyChangesText} from '../../daily-changes-v1.mjs';
const stock=(code,market='TWSE',name=code)=>({code,market,name});
const plan={actionState:'WAIT',watchPrice:100,openingCautionPrice:108,stopPrice:95,triggerPrice:null,reason:'等收盤量價確認'};
const current={id:1,complete:true,rule:'v1',scope:'FORMAL',reason:'完整',rows:[{...stock('1101'),plan},{...stock('1103'),plan},stock('1105')]};
const previous={id:1,complete:true,rule:'v1',scope:'FORMAL',reason:'完整',rows:[stock('1101'),{...stock('1102'),plan},stock('1104')]};
test('Only both complete same-rule days compare, new/delisted securities stay separate and old plan never leaks',()=>{
 const a=compareCandidates(current,previous,['TWSE:1101','TWSE:1102','TWSE:1103','TWSE:1105'],['TWSE:1101','TWSE:1102','TWSE:1103','TWSE:1104']);
 assert.equal(a.status,'COMPARABLE');
 assert.deepEqual(a.added.map(r=>r.code),['1103']);
 assert.deepEqual(a.removed,[stock('1102')]);
 assert.deepEqual(a.unchanged.map(r=>r.code),['1101']);
 assert.deepEqual(a.firstSeen.map(r=>r.code),['1105']);assert.deepEqual(a.leftUniverse,[stock('1104')]);
 assert.equal(compareCandidates(current,null,[],[]).status,'FIRST_SEEN');
 const no=compareCandidates({...current,complete:false},previous,[],[]);
 assert.equal(no.status,'PENDING');assert.equal(no.currentCount,null);assert.equal(no.added.length,0);
 assert.equal(compareCandidates(current,{...previous,rule:'v2'},[],[]).status,'INCOMPARABLE');
});
const day='2026-12-24',prev='2026-12-23',hash='a'.repeat(64);
async function valid(){
 const strategies=Array.from({length:14},(_,i)=>compareCandidates({id:i+1,complete:false,rule:'v1',scope:'FORMAL',reason:'資料待核對',rows:[]},null,[],[]));
 return sealChanges({schema:DAILY_CHANGES_SCHEMA,date:day,previousDate:prev,snapshotHash:hash,previousSnapshotHash:null,currentBaselineSha256:hash,previousBaselineSha256:null,strategies,
 institutional:{status:'VERIFIED',coverage:1,universe:2,reason:'兩日官方來源',sourceSha256:hash,
 rows:[{...stock('1101'),turns:[{key:'foreign',direction:'BUY_REVERSAL',previousShares:-500,currentShares:300}]}]},
 events:{categories:Object.entries(EVENT_LABELS).map(([key,label])=>({key,label,status:'PENDING',asOf:null,rows:[],reason:'資料待核對，不代表沒有事件。'}))}});
}
test('Reject tampered hash, stale date, zero and non-sign-reversal, invented event and pending deltas',async()=>{
 const x=await valid(),options={date:day,previousDate:prev,snapshotHash:hash};assert.ok(await validateDailyChanges(x,options));
 assert.equal(await validateDailyChanges(x,{...options,date:'2026-12-28'}),null);
 const changed=structuredClone(x);changed.institutional.rows[0].turns[0].currentShares=400;assert.equal(await validateDailyChanges(changed,options),null);
 for(const mutate of [a=>a.institutional.rows[0].turns[0].previousShares=0,a=>a.institutional.rows[0].turns[0].previousShares=20,
 a=>a.strategies[2].added=[stock('1101')],a=>a.events.categories[0].rows=[{...stock('1101'),date:day,text:'猜測',source:'https://example.com',sourceSha256:hash}]]){
  const a=structuredClone(x);delete a.contentSha256;mutate(a);assert.equal(await validateDailyChanges(await sealChanges(a),options),null);
 }
 const text=dailyChangesText(x,{code:'2330'});assert.match(text,/不代表無轉向/);assert.doesNotMatch(text,/0 檔今日出現/);
});
test('Actual current sealed artifact matches official completed day and source snapshot; stale/tamper withheld',async()=>{
 const root=new URL('../../',import.meta.url),read=p=>readFile(new URL(p,root),'utf8');
 const artifact=JSON.parse(await read('data/daily-changes/latest.json'));
 const now=new Date(artifact.date+'T12:00:00Z');
 const readIndex=JSON.parse(await read('data/index/TAIEX.json'));
 if(readIndex.closeDate!==artifact.date){assert.equal(await loadDailyChanges(read,{now}),null);return;}
 const d=await loadDailyChanges(read,{now});assert.ok(d);assert.equal(d.strategies.length,14);
 assert.equal(d.date,artifact.date);assert.equal(d.previousDate,artifact.previousDate);
 const missing=await loadDailyChanges(p=>p==='data/daily-changes/latest.json'?Promise.reject(Error('missing')):read(p),{now});assert.equal(missing,null);
 const bad=await loadDailyChanges(async p=>{const t=await read(p);if(p==='data/index/TAIEX.json'){const x=JSON.parse(t);x.tradingCalendar.verified=false;return JSON.stringify(x);}return t;},{now});assert.equal(bad,null);
 if(artifact.date===day){
  if(!d.previousBaselineSha256)assert.equal(d.strategies.filter(s=>s.status==='COMPARABLE').length,0);
  if(d.institutional.status==='VERIFIED')assert.ok(d.institutional.coverage>0);
  if(d.events.categories[0].status==='VERIFIED')assert.ok(d.events.categories[0].rows.every(r=>r.date===day));
 }
});
