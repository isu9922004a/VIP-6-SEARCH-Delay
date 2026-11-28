import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {normalize} from './normalize-v930-chips.mjs';
const dir=process.argv[2]||'/tmp/v930-chips-source';
const read=async name=>JSON.parse(await fs.readFile(path.join(dir,name),'utf8'));
const manifest=await read('manifest.json');
assert.equal(manifest.complete,true);
assert.ok(manifest.dates.length);
const result=[];
for(const date of manifest.dates){
 for(const market of ['TWSE','TPEX']){
  const key=date+'-'+market, receipt=await read(key+'.receipt.json'), bytes=await fs.readFile(path.join(dir,key+'.raw'));
  assert.equal(receipt.verified,true);assert.equal(receipt.date,date);assert.equal(receipt.market,market);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),receipt.sha256);
  const rows=normalize(JSON.parse(bytes),market,date);
  const candidate=rows.filter(r=>r.ordinaryCodeCandidate);
  const summary={market,date,allSecurityRows:rows.length,fourDigitCandidates:candidate.length,otherSecurities:rows.length-candidate.length,sha256:receipt.sha256};
  await fs.writeFile(path.join(dir,key+'.normalized.json'),JSON.stringify({schema:'V930_CHIPS_SHARES_CANDIDATE_V1',...summary,rows}));
  result.push(summary);
  console.log(JSON.stringify(summary));
 }
}
await fs.writeFile(path.join(dir,'normalization-report.json'),JSON.stringify({complete:true,results:result,note:'Four digit codes are only candidates; official type, industry, pricing and historical coverage remain unverified.'},null,2));
