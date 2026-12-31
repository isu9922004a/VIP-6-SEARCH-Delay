import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {breadthScope,verifyBreadth,planBreadth} from '../update-postmarket-breadth.mjs';
import {breadthWindow,withinCollectionWindow} from '../collect-enhanced-macd-v923.mjs';
import {marketWind} from '../../market-context-v1.mjs';

const json=p=>JSON.parse(readFileSync(new URL('../../data/'+p+'.json',import.meta.url)));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const seal=({contentSha256,...row})=>({...row,contentSha256:digest(row)});
const archive=json('postmarket-breadth/2026-12-24');
const index=json('index/TAIEX');
const {date,snapshotHash}=archive;
const sessions=json('market/research-calendar').dates.filter(d=>d<=date).slice(-21);
const scope={state:'READY',date,snapshotHash,sessions,historyManifestHash:digest(sessions)};
const now=new Date('2026-12-24T12:05:00Z');
const body=seal({...archive,historyManifestHash:scope.historyManifestHash,generatedAt:now.toISOString()});

test('separate breadth receipts can start after close without altering MACD collection hours',()=>{
 const time=clock=>new Date(date+'T'+clock+'+08:00');
 assert.equal(breadthWindow(date,time('14:59:59')),false);
 assert.equal(breadthWindow(date,time('15:00:00')),true);
 assert.equal(withinCollectionWindow(date,time('15:00:00')),false);
 assert.equal(breadthWindow(date,time('23:59:59')),true);
 assert.equal(breadthWindow(date,new Date('2026-12-25T00:00:00+08:00')),false);
});

test('same-date official signs and three receipts per exchange, held across an exchange holiday',()=>{
 assert.ok(verifyBreadth(body,scope,now));
 assert.equal(planBreadth(scope,null,now).state,'BUILD');
 const holiday=new Date('2026-12-25T11:00Z');
 assert.equal(planBreadth(scope,null,holiday).state,'WAITING');
 assert.equal(planBreadth(scope,body,holiday).state,'EXISTS');
 assert.equal(planBreadth(scope,body,now).state,'EXISTS');
 const wind=marketWind(body,snapshotHash,date);
 assert.deepEqual([wind.TWSE.up,wind.TWSE.down,wind.TWSE.flat],[651,321,105]);
 assert.deepEqual([wind.TPEX.up,wind.TPEX.down,wind.TPEX.flat],[477,304,89]);
 assert.deepEqual(marketWind(body,snapshotHash,'2026-12-29'),{});
});

test('one market, mismatched receipt, wrong totals, corrupt digest and stale sources all fail closed',()=>{
 for(const patch of [
  a=>delete a.markets.TPEX,
  a=>a.markets.TWSE.counts.up++,
  a=>a.markets.TWSE.sources.find(x=>x.dataset==='quotes').date='2026-12-23',
  a=>a.markets.TPEX.sources[0].retrievedAt='2026-12-25T11:00Z',
  a=>a.markets.TPEX.sources[0].source='https://not-the-exchange.invalid/path',
  a=>a.markets.TPEX.sources[0].status=500,
  a=>a.historyManifestHash='a'.repeat(64),
  a=>a.snapshotHash='b'.repeat(64),
  a=>a.date='2026-12-23'
 ]){
  const copy=structuredClone(body);patch(copy);
  assert.equal(verifyBreadth(seal(copy),scope,now),false,String(patch));
 }
 assert.equal(verifyBreadth({...body,contentSha256:'0'.repeat(64)},scope,now),false);
 assert.equal(verifyBreadth(body,scope,new Date(+now-1)),false);
 assert.throws(()=>planBreadth(scope,{date:'2026-12-28'},now),/禁止/);
});

test('await an aligned official date and research manifest before any collection',()=>{
 const before=new Date('2026-12-25T15:00+08:00');
 const official={...index,symbol:'TAIEX',completed:true,market:'TWSE_INDEX',closeDate:date,
  dailySeries:[{date}],tradingCalendar:{verified:true,dates:[date,'2026-12-28','2026-12-29']}};
 const pending=breadthScope({index:official,now:before});
 assert.equal(pending.state,'WAITING');
 assert.equal(pending.date,date);
 assert.equal(planBreadth(pending,body,before).state,'WAITING');
 assert.equal(breadthScope({index:official,now:new Date('2026-12-28T16:00+08:00')}).date,'2026-12-28');
 const market=json('market/latest'),calendar=json('market/research-calendar');
 const inputs={index,market,calendar,historyText:'{}',now:new Date(market.tradeDateIso+'T19:00+08:00')};
 assert.equal(breadthScope(inputs).state,'WAITING');
 if(index.closeDate===market.tradeDateIso){
  assert.throws(()=>breadthScope({...inputs,market:{...market,contentSha256:'b'.repeat(64)}}),/digest/);
 }
});
