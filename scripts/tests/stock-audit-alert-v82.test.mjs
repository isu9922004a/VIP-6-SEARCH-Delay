import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const M=require('../../stock-audit-alert-v82.js');
const recorded=JSON.parse(fs.readFileSync(new URL('../../evidence/snapshot.json',import.meta.url),'utf8'));
const snap={rows:recorded.rows,tradeDateIso:recorded.meta.targetTradeDate,marketCoverageReady:recorded.meta.marketCoverageReady};
const q=snap.rows.find(x=>x.code==='4939');
const sample={code:'4939',closeDate:'2026-10-22',market:'TPEX',close:72.2,volumeUnit:'shares',dailySeries:[{date:'2026-10-22',open:q.open,high:q.high,low:q.low,close:q.close,volume:8782000}]};
test('V8.2 detects real 4939 same-day volume split without changing source',()=>{
 const before=JSON.stringify(sample),audit=M.check(sample,snap);
 assert.equal(audit.status,'VOLUME_MISMATCH');
 assert.equal(audit.rawVolumeLots,8782);
 assert.equal(audit.snapshotVolumeLots,8896.195);
 assert.ok(audit.relativeDiffPct>1.2&&audit.relativeDiffPct<1.4);
 assert.equal(JSON.stringify(sample),before);
});
test('V8.2 strict threshold normalization respects TWSE/TPEX price steps',()=>{
 const plan=M.alertPlan({code:'4939',marketDate:'2026-10-22',close:72.2,turn:77.13,pressure:73.8,defense:70});
 assert.equal(plan.priceAbove.input,77.1);
 assert.equal(plan.priceAbove.firstStrictTrigger,77.2);
 assert.equal(plan.earlyAbove.input,73.8);
 assert.equal(plan.priceBelow.input,70);
 assert.equal(plan.priceBelow.firstStrictTrigger,69.9);
 assert.equal(plan.providerIntegrationStatus,'MANUAL_ONLY');
 assert.equal(M.nextTick(99.9,1),100);
 assert.equal(M.nextTick(100,-1),99.9);
});
test('V8.2 does not cross-match stale quotes or mismatched OHLC/unknown units',()=>{
 assert.equal(M.check({...sample,closeDate:'2026-10-21'},snap).status,'DATE_MISMATCH');
 assert.equal(M.check({...sample,close:70.0},snap).status,'PRICE_MISMATCH');
 assert.equal(M.check({...sample,volumeUnit:'unknown'},snap).status,'UNKNOWN_VOLUME_UNIT');
 assert.equal(M.check({...sample,dailySeries:[{...sample.dailySeries[0],low:60}]},snap).status,'OHLC_MISMATCH');
});
test('V8.2 absence of a trustworthy source cannot be presented as certified',()=>{
 assert.equal(M.check(sample,{...snap,marketCoverageReady:false}).status,'NOT_VERIFIED');
 assert.equal(M.check(sample,{...snap,rows:[]}).status,'NOT_VERIFIED');
 assert.equal(M.alertPlan({turn:null,defense:undefined}).priceAbove.input,null);
});
test('current frontend/version preserves six active strategy entries',()=>{
 const html=require('../build-frontend-v924.cjs').stampRelease(fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8'));
 const v=fs.readFileSync(new URL('../../version-v50.js',import.meta.url),'utf8');
 const t=fs.readFileSync(new URL('../../r45-report-suite.js',import.meta.url),'utf8');
 assert.match(html,/stock-audit-alert-v82\.js\?v=[^\"]+/);
 const version=require('../../version-v50.js');assert.ok(v.includes("DISPLAY='"+version.displayCode+"'"));assert.equal(html.match(/<title>([^<]+)<\/title>/)?.[1],version.displayRelease);
 assert.match(t,/收盤與量能須再次確認/);
 const mobile=fs.readFileSync(new URL('../../viewport-mode-v90.js',import.meta.url),'utf8');
 const desktop=fs.readFileSync(new URL('../../ui-polish-v85.js',import.meta.url),'utf8');
 const filters=['momentum','daytrade','strong','mainforce','lowbase','macdplus'];
 assert.deepEqual([...mobile.matchAll(/data-msheet-filter="([^"]+)"[^>]*><strong>/g)].map(m=>m[1]),[...filters,'custom-breakout-ma','custom-tangled-ma','custom-sara']);
 assert.deepEqual([...mobile.matchAll(/data-mdock="([^"]+)"[^>]*><i>/g)].map(m=>m[1]),['market','stock','chips','strategies']);
 for(const filter of filters)assert.ok(desktop.includes("filter:'"+filter+"'"),filter);
 for(const x of ['momentumScanButton','strongStockScanButton','nextday-daytrade-ui-v1.js','strategy-extensions-v1.js','macdPlusScanButton'])assert.ok(html.includes(x),x);
 assert.ok(html.includes('viewport-mode-v90.js'));
 assert.ok(html.includes('ui-polish-v85.js'));
});
