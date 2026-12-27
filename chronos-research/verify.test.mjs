import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {verifyChronos} from './verify.mjs';
const dir=process.env.CHRONOS_RELEASE_TEST;
test('requires a real release',()=>assert.throws(()=>verifyChronos('/no-such-artifact')));
test('real release validates every source-bound receipt and all immutable forecasts',{skip:!dir},()=>{
 const r=verifyChronos(dir,'.',false);
 assert.equal(r.chronosReady+r.chronosUnavailable,r.sourceCount);
 assert.equal(r.attempted,r.timesfmReady);
 assert.ok(r.verifiedTripleCount<=r.chronosReady);
});
test('tampered judgment or input hash cannot be displayed as a verified model',{skip:!dir},()=>{
 const d=mkdtempSync(resolve(tmpdir(),'chronos-bad-'));cpSync(dir,d,{recursive:true});
 const m=JSON.parse(readFileSync(resolve(d,'manifest.json'))),c=Object.keys(m.instruments).find(x=>x!=='TAIEX');
 assert.ok(c);
 const path=resolve(d,'stocks',c+'.json'),f=JSON.parse(readFileSync(path));f.execution.inputSHA256='0'.repeat(64);
 writeFileSync(path,JSON.stringify(f));
 assert.throws(()=>verifyChronos(d,'.',false));
});
