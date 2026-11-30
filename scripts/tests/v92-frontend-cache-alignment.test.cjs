'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const release=require('../../version-v50.js');
const life=require('../../kline-life-03-core-v1.js');
const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
function versionedScript(source,name){
 const scripts=Array.from(source.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g),match=>match[1]);
 const matching=scripts.filter(src=>src.replace(/^\.\//,'').split('?')[0]===name);
 assert.equal(matching.length,1,name+' must appear exactly once');
 const version=new URL(matching[0],'https://example.com/').searchParams.get('v');
 assert.match(version??'',/^[A-Z0-9.][A-Z0-9.-]+$/,name+' must declare an explicit cache key');
 return {version,position:source.indexOf(matching[0])};
}
test('current market report assets share one cache key and load the original 0–3K model',()=>{
 assert.equal(life.VERSION,'KLINE_LIFE_03_V1');
 assert.ok(release.cacheVersion.startsWith(release.displayCode+'-'));
 const comfort=versionedScript(html,'market-report-comfort-v864.js');
 const refresh=versionedScript(html,'market-report-refresh-v864.js');
 assert.equal(comfort.version,refresh.version);
 assert.notEqual(comfort.version,'V9.2-LIFE03-1');
 assert.ok(comfort.position<refresh.position);
 const audit=versionedScript(html,'research-life-source-audit-v932.js');
 const core=versionedScript(html,'kline-life-03-core-v1.js');
 assert.ok(audit.position<core.position);
});

test('independent market entry displays the same release and cache identity',()=>{
 const market=fs.readFileSync(path.resolve(__dirname,'../../market-outlook.html'),'utf8');
 assert.ok(market.includes('<span class="tag">'+release.displayCode+' · 獨立指數研究</span>'));
 for(const name of ['version-v50.js','research-v83/market-simple-report.js']){
  const {version}=versionedScript(market,name);
  assert.equal(version,versionedScript(html,name).version);
  assert.ok(version.startsWith(release.displayCode+'-'));
 }
});
