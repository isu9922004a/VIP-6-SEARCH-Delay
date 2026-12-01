'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const source=fs.readFileSync(path.join(root,'stock-professional-v84.js'),'utf8');
function setup(){
 const context=vm.createContext({});
 vm.runInContext(source,context);
 return {context,api:context.ShitouProfessionalV84};
}
// Synthetic prices, not a market signal. Each bar is dated before or on the as-of date.
function fixture(){
 const bars=Array.from({length:25},(_,i)=>({date:'2026-11-'+String(i+1).padStart(2,'0'),open:100+i,high:101+i,low:99+i,close:100+i,volume:1000000+i}));
 const report={stock:'9933',market:'TWSE',closeDate:'2026-11-25',close:124,canonicalBars:bars,completed:true};
 const analysis={code:'9933',date:report.closeDate,reportBars:structuredClone(bars),validation:{market:'TWSE',technicalModelAvailable:true,verifiedDataSources:[{scope:'VALIDATED_DAILY_OHLCV',date:report.closeDate,volumeUnit:'shares',calendarVerified:true,priceBasisVerified:true}]}};
 return {report,analysis};
}
test('professional MA fallback reproduces 20-session average and five-session slope without changing data',()=>{
 const {api,context}=setup(),{report,analysis}=fixture(),before=JSON.stringify({report,analysis});
 const result=api.verifiedDailyMa(report,analysis);
 assert.equal(result.value,114.5);assert.equal(result.previous,109.5);assert.equal(result.slope,4.57);
 assert.equal(result.above,true);assert.equal(result.slopeClass.key,'up');
 assert.equal(result.source,'VERIFIED_DAILY_OHLCV');
 context.ShitouResearchIntegration={forReport:()=>analysis};
 const trend=api.trendFor(report,{},{});assert.equal(trend.verified,true);assert.equal(trend.ma20,114.5);assert.equal(trend.label,'偏多');
 assert.equal(JSON.stringify({report,analysis}),before);
});
test('fallback rejects wrong stock, market, session, unverified price/calendar, mismatched OHLCV and incomplete bars',()=>{
 const {api}=setup();
 const mutations=[
  ({analysis})=>analysis.code='2330',
  ({analysis})=>analysis.validation.market='TPEX',
  ({analysis})=>analysis.date='2026-11-24',
  ({analysis})=>analysis.validation.technicalModelAvailable=false,
  ({analysis})=>analysis.validation.verifiedDataSources[0].calendarVerified=false,
  ({analysis})=>analysis.validation.verifiedDataSources[0].priceBasisVerified=false,
  ({analysis})=>analysis.validation.verifiedDataSources[0].volumeUnit='lots',
  ({analysis})=>analysis.validation.verifiedDataSources[0].date='2026-11-24',
  ({report})=>report.close=125,
  ({report})=>report.canonicalBars[0].volume+=1,
  ({report})=>report.canonicalBars[0].date='2026-11-02',
  ({report,analysis})=>{report.canonicalBars[0].date='2026-11-26';analysis.reportBars[0].date='2026-11-26';},
  ({report})=>report.canonicalBars.shift()
 ];
 for(const mutate of mutations){const x=fixture();mutate(x);assert.equal(api.verifiedDailyMa(x.report,x.analysis),null,mutate.toString());}
});
test('valid legacy MA remains unchanged and absent proof cannot create trend',()=>{
 const {api,context}=setup(),{report}=fixture();
 const legacy={value:120,slope:-2,above:true,slopeClass:{key:'down'}};
 context.ShitouResearchIntegration={forReport:()=>{throw Error('should not call fallback');}};
 const t=api.trendFor(report,{}, {s:{maCtx:legacy}});
 assert.equal(t.ma20,120);assert.equal(t.label,'反彈觀察');assert.equal(t.verified,true);
 assert.equal(api.trendFor(report,{},{}).verified,false);
});
