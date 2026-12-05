// Previous coordinates use the exact same stock IDs and a 20-session window ending yesterday.
import assert from 'node:assert/strict';
export const movementSchema='V935_CHIPS_PREVIOUS_DAY_V1';
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
export function movementBasis({dates,stocks,earliest,earliestDate}){
  assert.ok(dates.length===20&&/^\d{4}-\d\d-\d\d$/.test(earliestDate)&&earliestDate<dates[0]);
  const buckets=new Map();
  for(const [code,stock] of Object.entries(stocks)){
    assert.ok(typeof stock.industry==='string'&&stock.industry&&['TWSE','TPEX'].includes(stock.market));
    const b=buckets.get(stock.industry)||{cohort:0,matched:0,firstNetYi:0};b.cohort++;
    const row=earliest.get(stock.market+':'+code);
    if(row&&row.code===code&&row.market===stock.market&&row.date===earliestDate&&row.industry===stock.industry&&Number.isFinite(row.estimatedNetYi?.totalYi)){
      b.matched++;b.firstNetYi+=row.estimatedNetYi.totalYi;
    }
    buckets.set(stock.industry,b);
  }
  return {schema:movementSchema,previousDate:dates.at(-2),earliestDate,sectors:Object.fromEntries([...buckets].map(([name,x])=>
    [name,{cohort:x.cohort,matched:x.matched,firstNetYi:x.matched===x.cohort?x.firstNetYi:null}]))};
}
export function verifyMovement(actual,expected){
  assert.ok(actual&&actual.schema===movementSchema);
  assert.equal(actual.previousDate,expected.previousDate);
  assert.equal(actual.earliestDate,expected.earliestDate);
  assert.deepEqual(Object.keys(actual.sectors).sort(),Object.keys(expected.sectors).sort());
  for(const [name,a] of Object.entries(expected.sectors)){
    const b=actual.sectors[name];assert.equal(a.cohort,b.cohort);assert.equal(a.matched,b.matched);
    assert.ok(a.firstNetYi===null?b.firstNetYi===null:close(a.firstNetYi,b.firstNetYi),'前日位置必須以相同的完整產業母體計算');
  }
}
