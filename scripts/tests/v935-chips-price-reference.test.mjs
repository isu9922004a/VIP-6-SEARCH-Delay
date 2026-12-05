import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyPriceReferences,marketArchiveDigest} from '../v935-chips-price-reference.mjs';
const code='9001',market='TWSE',dates=['2026-12-03','2026-12-04'];
const bars=[{date:'2026-12-02',open:98,high:101,low:97,close:100,volume:200},
 {date:dates[0],open:101,high:105,low:99,close:104,volume:220},
 {date:dates[1],open:55,high:58,low:55,close:56,volume:230}];
function snapshot(i,change){
 const r=bars[i+1],tradeDate=r.date.replaceAll('-',''),seed=(count,start,market)=>Array.from({length:count},(_,i)=>({code:String(start+i),market,quoteDate:tradeDate}));
 const rows=[...seed(799,1100,'TWSE'),...seed(600,3000,'TPEX'),{...r,market,code,quoteDate:tradeDate,
   volumeUnit:'shares',change,pct:change===null?null:100*change/(r.close-change)}];
 const doc={tradeDate,tradeDateIso:r.date,marketCoverageReady:true,generatedAt:r.date+'T10:00:00Z',counts:{twseRows:800,tpexRows:600,totalRows:1400},rows};
 return {...doc,contentSha256:marketArchiveDigest(doc)};
}
const map=change=>new Map([[dates[0],snapshot(0,4)],[dates[1],snapshot(1,change)]]);
const input={bars,code,market,dates};
test('detects a basis reset even when a price collapse resembles a technical breakdown',()=>{
 const reset=verifyPriceReferences({...input,snapshots:map(4)});
 assert.equal(reset.status,'DISCONTINUITY');
 assert.deepEqual(reset.rows.map(r=>[r.previousClose,r.officialReference,r.changed]),[[100,100,false],[104,52,true]]);
 assert.equal(verifyPriceReferences({...input,snapshots:map(-48)}).status,'ALIGNED');
});
test('stale packets, mismatched prices, missing dates and absent change do not imply continuity',()=>{
 const snapshots=map(4),broken=structuredClone(snapshots);
 const future=structuredClone(snapshots);future.get(dates[1]).generatedAt='2026-12-07T08:00:00Z';
 assert.equal(verifyPriceReferences({...input,snapshots:future}),null);
 broken.get(dates[1]).rows.at(-1).change=-48;
 assert.equal(verifyPriceReferences({...input,snapshots:broken}),null);
 assert.equal(verifyPriceReferences({...input,snapshots:map(null)}),null);
 assert.equal(verifyPriceReferences({...input,snapshots:new Map([[dates[0],snapshot(0,4)]])}),null);
 assert.equal(verifyPriceReferences({...input,snapshots,bars:bars.slice(1)}),null);
 assert.equal(verifyPriceReferences({...input,snapshots,market:'TPEX'}),null);
});
