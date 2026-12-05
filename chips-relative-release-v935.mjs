// Browser-side contract for the independently recomputed optional release asset.
const windows=[1,3,5,10,20],hex=/^[a-f0-9]{64}$/;
const same=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const check=(ok,message)=>{if(!ok)throw Error(message);};
export function validateRelativeRelease(doc,sector,cohort){
 check(doc?.schema==='V935_CHIPS_RELATIVE_RELEASE_V1'&&doc.model==='V935_RELATIVE_FLOW_V1'&&
   doc.productionReady===true&&doc.tradeDate===sector.tradeDate&&doc.releaseId===sector.releaseId&&
   doc.sourceSnapshotHash===sector.sourceSnapshotHash&&doc.cohort===cohort.cohort&&doc.cohort===sector.completeCohortCount,
   '相對資金強度與籌碼發布版本不同');
 check(doc.dates?.length===20&&doc.dates.every((d,i)=>d===cohort.dates[i]),'交易日不一致');
 check(Array.isArray(doc.sectors)&&doc.sectors.length===cohort.buckets.length,'板塊範圍不一致');
 const index=new Map(doc.sectors.map(row=>[row.name,row]));
 check(index.size===doc.sectors.length,'重複的板塊');
 const rows=cohort.buckets.map(bucket=>{
   const row=index.get(bucket.name);
   check(row?.members===bucket.members&&bucket.members>0&&row.days?.length===20,'板塊母體不一致');
   const amount=(record,estimated,n)=>record?.model===doc.model&&record.ready===true&&record.reason===null&&
     record.expected===n*bucket.members&&record.matched===record.expected&&Number.isSafeInteger(record.turnoverTwd)&&record.turnoverTwd>0&&
     same(record.estimatedNetTwd/1e8,estimated)&&same(record.pct,record.estimatedNetTwd/record.turnoverTwd*100);
   const days=row.days.map((day,i)=>{
     check(day.date===doc.dates[i]&&amount(day,bucket.flows[i],1),'每日成交額或分子未核對');
     return {date:day.date,pct:day.pct,turnoverTwd:day.turnoverTwd};
   });
   const periods=Object.fromEntries(windows.map(n=>{
     const r=row.periods?.[n];
     check(amount(r,sum(bucket.flows.slice(-n)),n)&&r.turnoverTwd===sum(days.slice(-n).map(d=>d.turnoverTwd)),
       '期間成交額或分子未核對');
     return [n,{pct:r.pct,turnoverTwd:r.turnoverTwd}];
   }));
   return {name:bucket.name,members:row.members,days,periods};
 });
 return {date:doc.tradeDate,rows,dates:[...doc.dates],cohort:doc.cohort};
}
export async function loadRelativeRelease(manifest,sector,cohort,{fetcher=fetch}={}){
 const e=manifest?.files?.relative;
 if(!e)return null;
 check(manifest.verified===true&&manifest.releaseApproved===true&&manifest.productionReady===true&&
   /^[a-f0-9]{20}$/.test(manifest.releaseId||'')&&manifest.releaseId===sector.releaseId&&manifest.tradeDate===sector.tradeDate&&
   hex.test(manifest.sourceSnapshotHash||'')&&manifest.sourceSnapshotHash===sector.sourceSnapshotHash&&
   e.path==='releases/'+manifest.releaseId+'/relative-flow.json'&&hex.test(e.sha256||'')&&Number.isSafeInteger(e.bytes)&&e.bytes>0&&e.bytes<=2_000_000,
   '相對資金強度發布指紋尚未核對');
 const r=await fetcher('./data/chips/'+e.path);
 check(r.ok,'相對資金強度資料無法讀取');
 const bytes=await r.arrayBuffer();
 check(bytes.byteLength===e.bytes,'相對資金強度檔案大小錯誤');
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 check(hash===e.sha256,'相對資金強度檔案指紋錯誤');
 return validateRelativeRelease(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),sector,cohort);
}
