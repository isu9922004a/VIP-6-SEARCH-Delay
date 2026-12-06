'use strict';
const assert=require('node:assert/strict');
module.exports=function removeDisplayHooks(bytes){
 const markup=' data-stock-code="${html(c.code)}"';
 const hook="    if(target){root.ShitouSelectionFunnelV940?.native(3,target,scan);root.ShitouStockJumpV940?.decorate(3,target,scan);}";
 const source=bytes.toString('utf8');
 assert.equal(source.split(markup).length,2,'only an existing candidate card ID is added');
 assert.equal(source.split(hook).length,2,'only one selection presentation hook');
 const lines=source.split('\n');
 return Buffer.from(lines.filter(line=>line.replace(/\r$/,'')!==hook).map(line=>line.includes(markup)?line.replace(markup,'').replace(/\r?$/,'\r'):line).join('\n'));
};
