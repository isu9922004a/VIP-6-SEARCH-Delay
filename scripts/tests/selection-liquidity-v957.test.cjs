const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('strategy-liquidity-browser-v957.js','utf8');
test('V9.57 browser sidecar refuses unverified evidence without modifying baseline engine',()=>{
 const base=Object.freeze({MODEL:'BASE',evaluate:()=>({eligible:true,status:'S'})});
 const oldPolicy=Object.freeze({classify:()=>({excluded:false,key:'OK'})});
 const root={document:{baseURI:'https://example.test/',readyState:'complete'},ShitouStrongStockFilterV47:base,
  ShitouScanPolicy5328:oldPolicy,momentumCandidateV3768:()=>({code:'2330',eligible:true,formalLaunchEligible:true,report:{stock:'2330',closeDate:'2026-12-21'}})};
 vm.runInNewContext(source,root);
 assert.equal(root.ShitouLiquidityV957.entry('2330','2026-12-21').status,'DATA');
 assert.equal(root.ShitouScanPolicy5328.classify('2330',{},{},{targetTradeDate:'2026-12-21'}).excluded,true);
 assert.equal(root.ShitouStrongStockFilterV47.evaluate({stock:'2330'},'2026-12-21',null).eligible,false);
 assert.equal(root.momentumCandidateV3768().formalLaunchEligible,false);
 assert.equal(base.evaluate().eligible,true);assert.equal(oldPolicy.classify().excluded,false);
});
