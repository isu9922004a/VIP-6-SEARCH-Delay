 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
test('all baseline files outside the requested strategy, branding and theme integration surfaces remain byte-identical',()=>{const hashes=require('../fixtures/integration-baseline-hashes.json');for(const [file,sha]of Object.entries(hashes)){
  const raw=fs.readFileSync(file);
  let baseline=raw;
  if(file==='research-report-v1.js'){
    // V9.30 explicitly restores this one display-only K-line attack detail.
    // All other bytes, including every calculation and fallback, remain protected.
    const approved="  ...(a.klineAttack?.lines||[]).map((value,i)=>({title:'K線攻防說明 '+(i+1),value})),\n";
    const source=raw.toString('utf8');
    assert.equal(source.split(approved).length,2,'exactly one approved K-line detail');
    assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),'305130c6d5366bd3026e65470e7d548f27b3325b4d5e3eeae09ea7f01838235a',file+' approved V9.30 revision');
    baseline=Buffer.from(source.replace(approved,''),'utf8');
  }
  assert.equal(crypto.createHash('sha256').update(baseline).digest('hex'),sha,file);
}});
test('new strategies use independent hosts and cannot replace original UI state',()=>{const force=fs.readFileSync('main-force-lifeline-ui-v97.js','utf8'),low=fs.readFileSync('strategy-low-base-ui-v929.js','utf8');assert.match(force,/mainForceLifelinePanel/);assert.doesNotMatch(force,/\$\('towerGoldPanel'\)/);assert.match(low,/lowBasePanel/);assert.doesNotMatch(low,/ShitouRestaurantUI=/);assert.doesNotMatch(low,/getElementById\('restaurantPanel'\)/);});
test('calendar accepts the preserved official 2026-2027 source and rejects an unverified source',()=>{const C=require('../../main-force-lifeline-core-v97.js'),c=require('../../data/index/TAIEX.json').tradingCalendar;assert.equal(C.latestSession(c,new Date('2026-11-28T12:00:00Z')),'2026-11-27');assert.throws(()=>C.latestSession({...c,source:'https://example.com'},new Date('2026-11-28T12:00:00Z')));});
