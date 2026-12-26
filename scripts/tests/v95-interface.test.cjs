'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const B=require('../fixtures/v95-interface-baseline.json'),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
test('V9.5 preserves exact scanner, strategy, life report/share dependencies and Worker bytes',()=>{
 for(const [name,expected]of Object.entries(B.sources)){if(['strategy-2560-v1.js','strategy-2560-config-v90.js','strategy-2560-scanner-v1.js','strategy-2560-ui-v1.js','strategy-2560-report-v1.js'].includes(name))continue;
  let source=fs.readFileSync(name);
  // The existing strategy replays the original same-snapshot receipt on cache hits.
  if(name==='strong-stock-ui-v47.js'){source=require('../fixtures/protected-strong-stock-v940.cjs')(source);assert.equal(sha(source),'3b508d4aafa264f616eea4e988e7027de42026712cff0e53dabb843486c543a0',name);continue;}
  if(name==='four-models-research-v1.js'){
   const addition=" // Read-only K-line evidence uses the original completed, verified price series; never changes scanner eligibility, score or ranking.\n const attack=typeof module==='object'&&module.exports?require('./kline-attack-v90.js'):globalThis.ShitouKlineAttack;\n if(attack?.evaluate)result.klineAttack=attack.evaluate(r,{type:'stock',code,asOf:date});\n";
   const current=source.toString('utf8');assert.equal(current.split(addition).length,2);source=Buffer.from(current.replace(addition,''),'utf8');
  }
  // V9.7 adds a dedicated, opt-in page plan. Compare every byte of the original default path.
  if(name==='kline-life-03-pages-v94.js')source=Buffer.from(source.toString().replace(/ \/\/ The fourth strategy opts[\s\S]*? \}else\{\n(?= \/\/ Page 1:)/,'').replace(' }\n const count=pages.length;',' const count=pages.length;'));
  if(name==='kline-life-03-report-v1.js')source=Buffer.from(source.toString().replace(/if\(options\.visual\)\{const v=typeof module==='object'&&module\.exports\?require\('\.\/life-line-visual-v(?:972|98)\.js'\):globalThis\.ShitouLifeVisual(?:972|98);return v\.build\(x,\{\.\.\.options,display:\{fields:fields\(x\),teaching:teaching\(\)\}\}\);\}/,''));
  assert.equal(sha(source),require('../fixtures/v926-approved-preview-hashes.cjs').expected(name,expected),name);
 }
});
test('released workbench preserves its exact state handler and active mobile/desktop navigation',()=>{
 let workspace=fs.readFileSync('research-v83/workspace-v831.js','utf8');
 // V9.61 presentation labels only; require each new label exactly once, then reconstruct the unchanged state handler.
 for(const label of ['① 主升段','② 明日當沖','③ 強勢飆股','④ 主力生命線成本','⑤ 帶量突破20日均線','⑥ 強化 MACD+','突破月季線','糾結突破','沙拉型態']){
  const current="label:'"+label+"（多）'";assert.equal(workspace.split(current).length,2,current);workspace=workspace.replace(current,"label:'"+label+"'");
 }
 // Only the three explicit navigation keys may extend the original state handler.
 const custom=",\n {key:'custom-breakout-ma',label:'突破月季線'},\n {key:'custom-tangled-ma',label:'糾結突破'},\n {key:'custom-sara',label:'沙拉型態'}";
 assert.equal(workspace.split(custom).length,2,'three custom destinations added once');
 const bytes=Buffer.from(workspace.replace(custom,''),'utf8'),blob=crypto.createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
 assert.equal(blob,'fe0bfef4a1f1548ee4da24480e794ee85e17c8ae','original pinned workspace is intact apart from the three destinations');
 const html=fs.readFileSync('index.html','utf8'),mobile=fs.readFileSync('viewport-mode-v90.js','utf8'),desktop=fs.readFileSync('ui-polish-v85.js','utf8');
 for(const dep of ['research-v83/workspace-v831.js','viewport-mode-v90.js','ui-polish-v85.js'])assert.ok(html.includes(dep),dep);
 assert.deepEqual([...mobile.matchAll(/data-mdock="([^"]+)"[^>]*><i>/g)].map(m=>m[1]),['market','stock','chips','strategies']);
 assert.deepEqual([...mobile.matchAll(/data-msheet-filter="([^"]+)"[^>]*><strong>/g)].map(m=>m[1]),['momentum','daytrade','strong','mainforce','lowbase','macdplus','custom-breakout-ma','custom-tangled-ma','custom-sara']);
 for(const filter of ['chips','momentum','daytrade','strong','mainforce','lowbase','macdplus','custom-breakout-ma','custom-tangled-ma','custom-sara'])assert.ok(desktop.includes("filter:'"+filter+"'"),'desktop '+filter);
 assert.match(mobile,/root\.ShitouWorkspaceV831\?\.select\?\.\(tab, filter\)/);
 assert.match(desktop,/ShitouWorkspaceV831\?\.select\?\.\(entry\.tab,entry\.filter\)/);
});
test('V9.5 entry module is idempotent and cannot replace data, scanner or analysis functions',()=>{
 const s=fs.readFileSync('ui-simplify-v95.js','utf8');assert.match(s,/if\(doc.documentElement.dataset.uiSimplifyV95\)return/);assert.doesNotMatch(s,/(?:root|globalThis|window)\.(?:analyzeStock|run\w*Scan\w*|Shitou\w+)\s*=/);assert.doesNotMatch(s,/innerHTML\s*=|\.replaceAll\(/);
 const release=require('../../version-v50.js');assert.equal(release.displayCode,'V9.61');assert.equal(release.fileVersion,'V9.61');assert.match(release.cacheVersion,/^V9\.61-/);assert.equal(release.life03Version,'KLINE_LIFE_03_V1');
});
