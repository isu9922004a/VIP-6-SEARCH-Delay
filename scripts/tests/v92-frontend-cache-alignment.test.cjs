'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const release=require('../../version-v50.js');
const life=require('../../kline-life-03-core-v1.js');
const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
test('V9.2 current market/report scripts use canonical cache identity, not detached image cache',()=>{
 assert.equal(release.displayCode,'V9.66');
 assert.equal(release.life03Version,'KLINE_LIFE_03_V1');
 assert.match(release.cacheVersion,/^V9\.66-/);
 for(const name of ['market-report-comfort-v864.js','market-report-refresh-v864.js']){
  const exact='./'+name+'?v='+release.reportPreviewCacheVersion;
  assert.ok(html.includes(exact),name+' must use canonical V9.2 cache key');
  assert.equal(html.split(exact).length-1,1,name+' must appear exactly once');
  assert.ok(!html.includes('./'+name+'?v=V9.2-LIFE03-1'),name+' must not reuse detached old tag');
 }
 assert.ok(html.indexOf('market-report-comfort-v864.js?')<html.indexOf('market-report-refresh-v864.js?'));
});

test('independent market V9.66 visual release preserves shared runtime and report cache identity',()=>{
 const market=fs.readFileSync(path.resolve(__dirname,'../../market-outlook.html'),'utf8');
 assert.match(market,/<title>石頭少爺Agent V9\.66｜獨立大盤分析<\/title>/);
 assert.ok(market.includes('<span class="tag">V9.66</span>'));
 assert.ok(market.includes('version-v50.js?v='+release.displayCode+'-RELEASE1'));
 assert.ok(market.includes('research-v83/market-simple-report.js?v='+release.reportPreviewCacheVersion));
});

test('V9.66 is the public release for every entry page while data schemas stay compatible',()=>{
 const {stampRelease}=require('../build-frontend-v924.cjs');
 const main=stampRelease(html);
 assert.match(main,/<title>石頭少爺Agent V9\.66<\/title>/);
 assert.equal(main.split('quant-dashboard-v943.css?v=V9.65-GOLD3').length-1,1);
 // V9.66 replaces the old strategy-extension cache key after adding direction labels.
 assert.equal(main.split('strategy-extensions-v1.js?v=V9.66-COURSE1-ATR1-LIFE1').length-1,1);
 for(const asset of ['viewport-mode-v90.js','ui-polish-v85.js'])assert.equal(main.split(asset+'?v=V9.66-STRATEGY14').length-1,1,asset+' must load the promoted strategy navigation');
 assert.ok(main.includes('strong-stock-ui-v47.js?v=V9.66-LIQUIDITY1-REVIEW958'));
 assert.ok(main.includes('macd-plus-ui-v1.js?v=V9.66-LIQUIDITY1-REVIEW958'));
 for(const page of ['market-outlook.html','risk-outlook.html','ai-screen-v942.html','etf-holdings.html','n-hook-ma10.html','quant-strategies.html']){
  const src=fs.readFileSync(path.join(__dirname,'../..',page),'utf8');
  assert.match(src,/<title>[^<]*V9\.66[^<]*<\/title>/,page);
  assert.equal(src.split('quant-dashboard-v943.css?v=V9.65-GOLD3').length-1,1,page+' must share the same high-contrast palette');
  if(['risk-outlook.html','ai-screen-v942.html','etf-holdings.html'].includes(page)){
   assert.ok(src.indexOf('version-v50.js?v=V9.66-RELEASE1')>=0&&src.indexOf('version-v50.js?v=V9.66-RELEASE1')<src.indexOf('mario-theme-v930.js'),page+' must load the shared version before theme');
  }
 }
 assert.equal(release.webRankArchiveVersion,'V9.34');
 assert.equal(release.sixthStrategyDataVersion,'V9.23');
});

test('entry calculator presents the same release and busts the changed UI cache',()=>{
 const entry=fs.readFileSync(path.join(__dirname,'../..','entry-check.html'),'utf8');
 assert.match(entry,/<title>[^<]*V9[.]66<\/title>/);
 assert.ok(entry.includes('entry-check.mjs?v=V9.65-OPEN1'));
});
