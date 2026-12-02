'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../../stock-professional-v84.js'),'utf8');
const date='2026-11-30',code='9933';
function fixture(){
 const bars=Array.from({length:25},(_,i)=>({date:new Date(Date.UTC(2026,10,6+i)).toISOString().slice(0,10),open:50+i,high:52+i,low:49+i,close:51+i,volume:1000000+i}));
 // Synthetic prices only; calendar evidence in this unit fixture is explicit,
 // not a market certificate. The real archive is exercised by browser CI.
 const report={stock:code,market:'TWSE',closeDate:date,close:75,completed:true,canonicalBars:bars};
 const analysis={code,date,reportBars:structuredClone(bars),validation:{market:'TWSE',technicalModelAvailable:true,verifiedDataSources:[{scope:'VALIDATED_DAILY_OHLCV',date,volumeUnit:'shares',calendarVerified:true,priceBasisVerified:true}]}};
 return {report,analysis};
}
function api(analysis){
 const ctx=vm.createContext({ShitouResearchIntegration:{forReport:()=>analysis}});
 vm.runInContext(source,ctx);
 return ctx.ShitouProfessionalV84;
}
test('missing worker MA: identity-bound verified bars reproduce MA20 and five-session slope without mutation',()=>{
 const {report,analysis}=fixture(),a=api(analysis),before=JSON.stringify({report,analysis});
 const m=a.verifiedDailyMa(report,analysis);
 assert.equal(m.value,65.5);assert.equal(m.previous,60.5);assert.equal(m.slope,8.26);assert.equal(m.above,true);assert.equal(m.slopeClass.key,'up');
 assert.equal(a.trendFor(report,{},{}).verified,true);
 assert.equal(a.trendFor(report,{},{}).label,'偏多');
 assert.equal(JSON.stringify({report,analysis}),before);
});
test('wrong identity, stale data, missing proof, price mismatch and tampering are never verified',()=>{
 const changes=[
  x=>x.analysis.code='2330',x=>x.analysis.date='2026-11-27',x=>x.analysis.validation.market='TPEX',
  x=>x.analysis.validation.technicalModelAvailable=false,
  x=>x.analysis.validation.verifiedDataSources[0].calendarVerified=false,
  x=>x.analysis.validation.verifiedDataSources[0].priceBasisVerified=false,
  x=>x.analysis.validation.verifiedDataSources[0].volumeUnit='lots',
  x=>x.analysis.validation.verifiedDataSources[0].date='2026-11-27',
  x=>x.analysis.reportBars[7].volume++,x=>x.report.close=74,
  x=>x.report.canonicalBars.pop(),x=>x.analysis.reportBars.pop(),
  x=>{x.report.canonicalBars[2].date=x.report.canonicalBars[1].date;x.analysis.reportBars[2].date=x.analysis.reportBars[1].date;},
  x=>{x.report.canonicalBars[2].date='2026-12-01';x.analysis.reportBars[2].date='2026-12-01';}
 ];
 for(const change of changes){const x=fixture();change(x);const a=api(x.analysis);assert.equal(a.verifiedDailyMa(x.report,x.analysis),null);assert.equal(a.trendFor(x.report,{},{}).verified,false);}
});
test('existing valid legacy display context is preserved',()=>{
 const {report}=fixture(),a=api(null);
 const result=a.trendFor(report,{}, {s:{maCtx:{value:76,slope:-2,above:false,slopeClass:{key:'down'}}}});
 assert.equal(result.verified,true);assert.equal(result.ma20,76);assert.equal(result.label,'偏空');
});
test('HTML loads exact new professional-report cache identity',()=>{
 const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
 assert.equal((html.match(/<script src="\.\/stock-professional-v84\.js\?v=V9\.31\.1-PROFESSIONAL1"><\/script>/g)||[]).length,1);
});
