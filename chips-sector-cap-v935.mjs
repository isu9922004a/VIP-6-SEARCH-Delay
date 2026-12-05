// This is ordinary-share market value, not TAIEX index weight or free-float weight.
export const sectorCapSchema='V935_SECTOR_CAP_EXCLUSION_V1';
export const capRegistry=Object.freeze({
 TWSE:Object.freeze({url:'https://openapi.twse.com.tw/v1/opendata/t187ap03_L',catalog:'https://data.gov.tw/dataset/18419'}),
 TPEX:Object.freeze({url:'https://www.tpex.org.tw/openapi/v1/tpex_daily_market_value',catalog:'https://data.gov.tw/dataset/17257'})
});
const eq=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
export function capWithoutLargest(periods,parent,group){
 const d=parent?.sectorCap;
 const b=periods?.buckets?.find(r=>r.name===group);
 if(!b||d?.schema!==sectorCapSchema||d.tradeDate!==periods.date||parent.tradeDate!==d.tradeDate||d.cohort!==periods.cohort||
    !Array.isArray(d.rows)||d.rows.length!==periods.buckets.length||!Array.isArray(d.sources)||d.sources.length!==2)return null;
 if(!Object.entries(capRegistry).every(([market,s])=>d.sources.filter(x=>x.market===market&&x.date===d.tradeDate&&
   x.url===s.url&&x.catalog===s.catalog&&/^[0-9a-f]{64}$/.test(x.sha256)&&Number.isSafeInteger(x.count)&&x.count>0).length===1))return null;
 const rows=d.rows.filter(r=>r.name===group),r=rows[0];
 if(rows.length!==1||r.members!==b.members||!Number.isSafeInteger(r.verified)||r.verified<0||r.verified>r.members)return null;
 if(r.verified!==r.members||r.members<2)return r.largest===null&&r.withoutNet5===null?{...r,status:'insufficient'}:null;
 const c=b.companies.find(c=>c.code===r.largest?.code);
 if(!c||!Number.isFinite(r.largest.valueTwd)||r.largest.valueTwd<=0||!eq(r.largest.net5,c.net5)||
    !eq(r.withoutNet5,b.companies.filter(x=>x.code!==c.code).reduce((s,x)=>s+x.net5,0)))return null;
 return {...r,largest:{...r.largest,name:c.name},status:'verified'};
}
