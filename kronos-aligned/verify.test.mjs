import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {validatePair,sealedTerminal} from './verify.mjs';
test('missing same-window proof fails closed',()=>{
 assert.throws(()=>validatePair('/no/such/evidence',{symbol:'2385'}));
});
const dir=process.env.ALIGNED_TEST_RELEASE,input=process.env.ALIGNED_TEST_INPUT;
test('actual model receipt verifies and mutated result rejects',{skip:!dir||!input},()=>{
 const data=JSON.parse(readFileSync(input,'utf8')),c=data.candidates.find(x=>existsSync(resolve(dir,'receipts',x.symbol+'.json')));
 if(!c)return;
 const good=validatePair(dir,c);
 assert.equal(good.payload.execution.validSampleCount,150);
 assert.equal(good.payload.lookback,c.lookback);
 assert.throws(()=>validatePair(dir,{...c,lookback:c.lookback-1}));
 assert.throws(()=>validatePair(dir,{...c,timesfmSha256:'0'.repeat(64)}));
 const bad=mkdtempSync(resolve(tmpdir(),'aligned-test-'));
 mkdirSync(resolve(bad,'stocks'));mkdirSync(resolve(bad,'receipts'));
 writeFileSync(resolve(bad,'stocks',c.symbol+'.json'),JSON.stringify({...good.payload,tradeAllowed:true}));
 writeFileSync(resolve(bad,'receipts',c.symbol+'.json'),good.receiptRaw);
 assert.throws(()=>validatePair(bad,c));
});

test('deterministic invalid-output skip requires sealed exact-source hashed manifest; transient remains retryable',()=>{
 const d=mkdtempSync(resolve(tmpdir(),'aligned-terminal-fixture-')),reason='模型收盤路徑含非正值，不列模擬占比；不刪除路徑或補造價格';
 const source={asOf:'2026-01-01',snapshotHash:'a'.repeat(64)},symbol='2466',timesfmSha256='b'.repeat(64),input={source,candidates:[{symbol,timesfmSha256}]};
 const model={model:'NeoQuasar/Kronos-small',revision:'901c26c1332695a2a8f243eb2f37243a37bea320',tokenizerRevision:'0e0117387f39004a9016484a186a908917e22426',codeCommit:'67b630e67f6a18c9e9be918d9b4337c960db1e9a',modelWeightsSHA256:'b082dfcbd8e8c142a725c8bbb99781802f38fec81210e13479effb32b3c3e020',tokenizerWeightsSHA256:'59d85f6af76a2c3b8240ea06cb21db4213b4eeca053f246b23e29cf832fc6bee',sampleCount:150,seed:87220};
 const m={schema:'shitou-timesfm-kronos-aligned-manifest-v1',source,candidateCount:1,pending:[],sealed:true,model,unavailable:{[symbol]:reason},terminalUnavailable:{[symbol]:{state:'MODEL_OUTPUT_INVALID',timesfmSha256,reason}}};
 const save=(x)=>writeFileSync(resolve(d,'manifest.json'),JSON.stringify({...x,contentSha256:createHash('sha256').update(JSON.stringify(x)).digest('hex')}));
 save(m);assert.equal(sealedTerminal(input,d)[symbol].reason,reason);
 assert.deepEqual(sealedTerminal({...input,source:{...source,snapshotHash:'c'.repeat(64)}},d),{});
 save({...m,sealed:false});assert.deepEqual(sealedTerminal(input,d),{});
 save({...m,terminalUnavailable:{[symbol]:{state:'MODEL_OUTPUT_INVALID',timesfmSha256,reason:'network timeout'}},unavailable:{[symbol]:'network timeout'}});assert.deepEqual(sealedTerminal(input,d),{});
 writeFileSync(resolve(d,'manifest.json'),JSON.stringify({...m,contentSha256:'f'.repeat(64)}));assert.deepEqual(sealedTerminal(input,d),{});
});
