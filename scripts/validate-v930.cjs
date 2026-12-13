 'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');process.chdir(root);
for(const page of ['index.html','market-outlook.html']){const html=fs.readFileSync(page,'utf8');let inline=0;for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){const src=match[1].match(/src=["']([^"']+)["']/i)?.[1];if(src){if(/^https?:/.test(src))continue;const file=src.split('?')[0].replace(/^\.\//,'');assert.ok(fs.existsSync(file),page+' missing '+file);if(/\btype=["']module["']/i.test(match[1]))assert.equal(cp.spawnSync(process.execPath,['--check',file],{cwd:root,stdio:'inherit'}).status,0,file);else new vm.Script(fs.readFileSync(file,'utf8'),{filename:file});}else if(match[2].trim()){new vm.Script(match[2],{filename:page+' inline '+(++inline)});}}for(const match of html.matchAll(/<link\b[^>]*href=["']([^"']+\.css)(?:\?[^"']*)?["']/gi))assert.ok(fs.existsSync(match[1]),match[1]);console.log(page+': all scripts and styles present; classic JavaScript parses');}
const release=require('../version-v50.js');
assert.equal(release.displayCode,'V9.49');
assert.equal(release.webRankArchiveVersion,'V9.34');
assert.equal(release.fileVersion,release.displayCode);
for(const page of ['index.html','market-outlook.html']){
 const raw=fs.readFileSync(page,'utf8');
 const html=page==='index.html'?require('./build-frontend-v924.cjs').stampRelease(raw):raw;
 const pageRelease=release.displayCode;
 assert.ok(html.match(/<title>([^<]+)<\/title>/)?.[1].includes(pageRelease),page+' title has a stale release');
 if(page==='market-outlook.html')assert.ok(html.includes('class="tag">'+pageRelease+'</span>'),page+' badge has a stale release');
 assert.ok(html.includes('version-v50.js?v='+release.displayCode+'-RELEASE1'),page+' release script has a stale cache key');
}
for(const name of ['risk-desk-v938.mjs','risk-desk-entry-v938.mjs','risk-nav-v938.mjs','volume-card-v938.mjs','stock-workspace-v939.mjs','stock-chart-v939.mjs','stock-tools-v939.mjs','stock-position-v939.mjs','stock-signals-v939.mjs','stock-selection-funnel-v940.mjs','stock-jump-v940.mjs','nextday-short-v940-ui.mjs','etf-holdings-v941.mjs','etf-holdings-nav-v941.mjs','ai-screen-nav-v942.mjs','ai-screen-v942-model.mjs','ai-screen-v942.mjs','market-reports-v942.mjs','chips-stock-link-v942.mjs']){
 const checked=cp.spawnSync(process.execPath,['--check',name],{cwd:root,stdio:'inherit'});assert.equal(checked.status,0,name);
}
const riskHtml=fs.readFileSync('risk-outlook.html','utf8');assert.ok(riskHtml.includes(release.displayCode)&&riskHtml.includes('risk-desk-entry-v938.mjs'));
const etfHtml=fs.readFileSync('etf-holdings.html','utf8');
assert.match(etfHtml,/<title>[^<]*V9[.]49<\/title>/);
for(const asset of ['etf-holdings-v941.mjs','etf-holdings-v941.css'])assert.ok(etfHtml.includes('./'+asset)&&fs.existsSync(asset),asset);
const etfCatalog=require('../etf-holdings-catalog-v941.json'),etfLatest=require('../data/etf-holdings/latest.json');
assert.equal(etfLatest.schema,'ETF_HOLDINGS_DIFF_V941');
assert.deepEqual(etfLatest.funds.map(x=>x.code),etfCatalog.funds.map(x=>x.code));
assert.equal(etfLatest.trackedCount,etfCatalog.funds.length);
assert.equal(etfLatest.updatedCount,etfLatest.funds.filter(x=>x.status==='ready').length);
assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(etfLatest.asOf));
assert.deepEqual(etfLatest,JSON.parse(fs.readFileSync('data/etf-holdings/archive/'+etfLatest.asOf+'.json','utf8')));
const files=['daily-volume-v949.test.mjs','breakout-watch-v949.test.mjs','sara-v949.test.mjs','pattern-v948.test.mjs','strategy-ranking-image-v943.test.mjs','chips-flow-publication-v930.test.mjs','enhanced-macd-v923.test.cjs','macd-plus-filter.test.cjs','low-base-breakout-v929.test.cjs','main-force-v97.test.cjs','main-force-v971.test.cjs','strategy-integration.test.cjs','research-provenance.test.mjs','worker-contract-r9.test.cjs','deep-scan-fix.test.cjs','mobile-share-render-region.test.mjs','restaurant-strict.test.cjs','restaurant-transport.test.cjs','etf-holdings-v941.test.mjs','etf-holdings-ctbc-v941.test.mjs','etf-holdings-ui-v941.test.mjs','etf-yuanta-v941.test.mjs','ai-screen-v942.test.mjs'];
const p=cp.spawnSync(process.execPath,['--test',...files.map(x=>'scripts/tests/'+x)],{cwd:root,stdio:'inherit'});process.exitCode=p.status??1;
