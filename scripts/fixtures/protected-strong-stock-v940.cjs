'use strict';
const assert=require('node:assert/strict');
module.exports=function removeDisplayHooks(bytes){
 const markup=' data-stock-code="${html(c.code)}"';
 const hook="    if(target){root.ShitouSelectionFunnelV940?.native(3,target,scan);root.ShitouStockJumpV940?.decorate(3,target,scan);}";
 let source=bytes.toString('utf8');
 // V9.58 only binds the existing scanner to the verified post-close review
 // wrapper after the async bundle loads, and keys cache to that receipt.
 // Reverse those exact edits before comparing the frozen old scanner bytes.
 const approved=[
   ["let F=root.ShitouStrongStockFilterV47;","const F=root.ShitouStrongStockFilterV47;"],
   ["const CACHE_REV='STRONG_STREAMING_SCAN_2_V958';","const CACHE_REV='STRONG_STREAMING_SCAN_2';"],
   ["bundle.meta?.snapshotContentSha256||bundle.meta?.snapshotGeneratedAt||null,quotes,\r\n      bundle.liquidityV957?.breakoutReviewPolicy||null,Object.entries(bundle.liquidityV957?.records||{}).filter(([,r])=>r.swing?.pass).map(([code,r])=>[code,r.historySha256,r.breakoutReviewV958?.status,r.breakoutReviewV958?.reasons])]);","bundle.meta?.snapshotContentSha256||bundle.meta?.snapshotGeneratedAt||null,quotes]);"],
   ["      // The independent receipt wrapper is installed by the bundle loader.\r\n      F=root.ShitouStrongStockFilterV47;\r\n      if(!F?.MODEL?.endsWith('-V958-REVIEW'))throw Error('同日風控模組尚未核驗');\r\n",""]
 ];
 if(source.includes('STRONG_STREAMING_SCAN_2_V958'))for(const [changed,original] of approved){
  assert.equal(source.split(changed).length,2,'exact reviewed V9.58 scanner integration');source=source.replace(changed,original);
 }
 assert.equal(source.split(markup).length,2,'only an existing candidate card ID is added');
 assert.equal(source.split(hook).length,2,'only one selection presentation hook');
 const lines=source.split('\n');
 return Buffer.from(lines.filter(line=>line.replace(/\r$/,'')!==hook).map(line=>line.includes(markup)?line.replace(markup,'').replace(/\r?$/,'\r'):line).join('\n'));
};
