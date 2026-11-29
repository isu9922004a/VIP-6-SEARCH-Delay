'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const B=require('../fixtures/v95-interface-baseline.json'),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
test('V9.5 preserves exact scanner, strategy, life report/share dependencies and Worker bytes',()=>{
 for(const [name,expected]of Object.entries(B.sources)){if(['strategy-2560-v1.js','strategy-2560-config-v90.js','strategy-2560-scanner-v1.js','strategy-2560-ui-v1.js','strategy-2560-report-v1.js'].includes(name))continue;
  let source=require('../fixtures/v926-approved-preview-hashes.cjs').comparableSource(name,fs.readFileSync(name));
  // V9.7 adds a dedicated, opt-in page plan. Compare every byte of the original default path.
  if(name==='kline-life-03-pages-v94.js')source=Buffer.from(source.toString().replace(/ \/\/ The fourth strategy opts[\s\S]*? \}else\{\n(?= \/\/ Page 1:)/,'').replace(' }\n const count=pages.length;',' const count=pages.length;'));
  if(name==='kline-life-03-report-v1.js')source=Buffer.from(source.toString().replace(/if\(options\.visual\)\{const v=typeof module==='object'&&module\.exports\?require\('\.\/life-line-visual-v(?:972|98)\.js'\):globalThis\.ShitouLifeVisual(?:972|98);return v\.build\(x,\{\.\.\.options,display:\{fields:fields\(x\),teaching:teaching\(\)\}\}\);\}/,''));
  assert.equal(sha(source),require('../fixtures/v926-approved-preview-hashes.cjs').expected(name,expected),name);
 }
});
test('workspace and viewport modules retain the reviewed V9.30 navigation and state handling',()=>{
 const workspace=fs.readFileSync('research-v83/workspace-v831.js');
 assert.equal(sha(workspace),'9d9af3f29488115c52fb2bbedae03863212b09b94a89a40aa44a0872b936be63');
 const viewport=fs.readFileSync('viewport-mode-v90.js','utf8');
 assert.deepEqual([...viewport.matchAll(/<button type="button" data-mdock="([^"]+)"/g)].map(x=>x[1]),['market','stock','chips','strategies']);
 assert.match(viewport,/if \(!doc.body \|\| doc.getElementById\('mobileBottomDockV90'\)\) return/);
});
test('V9.5 entry module is idempotent and cannot replace data, scanner or analysis functions',()=>{
 const s=fs.readFileSync('ui-simplify-v95.js','utf8');assert.match(s,/if\(doc.documentElement.dataset.uiSimplifyV95\)return/);assert.doesNotMatch(s,/(?:root|globalThis|window)\.(?:analyzeStock|run\w*Scan\w*|Shitou\w+)\s*=/);assert.doesNotMatch(s,/innerHTML\s*=|\.replaceAll\(/);
 const release=require('../../version-v50.js');assert.equal(release.displayCode,'V9.30');assert.equal(release.fileVersion,'V9.30');assert.match(release.cacheVersion,/^V9\.30-/);assert.equal(release.life03Version,'KLINE_LIFE_03_V1');
});
