'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Copy=require('../../report-beginner-copy-v88.js');
test('copy is idempotent and preserves every price, ratio, date, direction and identity',()=>{
 const values=[...Object.keys(Copy.headings),'前一段從100.00漲到120.00，目前約回吐50.0%。','下降段先跌20.00元，反彈回補10.00元（50.0%）。','2026-11-09｜TAIEX｜收盤39,701.64點','偏多占比53.4%／盤整占比7.3%／偏空占比39.3%','台虹（8039）','高於63.97元列為偏多；低於53.63元列為偏空。'];
 for(const input of values){const output=Copy.line(input);assert.equal(Copy.line(output),output);assert.deepEqual(output.match(/[A-Za-z0-9]+(?:[.,%-][0-9]+)*/g),input.match(/[A-Za-z0-9]+(?:[.,%-][0-9]+)*/g));}
 assert.equal(Copy.line('下降段先跌20.00元，反彈回補10.00元（50.0%）。'),'下降段先跌20.00元，跌後漲回10.00元（50.0%）。');
});
test('presentation fields are cloned; risk caveats and unavailable values survive unchanged',()=>{
 const original=Object.freeze({title:'原結構失效價',value:'未取得；不是交易停損，原停損計畫優先。',price:null,verified:false});
 const result=Copy.field(original);assert.notEqual(result,original);assert.equal(result.title,'原看法重查價');assert.equal(result.value,original.value);assert.equal(result.price,null);assert.equal(result.verified,false);
 assert.match(Copy.fibNote,/不是股價跌幅/);assert.match(Copy.fibNote,/不能直接買/);assert.match(Copy.fibRatios,/不保證反轉/);assert.match(Copy.fibRatios,/50%是常用中間位置/);
});
test('both entries share one copy module and preserve reviewed report order and bindings',()=>{
 const crypto=require('node:crypto');
 const baseline=require('../fixtures/report-copy-entry-baseline.json');
 const version=require('../../version-v50.js');
 const homepage='index.html',independent='market-outlook.html';
 const retired=[
  'teacher-three-pan-ui','tower-risk-adapter','tower-trend-classifier','tower-gold-scanner',
  'tower-report','tower-design-ui','tower-scan-export','tower-fast-a','tower-integration',
  'tower-scan-copy','tower-beginner-guide','tower-stock-report','restaurant-scanner-v1',
  'restaurant-report-v1','restaurant-ui-v1','enhanced-macd-ui-v923'
 ].map(name=>'./'+name+'.js');
 const moved={
  [homepage]:['./enhanced-macd-v923.js','./restaurant-filter-v1.js'],
  [independent]:['research-v83/market.js']
 };
 const bindingSha={
  [homepage]:'c47e2fcea0f2c192ecd5f2b6f6149371eb3e78454a38df9b54d2ace3f14e6760',
  [independent]:'fb945a365fbaf2f49eb400d383254c1e0cbdfd25f67c02c233c003d73d054fc1'
 };
 for(const file of [homepage,independent]){
  const html=fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
  const scripts=[...html.matchAll(/<script[^>]+src="([^"?]+)/g)].map(m=>m[1]);
  assert.equal(new Set(scripts).size,scripts.length,file);
  const old=baseline[file].scripts.filter(name=>!retired.includes(name)&&!moved[file].includes(name));
  assert.deepEqual(scripts.filter(name=>old.includes(name)),old,file);
  const ordered=(...names)=>{
   for(const name of names)assert.ok(scripts.includes(name),file+' '+name);
   assert.deepEqual(scripts.filter(name=>names.includes(name)),names,file);
  };
  ordered('./report-beginner-copy-v88.js','./wave-postclose-context-v1.js','./elliott-wave-report-v1.js');
  ordered('./research-life-source-audit-v932.js','./kline-life-03-core-v1.js','./market-life-report-v96.js','./market-life-ui-v96.js');
  const fifth=['breakout','lifecycle','scanner','report','fundamentals','ui'].map(name=>'./strategy-low-base-'+name+'-v929.js');
  if(file===homepage){
   assert.ok(retired.every(name=>!scripts.includes(name)));
   ordered('./kline-attack-report-v90.js',...fifth);
   ordered('./enhanced-macd-v923.js','./macd-plus-filter-v1.js','./macd-plus-ui-v1.js');
   ordered('./viewport-mode-v90.js','./research-v83/workspace-v831.js','./strategy-extensions-v1.js');
   ordered('./strategy-extensions-v1.js','./restaurant-filter-v1.js',fifth[0]);
   assert.ok(html.includes('report-preview-v926.css?v='+version.reportPreviewCacheVersion));
  }else{
   assert.ok(fifth.every(name=>!scripts.includes(name)));
   ordered('./price-action-context-v1.js','./indicator-shadow-v1.js','./kline-attack-v90.js','research-v83/market.js');
  }
  const bindings=[...html.matchAll(/<button\b[^>]*>/g)].map(m=>m[0]).join('\n');
  assert.equal(crypto.createHash('sha256').update(bindings).digest('hex'),bindingSha[file],file);
 }
});
