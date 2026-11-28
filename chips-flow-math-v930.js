/* Chips display mathematics only; never changes stock selection. Values are in NT$100m. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ShitouChipsMath930=api;})(globalThis,function(){
'use strict';
function quadrant(x,y){if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid institutional flow');const epsilon=1e-8+1e-12*Math.max(Math.abs(x),Math.abs(y));if(Math.abs(x)<=epsilon||Math.abs(y)<=epsilon)return 'neutral';return x>0?(y>0?'accelerate':'weaken'):(y>0?'bottoming':'receding');}
return Object.freeze({quadrant,zeroBoundary:'任一軸距零不超過 1e-8 億元＋最大軸絕對值的 1e-12，標為中性邊界；原始金額不改寫。'});
});
